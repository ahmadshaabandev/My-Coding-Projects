// The legal pages as each deployment publishes them (audit F4 and the owner decisions of 2026-11-27).
//   - Production publishes the Terms of Service of 89270a7, the last production deploy before build
//     v3, which the owner approved, plus one line the owner published on 2026-11-27: the rule against
//     counterfeit or misleading documents, in every build. The rest of the terms text that came with
//     PDF documents (suspension on report, "and other files") waits in feature:pdf blocks, and
//     staging keeps it. On 2026-11-28 two lines of section 6 changed in every build, because the
//     owner opened the top-up to accounts without a subscription ("$8 top-up without a
//     subscription: yes, allow it"): the Free line and the Top-up line. The terms are dated
//     2026-11-28 (front matter `updated`) in every build.
//   - The privacy policy keeps its two changes that are no feature's text (Turnstile "if a free tool
//     on the website shows it", which the preview checkers can show, and "the daily clean-up") and
//     names Cloudflare Web Analytics (owner decision of 2026-11-27), so it has its own date: front
//     matter `updated`, which scripts/build-site.ts prints instead of legalUpdated of
//     site/site.config.json. The refund policy keeps legalUpdated.
//   - Each page shows the latest date that applies, so raising legalUpdated at a launch (GO-LIVE.md
//     sections 10 and 11c) dates every legal page without touching their front matter.
//   - Staging sells through Whop (site feature "whop", 2026-11-29): its three legal pages name Whop as
//     the payment processor instead of Paddle as the Merchant of Record, and `updated.whop` dates them
//     29 November 2026 there. Production sells through Whop too since go-live (GO-LIVE-WHOP.md step 4,
//     2026-11-29): its build has "whop", so `updated.whop` dates its three pages 29 November 2026, while
//     legalUpdated stays 2026-11-25 and every build without "whop" keeps its own dates. Outside the whop
//     feature's blocks production's text is the one pinned here, which is the text of production's
//     Paddle build (a switch back, "whop" left out); tests/node/whop-site.test.ts checks the Whop wording.
//   - Deploy 1 of the owner's rollout (2026-11-30, deployed that day) publishes cards from links and the
//     chart maker in production: their blocks of the terms and the privacy policy (feature:linkcards,
//     feature:charts), existing text that staging shows plus the owner's drafts approved on 2026-11-30 (the page's
//     image in the cards-from-links row, the chart charge record, the two chart paragraphs of the terms), are now
//     part of production's text, exactly as pinned in LINKCARDS_TERMS, CHARTS_TERMS, LINKCARDS_PRIVACY and
//     CHARTS_PRIVACY. The same approval changed "three fixed sizes" to "four fixed sizes" in every build (there are
//     four card sizes), so the terms are dated 2026-11-30 (`updated`) everywhere, and the privacy policy's
//     `updated.linkcards` and `updated.charts` are 2026-11-30.
//   - Deploy 2 of the rollout (2026-11-30, deployed that day) publishes PDF documents, bulk documents, the PDF toolkit
//     and email images in production: the blocks of the terms and the privacy policy of those four features
//     (feature:pdf, feature:batch, feature:toolkit, feature:email), existing text that staging shows, with the owner's
//     drafts approved on 2026-11-30 ("Deploy 2 legal: approved, the existing text plus file drafts 1, 7 and 10": the
//     images of a PDF document, the values sent to the toolkit, the free PDF tools' daily count), are now part of
//     production's text, exactly as pinned in PDF_TERMS ... EMAIL_PRIVACY and the swaps of their no-pdf text. Production's
//     text before deploy 2 (deploy 1's build) is still pinned against 89270a7 as before. The four features date their text
//     with `updated.pdf`, `updated.batch`, `updated.toolkit` and `updated.email` (2026-11-30) on both pages, so production's
//     dates do not move; legalUpdated stays 2026-11-25.
//   - Deploy 3 of the rollout (approved 2026-11-30, deployed 2026-12-01) publishes the AI image tools in production: the blocks
//     of the terms and the privacy policy of the feature "ai" (section 4b and the AI lines), existing text that staging
//     shows since 2026-11-28, with the owner's drafts 8 and 9 approved on 2026-11-30 ("Drafts 8 and 9 approved."): what is
//     kept of AI batches and the charge record of signed cover URLs (privacy section 5, AI_PRIVACY), and that a background
//     may look like pictures the model draws for others and may not be protected by copyright (terms section 4b,
//     AI_TERMS). Production's text before deploy 3 (deploy 2's build) is pinned as before. The owner's drafts 16 to 19,
//     approved on 2026-12-01 as worded in the recheck of that day ("Drafts 16, 17, 17b, 18 and 19: all approved as
//     worded in your re-checked version"), are part of the AI text too: draft 16 (the account ID of a refused QR link)
//     and draft 18 (an image whose charge could not be completed) in AI_PRIVACY, drafts 19, 17 and 17b (an image whose
//     count could not be completed, a request whose answer does not reach you, an error after the count) in AI_TERMS.
//     `updated.ai` dates the AI text 2026-12-01 on both pages, the day of that approval: the provisional date (GO-LIVE.md
//     section 12: the deploy day, UTC, if it is later), so production's terms and privacy policy show 1 December 2026
//     from deploy 3 on; legalUpdated stays 2026-11-25. On 2026-12-01 the owner also approved the corrected wording of
//     draft 17b ("…also counts") and the privacy policy's playground line ("Previews from the playground of the share
//     card builder", no feature's text, since the playground moved off the home page), so the privacy policy's own
//     `updated` is 2026-12-01 too (provisional in the same way) and every build dates it 1 December 2026.
//   - Drafts 20 and 21 (owner's decision of 2026-12-01: "5. Unpaid AI images: approved. Delete them after 7 days, with the
//     charge-code guard so a deleted image can never be charged, plus drafts 20 and 21 as written."): in AI_PRIVACY draft
//     20 replaces draft 18's last sentence ("Otherwise it is kept until your account is deleted."), and in AI_TERMS draft
//     21 follows draft 19's last sentence; both print AI.unpaidImageKeepDays through the token [[ai.unpaidKeepDays]].
//     AI text, so `updated.ai` dates them: 2026-12-01, provisional (GO-LIVE.md section 15: the production deploy day).
//   - Option B of the free brake (owner's decision of 2026-12-01, its own deploy right after deploy 3): approved change 1
//     of the terms' Top-up line ("A top-up adds images; ..." in every build, and with PDFs the sentence "While you hold
//     top-up images, PDFs you make on the Free plan are not paused by the daily limit on free PDF rendering."), dated
//     `updated` and `updated.pdf` 2026-12-01 (provisional: the day option B goes out, GO-LIVE.md section 13), so every
//     build dates the terms 1 December 2026.
//   - The release of GO-LIVE.md sections 14 to 17 (the four rounds of 2026-12-01 integrated on 2026-12-04: the approved
//     wording of 2026-12-01 (evening), drafts 20 and 21, the browser-time sentence of the terms) changes text only in
//     feature blocks: the terms' `updated.pdf`, `updated.batch` and `updated.ai` and the privacy policy's `updated.pdf`
//     and `updated.ai` are 2026-12-04, the provisional ship day (the lead moves them if production ships on a later UTC
//     day); `updated` stays 2026-12-01 on both pages. So every build that publishes PDFs or AI images (staging,
//     production, deploy 2's build) dates the terms and the privacy policy 4 December 2026, and a build with neither
//     (deploy 1's, the base build) still 1 December 2026.
//   - The ship of 2026-12-12 (the owner: "Set the Terms and Privacy "Last updated" dates to today's ship date."): `updated`
//     and `updated.office` are 2026-12-12 on both pages, so every build (production, staging, the plain build) dates the
//     terms and the privacy policy 12 December 2026; the refund policy keeps its dates.
// The 89270a7 texts are pinned by their git blob ids, so the test needs no git history; where
// history is there, it also compares the text itself, for a readable diff.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FEATURES, applyFeatureBlocks, renderSite, siteFeatures, type RenderedSite } from '../../scripts/build-site';
import { PDF } from '../../src/config';
import siteConfig from '../../site/site.config.json';
import { AI } from '../../src/config';
import { DEPLOY_1_BUILD_ENV, DEPLOY_2_BUILD_ENV, DEPLOY_2_SITE_FEATURES, DEPLOY_3_SITE_FEATURES, OFFICE_SITE_FEATURES } from './helpers/production-switches';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const NOW = new Date('2026-11-27T12:00:00Z');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');
const temp = mkdtempSync(join(tmpdir(), 'ltc-legal-'));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

/** The previous production deploy, and the git blob ids of its legal pages (git rev-parse 89270a7:linktocard/site/content/<page>.md). */
const PREVIOUS_PRODUCTION = '89270a7';
const BLOBS_89270A7 = {
  terms: '23934625414bb3c75541435f119ec9b5c2484540',
  privacy: '376bbfd54793de3502bb0daab9eaf5f49fe6afb5',
  refund: 'e0f8e2d908248dd6e532359482b0d1dd64b57541',
} as const;
type LegalPage = keyof typeof BLOBS_89270A7;

/** The id git gives a file with this content. */
const blobId = (text: string): string => {
  const bytes = Buffer.from(text.replace(/\r\n/g, '\n'), 'utf8');
  return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
};

/** The page's source at a commit (89270a7 by default), or null where the checkout has no such history (a shallow clone). */
function previousSource(page: LegalPage, commit: string = PREVIOUS_PRODUCTION): string | null {
  const shown = spawnSync('git', ['show', `${commit}:./site/content/${page}.md`], { cwd: ROOT, encoding: 'utf8' });
  return shown.status === 0 ? shown.stdout : null;
}

const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };

/** The variables a deploy script sets in front of `npm run build:site` (as tests/node/production-site.test.ts reads them). */
function buildEnv(script: string): Record<string, string> {
  const step = (pkg.scripts[script] ?? '').split('&&').map((part) => part.trim()).find((part) => part.endsWith('npm run build:site'));
  if (!step) throw new Error(`${script} does not run npm run build:site`);
  const env: Record<string, string> = {};
  for (const assignment of step.slice(0, -'npm run build:site'.length).trim().split(/\s+/).filter(Boolean)) {
    const match = /^([A-Z_]+)=(.*)$/.exec(assignment);
    if (!match) throw new Error(`${script}: "${assignment}" is not NAME=value`);
    env[match[1]!] = match[2]!;
  }
  return env;
}

/** The page's Markdown source as the production build reads it: its feature blocks applied. */
const productionSource = (page: LegalPage): string =>
  applyFeatureBlocks(read(`site/content/${page}.md`), siteFeatures(buildEnv('deploy:production')), `site/content/${page}.md`);
/** The site environment of production's Paddle build (a switch back, GO-LIVE-WHOP.md stage B): deploy:production without "whop". */
const paddleProductionEnv = (): Record<string, string> => {
  const env = buildEnv('deploy:production');
  return { ...env, SITE_FEATURES: (env.SITE_FEATURES ?? '').split(',').filter((feature) => feature !== 'whop').join(',') };
};
/** The page's Markdown source as production's Paddle build reads it: production's text outside the whop feature's blocks. */
const paddleProductionSource = (page: LegalPage): string =>
  applyFeatureBlocks(read(`site/content/${page}.md`), siteFeatures(paddleProductionEnv()), `site/content/${page}.md`);
/**
 * Production's Paddle build before the ship of 2026-12-12 (office files to PDF): deploy:production without "whop" and
 * without "office", the text production printed from deploy 3 to round 2 of 2026-12-10.
 */
const paddleBeforeOfficeEnv = (): Record<string, string> => {
  const env = paddleProductionEnv();
  return { ...env, SITE_FEATURES: (env.SITE_FEATURES ?? '').split(',').filter((feature) => !(OFFICE_SITE_FEATURES as readonly string[]).includes(feature)).join(',') };
};
/** The page's Markdown source as that build reads it. */
const paddleBeforeOfficeSource = (page: LegalPage): string =>
  applyFeatureBlocks(read(`site/content/${page}.md`), siteFeatures(paddleBeforeOfficeEnv()), `site/content/${page}.md`);
/** Production's Paddle build as deploy 1 left it (DEPLOY_1_BUILD_ENV without "whop"): before deploy 2's four features. */
const deploy1PaddleEnv = (): Record<string, string> => ({
  SITE_FEATURES: DEPLOY_1_BUILD_ENV.SITE_FEATURES.split(',').filter((feature) => feature !== 'whop').join(','),
  SITE_PDF: DEPLOY_1_BUILD_ENV.SITE_PDF,
});
/** The page's Markdown source as that build reads it: production's text before deploy 2, outside the whop feature's blocks. */
const deploy1PaddleSource = (page: LegalPage): string =>
  applyFeatureBlocks(read(`site/content/${page}.md`), siteFeatures(deploy1PaddleEnv()), `site/content/${page}.md`);
/** Production's Paddle build as deploy 2 left it (DEPLOY_2_BUILD_ENV without "whop"): before deploy 3's AI text. */
const deploy2PaddleEnv = (): Record<string, string> => ({
  SITE_FEATURES: DEPLOY_2_BUILD_ENV.SITE_FEATURES.split(',').filter((feature) => feature !== 'whop').join(','),
  SITE_PDF: DEPLOY_2_BUILD_ENV.SITE_PDF,
});
/** The page's Markdown source as that build reads it: production's text before deploy 3, outside the whop feature's blocks. */
const deploy2PaddleSource = (page: LegalPage): string =>
  applyFeatureBlocks(read(`site/content/${page}.md`), siteFeatures(deploy2PaddleEnv()), `site/content/${page}.md`);

const text = (html: string): string =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
const html = (site: RenderedSite, outPath: string): string => {
  const found = site.pages.find((page) => page.outPath === outPath);
  if (!found) throw new Error(`no page ${outPath}`);
  return found.html;
};
const mainOf = (page: string): string => page.slice(page.indexOf('<main'), page.indexOf('</main>'));
const lastUpdated = (page: string): string[] => [...text(mainOf(page)).matchAll(/Last updated:? (\d{1,2} [A-Z][a-z]+ \d{4})/g)].map((match) => match[1]!);

/** The `updated.<feature>` lines of a page's front matter: the dates of text that only a build with that feature prints. */
const featureDates = (source: string): string[] => (source.split(/^---$/m)[1] ?? '').split('\n').filter((line) => line.startsWith('updated.'));
/** The line the owner published in every build on 2026-11-27 (it was feature:pdf text before). */
const COUNTERFEIT_RULE =
  '- create counterfeit or misleading documents in any form the service produces, such as fake invoices or receipts, bank statements, utility bills, identity documents, or certificates that claim to come from an issuer that did not issue them;';
/**
 * The two lines of section 6 that changed on 2026-11-28, each with its text in 89270a7. The owner's
 * decision of that day lets an account without a subscription buy the top-up, which made both
 * untrue: a Free account with a top-up keeps rendering past its monthly allowance, and the top-up
 * is no longer "available on paid plans".
 */
const TOPUP_WITHOUT_SUBSCRIPTION: ReadonlyArray<{ now: string; before: string }> = [
  {
    now: '- **Free:** [[plan.free.images]] images per month. Free-plan images carry a small mark in one corner. When the monthly allowance and any top-up you bought are used up, new images are not rendered until the next month: it is a hard stop, and nothing is charged automatically.',
    before:
      '- **Free:** [[plan.free.images]] images per month. Free-plan images carry a small mark in one corner. When the monthly allowance is used up, new images are not rendered until the next month: it is a hard stop, and there are no charges.',
  },
  {
    now: '- **Top-up (optional):** [[topup.price]] for [[topup.images]] extra images, available on [[topup.plans]]. A top-up is only ever bought by you, by hand. It is never billed automatically. Top-up images are used after your monthly allowance runs out and stay valid for [[topup.validDays]] days from purchase. A top-up adds images only: it does not change your plan, and Free-plan images keep their mark.',
    before:
      '- **Top-up (optional):** [[topup.price]] for [[topup.images]] extra images, available on paid plans. A top-up is only ever bought by you, by hand. It is never billed automatically. Top-up images are used after your monthly allowance runs out and stay valid for [[topup.validDays]] days from purchase.',
  },
];

/**
 * Option B of the free brake (the owner's approved change 1 of 2026-12-01, terms line 183): the Top-up line of section
 * 6 as every build prints it (`noPdf`: "images;" in place of "images only:", no PDF sentence) and as a build with PDFs
 * prints it (`pdf`: the approved sentence on PDFs in a feature:pdf block at its end), and the line of 2026-11-28 it
 * replaced (`before`). Dated `updated` and `updated.pdf` 2026-12-01 (provisional: the day option B goes out, UTC,
 * GO-LIVE.md section 13).
 */
const OPTION_B_TOPUP = {
  noPdf:
    '- **Top-up (optional):** [[topup.price]] for [[topup.images]] extra images, available on [[topup.plans]]. A top-up is only ever bought by you, by hand. It is never billed automatically. Top-up images are used after your monthly allowance runs out and stay valid for [[topup.validDays]] days from purchase. A top-up adds images; it does not change your plan, and Free-plan images keep their mark.',
  pdfSentence: ' While you hold top-up images, PDFs you make on the Free plan are not paused by the daily limit on free PDF rendering.',
  before: TOPUP_WITHOUT_SUBSCRIPTION[1]!.now,
} as const;
/**
 * The owner's approved wording 1 of 2026-12-01 (evening: "Approved 1–3 exactly as written"): in a build with bulk
 * documents (feature "batch", which needs "pdf"), option B's sentence on PDFs names the one Free-plan PDF that a top-up
 * does not keep from being paused, the Bulk tab's preview (POST /api/tools/pdf, braked for everyone). feature:batch text,
 * dated `updated.batch` 2026-12-01 (provisional: the day it ships, UTC, GO-LIVE.md section 16). A build with PDFs and
 * without bulk documents prints option B's sentence as before.
 */
const BULK_PREVIEW_CLAUSE = ', except the "Preview row 1" check in the Bulk documents tab of your dashboard, which the free PDF tool makes';
/** Option B's sentence on PDFs without its full stop: the clause goes in before it. */
const OPTION_B_PDF_STEM = OPTION_B_TOPUP.pdfSentence.slice(0, -1);
/**
 * The source line, as site/content/terms.md has it: option B's sentence on PDFs in a feature:pdf block, the clause in a
 * feature:batch block after it, and the full stop in a feature:pdf block of its own (blocks do not nest).
 */
const OPTION_B_TOPUP_SOURCE = `${OPTION_B_TOPUP.noPdf}<!-- feature:pdf -->${OPTION_B_PDF_STEM}<!-- /feature:pdf --><!-- feature:batch -->${BULK_PREVIEW_CLAUSE}<!-- /feature:batch --><!-- feature:pdf -->.<!-- /feature:pdf -->`;
/** In a build with bulk documents, the line with the clause, put back to the line of a build with PDFs only. */
const BULK_PREVIEW_TERMS_SWAPS: ReadonlyArray<{ now: readonly string[]; before: readonly string[] }> = [
  { now: [`${OPTION_B_TOPUP.noPdf}${OPTION_B_PDF_STEM}${BULK_PREVIEW_CLAUSE}.`], before: [`${OPTION_B_TOPUP.noPdf}${OPTION_B_TOPUP.pdfSentence}`] },
];
/** In a build with PDFs, the line with the PDF sentence, put back to the line every build prints. */
const OPTION_B_TERMS_SWAPS: ReadonlyArray<{ now: readonly string[]; before: readonly string[] }> = [
  { now: [`${OPTION_B_TOPUP.noPdf}${OPTION_B_TOPUP.pdfSentence}`], before: [OPTION_B_TOPUP.noPdf] },
];

/**
 * The browser-time cap (the owner's decision of 2026-12-01, "4. Browser time: approved ... along with your Terms
 * sentence"): the approved sentence, character for character, right after "a failed render is not counted." in the
 * feature:pdf paragraph "What a PDF counts as" (dated `updated.pdf`, 2026-12-01, provisional: the day it ships, UTC,
 * GO-LIVE.md section 17). In a build with PDFs, the line with the sentence, put back to the line of deploy 2.
 */
const TIMECAP_TERMS_SENTENCE =
  ' To keep the service available to everyone, the time our renderer spends on your PDFs is limited per day, as the PDF documentation describes; renders that fail use that time too, but are never counted as images.';
const TIMECAP_TERMS_SWAPS: ReadonlyArray<{ now: readonly string[]; before: readonly string[] }> = [
  {
    now: [
      '**What a PDF counts as:** a PDF of 1 to [[pdf.basePages]] pages counts as [[pdf.baseUnits]] images, and every further [[pdf.extraPagesPerUnit]] pages started count as one more, up to [[pdf.maxUnits]] images for the longest PDF of [[pdf.maxPages]] pages. A PDF is taken as one block, from your monthly allowance or from a single top-up, never split between them; if neither has enough left, it is not rendered or not delivered, and nothing is charged. Like images, a PDF is stored for the cache period of your plan and served again without counting, and a failed render is not counted.' +
        TIMECAP_TERMS_SENTENCE +
        ' PDFs made on the Free plan carry the line "[[pdf.freeMark]]" in the footer of every page.',
    ],
    before: [
      '**What a PDF counts as:** a PDF of 1 to [[pdf.basePages]] pages counts as [[pdf.baseUnits]] images, and every further [[pdf.extraPagesPerUnit]] pages started count as one more, up to [[pdf.maxUnits]] images for the longest PDF of [[pdf.maxPages]] pages. A PDF is taken as one block, from your monthly allowance or from a single top-up, never split between them; if neither has enough left, it is not rendered or not delivered, and nothing is charged. Like images, a PDF is stored for the cache period of your plan and served again without counting, and a failed render is not counted. PDFs made on the Free plan carry the line "[[pdf.freeMark]]" in the footer of every page.',
    ],
  },
];

/**
 * What production publishes of the terms and the privacy policy since deploy 1 of the rollout (2026-11-30): the
 * blocks of cards from links (feature "linkcards") and of the chart maker (feature "charts"), each as the lines it
 * adds to the source (the markers take their own lines with them). Existing text of site/content/terms.md and
 * privacy.md, which staging publishes too.
 */
const LINKCARDS_TERMS: ReadonlyArray<readonly string[]> = [
  ['', 'It can also make a card from what a web page that you name says about itself, such as its title, description and icon. To do so it fetches that one page, in the same way as the Open Graph checker.'],
  ['**Cards from links:** a card made from a page counts as one image, like any card. Reading the page does not count as an image.', ''],
];
/** The owner's drafts 4 and 5, approved on 2026-11-30: what chart images are, and how they count. */
const CHARTS_TERMS: ReadonlyArray<readonly string[]> = [
  ['', 'It also draws chart images from a chart described as JSON, through a signed URL, a REST endpoint and the free chart maker pages. A chart image has the width and height the chart names, within the limits in the documentation.'],
  ['**Chart images:** a chart counts as one image the first time it is drawn for your account, in each format. When its stored copy has expired, it is drawn again without counting for [[charts.chargeMemoryDays]] days from that count. The free chart maker pages count nothing, store nothing and always carry the Free-plan mark.', ''],
];
/** The owner's draft 6, approved on 2026-11-30, in every build: there are four card sizes (og, square, portrait, email). */
const FOUR_SIZES = { now: '- Output is PNG, JPEG or WebP, in four fixed sizes.', before: '- Output is PNG, JPEG or WebP, in three fixed sizes.' };
const LINKCARDS_PRIVACY: ReadonlyArray<readonly string[]> = [
  ['| **Cards from links**: the page address you name, what that page says about itself (title, description, site name, icon, image and theme colour) and the card made from it | You send the address through the API or sign it into a link URL; anyone who opens that link URL makes the service read the page when it is due. |'],
  ['', 'When you make a card from a link, our server reads that page in the same way as the Open Graph checker described below.'],
  ['- **Cards from links:** the card, for the cache period of the plan; what was read from the page, for [[inspect.cacheMinutes]] minutes, like an Open Graph checker result.'],
];
const CHARTS_PRIVACY: ReadonlyArray<readonly string[]> = [
  ['| **Free chart maker**: the chart you enter (its type, labels, numbers and titles), which our server uses only to draw the image and send it straight back to your browser; neither the chart nor the image is stored, only a count of requests per IP address (IPv6: per /64 network) for the rate limit | You enter it on the [chart maker](/tools/chart-maker) pages. |'],
  // The owner's draft 3, approved on 2026-11-30: the charge record of an API or signed chart.
  ['- **Chart images** made through a signed chart URL or the API: each image for the cache period of your plan, like any card. For each chart we count, we keep a record that it was counted: your account id and a one-way hash of the chart, no text from it. It is kept for [[charts.chargeMemoryDays]] days from that count so the chart is not counted again, and is deleted with your account.'],
];

/**
 * What deploy 2 of the rollout (2026-11-30) adds to production's terms and privacy policy: the blocks of PDF documents
 * (feature "pdf"), bulk documents ("batch"), the PDF toolkit ("toolkit") and email images ("email"), each as the lines it
 * adds to the source, and where a feature:pdf block replaces a feature:no-pdf one, the lines it prints now and the lines
 * it printed before (the swaps). Existing text of site/content/terms.md and privacy.md, which staging publishes too, with
 * the owner's drafts approved on 2026-11-30: draft 1 (the images of a PDF document, PDF_PRIVACY), draft 7 (the values sent
 * with toolkit files, TOOLKIT_PRIVACY) and draft 10 (the free PDF tools' daily count: PDF_TERMS, PDF_PRIVACY and the free
 * tools' retention line of PDF_PRIVACY_SWAPS).
 */
const PDF_TERMS: ReadonlyArray<readonly string[]> = [
  ['', 'It also renders PDF documents from HTML and CSS templates, through a REST endpoint or a signed link, from your own HTML or from one of its PDF starter templates.'],
  ['', 'The website also offers free PDF tools: HTML to PDF, an invoice generator and a certificate generator. They need no account, make at most [[pdf.toolPdfsPerHour]] PDFs per hour and [[pdf.toolPdfsPerDay]] per day from one network, print the line "[[pdf.freeMark]]" in the footer of every page and do not store the PDF. What you put into a document made with them is your responsibility, as with every other use of the service (section 4).'],
  ['', 'Counterfeit and misleading documents are always urgent. When we receive a report that the service was used to make one, we suspend the API keys and the account involved straight away, look into the report, and tell you afterwards.'],
  ['**What a PDF counts as:** a PDF of 1 to [[pdf.basePages]] pages counts as [[pdf.baseUnits]] images, and every further [[pdf.extraPagesPerUnit]] pages started count as one more, up to [[pdf.maxUnits]] images for the longest PDF of [[pdf.maxPages]] pages. A PDF is taken as one block, from your monthly allowance or from a single top-up, never split between them; if neither has enough left, it is not rendered or not delivered, and nothing is charged. Like images, a PDF is stored for the cache period of your plan and served again without counting, and a failed render is not counted. PDFs made on the Free plan carry the line "[[pdf.freeMark]]" in the footer of every page.', ''],
];
const BATCH_TERMS: ReadonlyArray<readonly string[]> = [
  ['', 'It also makes PDF documents in bulk, one for every row of data you send, and can give each document a public verification page (section 4a).'],
  ['- issue documents with a verification record that names an issuer, an accreditation, an achievement or a recipient that is not real or that the issuer did not authorise, or present a verification page as proof of more than it states;'],
  ['', '## 4a. Verification pages', '', 'When you issue documents with verification, each document gets a record and a public page that anyone with its link or its printed QR code can open. The page shows the recipient, title, achievement, issuer name and date as you entered them, whether the record is valid or revoked, and the domain of the email address you sign in with (or, for a public email provider, that the account has a personal email address). By issuing a verified document you confirm that you are allowed to publish those facts, including the recipient\'s name, and that the recipient knows the page exists.', '', 'The page confirms only that your account created the record. We do not check who you are, whether you may issue the document, or whether its facts are true, and the page says so. You are responsible for revoking a record that is wrong or no longer valid. A revoked record is shown as revoked for [[batch.revokedRetentionDays]] days and is then deleted; all records are deleted with your account.', '', 'Anyone can report a record from its page. A record reported as false or misleading is handled like a counterfeit document (section 4): while we look into it, the records of the account involved are not shown.'],
  ['**Bulk documents:** each document of a batch counts like a PDF of its pages when it is made. A batch is accepted only when at least [[pdf.baseUnits]] images per row are left; if the images run out during a batch, the remaining documents are not made and nothing is charged for them.', ''],
];
const TOOLKIT_TERMS: ReadonlyArray<readonly string[]> = [
  ['', 'It also offers a PDF toolkit that merges, splits, stamps, fills and password-protects PDF files, lists the fields of PDF forms and turns images into PDFs, from files you send it or link to. The website\'s free Merge PDF and Image to PDF tools work in your browser: the files you choose there are not sent to us.'],
  ['- send files to the PDF toolkit that you have no right to copy or change, or use it to hide or remove a mark, a signature or a notice that someone else put on a document;'],
  ['', '**Files you send to the PDF toolkit** stay yours too. We use them only to make the result you asked for, while the request runs, and do not keep them. The result is stored like your other documents.'],
  ['**PDF toolkit:** a result counts one image for each started block of [[toolkit.pagesPerUnit]] pages, at least one, taken as one block; a split counts each file it makes; listing a form\'s fields counts nothing. Every request that succeeds counts, also when it repeats an earlier one. Results made on the Free plan carry the line "[[pdf.freeMark]]" on every page.', ''],
];
const EMAIL_TERMS: ReadonlyArray<readonly string[]> = [
  ['', 'Signed image URLs can also have open fields, short values such as a first name that an email platform fills in for each reader when it sends an email.'],
  ['- use open fields in emails sent to people who did not agree to receive them, for anything other than short display text (never email addresses or other personal details), or to show text that breaks these rules;'],
  ['', '**Personalized email images:** each distinct set of open-field values is one image, counted when it is first rendered, from the allowance of the account that owns the site. Each site can render only a limited number of new ones per day; the documentation lists the numbers.'],
];
const PDF_PRIVACY: ReadonlyArray<readonly string[]> = [
  ['| **PDF documents**: the HTML, CSS and data you send to be made into a PDF, the PDF itself, and for each PDF that reaches the renderer a record of the pages and the browser time it used | You send them through the API or a signed PDF link. |', '| **Free PDF tools**: the HTML, CSS or form entries you send to be made into a PDF, and a count of PDFs per IP address (IPv6: per /64 network) for the current hour and day (UTC) | You enter them on the [HTML to PDF](/tools/html-to-pdf), [invoice generator](/tools/invoice-generator) or [certificate generator](/tools/certificate-generator) page. |'],
  ['To make a PDF, the service sends the document\'s HTML, with your data filled in and its images already embedded, to Cloudflare Browser Run, Cloudflare\'s browser service, which prints it and returns the PDF. Cloudflare is already our host, so no further company receives your document. We ask Browser Run not to cache the result. The free PDF tools work the same way.', ''],
  ['', 'The images of a PDF document, such as the logo address you enter in the invoice or certificate generator, are downloaded in the same way before it is printed.'],
  ['The free PDF tools set no cookie either, and may ask for the same Turnstile check described below.', ''],
];
const BATCH_PRIVACY: ReadonlyArray<readonly string[]> = [
  ['| **Bulk documents and certificate records**: the rows you send, one per document, the documents made from them, and for each verified document a record of the recipient\'s name, the title, the achievement, the issuer name and the date as you entered them | You send them through the API, or through the dashboard\'s Bulk documents tab, which reads your CSV file in your browser and sends only the values you match to the template. |', '| **Visits to verification pages**: the IP address of whoever opens a page or its JSON version, counted for rate limiting | Created when someone opens a verification link or scans its QR code. |'],
  ['', '**Verification pages are public.** Anyone who has the link or the printed QR code of a verified document can see its record: the recipient\'s name and the other facts as the issuer entered them, whether it is valid or revoked, and the domain of the email address the issuing account signs in with (for a public email provider, only that the account has a personal email address). The pages ask search engines not to index them, their titles and link previews do not contain the recipient\'s name, and the JSON version can be read from any website. The issuer decides what a record says and is responsible for being allowed to publish it.'],
  ['- **To run verification pages:** showing each verified record to whoever opens its link, and looking into reports about records.'],
  ['- **Bulk documents:** the rows you send and the status of each document are kept until the batch has finished and the storage time of its last document has ended; the daily clean-up then deletes them, normally within a day. The documents are kept for the cache period of your plan, like other PDFs.', '- **Certificate records:** for as long as the issuing account exists. A revoked record is kept for [[batch.revokedRetentionDays]] days after the revocation, so its page can say that it was revoked, and is then deleted. Deleting the account deletes all of its records.'],
  ['If you are named on a verification page, the issuer decides about that record: ask the issuer to correct or revoke it, or use the page\'s "Report this certificate" link to tell us.', ''],
  ['Verification pages set no cookie and load no script.', ''],
];
const TOOLKIT_PRIVACY: ReadonlyArray<readonly string[]> = [
  ['| **PDF toolkit files**: the PDFs and images you send, upload or link to, the values you send with them (such as form entries, stamp text and passwords), and the files the toolkit makes from them | You send them through the API. The free [Merge PDF](/tools/merge-pdf) and [Image to PDF](/tools/image-to-pdf) pages do not send your files to us at all: they work in your browser. |'],
  ['', 'When you give the PDF toolkit the address of a file, our server downloads that file from its host in the same way, identifying itself as `LinkToCard-FileFetcher/1.0`.'],
  ['- **Files sent to the PDF toolkit,** the values sent with them, and files it downloads for you: not stored; they are read while the request runs. Its results: for the cache period of your plan.'],
];
const EMAIL_PRIVACY: ReadonlyArray<readonly string[]> = [
  ['| **Open-field values**: the short values, such as a first name, that an email platform puts into a personalized image\'s address for each reader, and the images made from them | They arrive when a reader\'s mail app, or its image proxy, loads the image, like any image request. |'],
  ['', '**Open-field values travel in image addresses.** The account owner decides which values an email sends; use open fields for short display text, such as a first name, not for email addresses or other personal details. The rendered image shows the value and is stored like any card.'],
  ['- **Personalized email images:** each image, and so the value it shows, for the cache period of the site owner\'s plan, like any card. Which new personalized images each site rendered on each UTC day (the site id and a one-way hash of each image, no text from the image): until the end of the next day (UTC); the daily clean-up then deletes them. For each email image we count, we keep a record that it was counted: your account id and a one-way hash of the image\'s content, no text from the image. It is kept for [[email.chargeMemoryDays]] days from that count so the image is not counted again, and is deleted with your account.'],
];
const PDF_TERMS_SWAPS: ReadonlyArray<{ now: readonly string[]; before: readonly string[] }> = [
  {
    now: ['- Card images are PNG, JPEG or WebP, in four fixed sizes. PDF documents have at most [[pdf.maxPages]] pages.', '- Card images are rendered with the open-source Satori and resvg libraries on Cloudflare Workers. That is not a web browser. It supports a subset of HTML and CSS, does not run JavaScript, and will not always match a browser pixel for pixel.', '- PDF documents are rendered by Cloudflare Browser Run, which runs a headless Chrome browser on Cloudflare\'s network, from the HTML the service sends it, with JavaScript turned off and no network access. A PDF will not always look exactly like the same HTML in your own browser.'],
    before: ['- Output is PNG, JPEG or WebP, in four fixed sizes.', '- Rendering uses the open-source Satori and resvg libraries on Cloudflare Workers. It is not a web browser. It supports a subset of HTML and CSS, does not run JavaScript, and will not always match a browser pixel for pixel.'],
  },
  {
    now: ['- get around quotas or rate limits, for example with multiple free accounts, or remove, hide or crop out the small mark on Free-plan images or the footer line on Free-plan and free-tool PDFs;'],
    before: ['- get around quotas or rate limits, for example with multiple free accounts, or remove, hide or crop out the small mark on Free-plan images;'],
  },
  {
    now: ['**Your content stays yours.** You own your templates, the fonts and images you upload or reference, the data you send to be rendered, and the images and other files the service produces for you.'],
    before: ['**Your content stays yours.** You own your templates, the fonts and images you upload or reference, the data you send to be rendered, and the images the service produces for you.'],
  },
];
/**
 * The owner's approved wording 2 of 2026-12-01 (evening): the privacy policy's row on records of PDF renders names the
 * top-up status recorded with each Free render (browser_usage.plan 'free_topup', src/pdf/guard.ts). feature:pdf text,
 * dated `updated.pdf` 2026-12-01 (provisional: the day it ships, UTC, GO-LIVE.md section 16). `before` is the row of
 * deploy 2.
 */
const RECORDS_OF_PDF_RENDERS = {
  now: '- **Records of PDF renders** (when, which account if any and its plan at the time, including whether a Free account held top-up images then, whether it worked, the pages and the browser time; no document content): [[pdf.browserUsageRetentionDays]] days.',
  before: '- **Records of PDF renders** (when, which account if any and its plan at the time, whether it worked, the pages and the browser time; no document content): [[pdf.browserUsageRetentionDays]] days.',
} as const;
/** In a build with PDFs, the row of 2026-12-01 put back to deploy 2's row. */
const RECORDS_PRIVACY_SWAPS: ReadonlyArray<{ now: readonly string[]; before: readonly string[] }> = [
  { now: [RECORDS_OF_PDF_RENDERS.now], before: [RECORDS_OF_PDF_RENDERS.before] },
];
const PDF_PRIVACY_SWAPS: ReadonlyArray<{ now: readonly string[]; before: readonly string[] }> = [
  {
    now: ['- **To provide the service:** signing you in, rendering and caching images and PDF documents, counting usage against your plan, and running the Open Graph checks you ask for.', '- **To keep rendering affordable:** the pages and browser time of each PDF tell us what PDF rendering costs and warn us when it costs more than planned.'],
    before: ['- **To provide the service:** signing you in, rendering and caching images, counting usage against your plan, and running the Open Graph checks you ask for.'],
  },
  {
    now: ['- **Rendered images and PDF documents:** for the cache period of your plan, which is [[plan.free.cacheDays]] days on Free, [[plan.starter.cacheDays]] days on Starter and [[plan.pro.cacheDays]] days on Pro.', '- **PDFs from the free PDF tools:** not stored. The PDF goes straight back to your browser. The count of PDFs per IP address or network is kept until the end of that hour, and the daily count until the end of that day (UTC); the daily clean-up then deletes it, normally within a day.', RECORDS_OF_PDF_RENDERS.before, '- **Failed PDF requests:** when a PDF fails because of the document, the error message we answered with is kept under the request\'s id for [[pdf.failedRenderMemoryMinutes]] minutes, so the same request gets the same answer without being printed again. The count of such failures (and of renders in progress) per account, per site and for all sites of an account is kept until the end of the next day (UTC). The daily clean-up then deletes both, normally within a day.'],
    before: ['- **Rendered images:** for the cache period of your plan, which is [[plan.free.cacheDays]] days on Free, [[plan.starter.cacheDays]] days on Starter and [[plan.pro.cacheDays]] days on Pro.'],
  },
];

/**
 * What deploy 3 of the rollout (approved 2026-11-30, deployed 2026-12-01) adds to production's terms and privacy policy: the
 * blocks of the AI image tools (feature "ai"), each as the lines it adds to the source, and the one feature:ai line that
 * replaces a feature:no-ai one (the swap). Existing text of site/content/terms.md and privacy.md, which staging publishes
 * since 2026-11-28, with the owner's drafts approved on 2026-11-30 ("Drafts 8 and 9 approved."): draft 8 (AI batches and
 * the charge record of signed cover URLs, AI_PRIVACY, in place of DRAFT_8_REPLACES) and draft 9 (a background may look
 * like others' pictures and may not be protected by copyright, AI_TERMS, after the QR caveat of section 4b).
 */
const DRAFT_8 = ['- **AI batches:** a batch and its items (the titles, descriptions and links, and the address of its feed) are kept until your account is deleted.', '- **Signed cover URLs:** for each one we count, a record that it was counted (your account id and a one-way hash, no text from the cover), kept for [[ai.signedCoverChargeDays]] days from that count so it is not counted again, and deleted with your account.'] as const;
const DRAFT_8_REPLACES = '- **AI batches:** the items of a batch are kept with the batch.';
const DRAFT_9 = 'A background drawn by the model may look like pictures it draws for other people, and we do not promise that it can be protected by copyright.';
/**
 * Round 2 of 2026-12-10 (the Roblox clothing maker): section 3's rule for buying as an account holder under 18, in every
 * build, right after "old enough to enter into a contract"; and, from the review of round 2, the minimum age of 13 before
 * it. Both in the owner's wording of 2026-12-10 (decisions 2 and 4).
 */
const AGE_RULE = {
  sentence: 'If you are under 18, you need the permission of a parent or guardian to buy a plan or a top-up.',
  before: 'You must be old enough to enter into a contract where you live. If you use the service for a company or another person, you confirm that you are allowed to accept these terms for them.',
  now: 'You must be at least 13 years old to use the service, or older if the law of your country requires it. You must be old enough to enter into a contract where you live. If you are under 18, you need the permission of a parent or guardian to buy a plan or a top-up. If you use the service for a company or another person, you confirm that you are allowed to accept these terms for them.',
} as const;
/**
 * The review of round 2 of 2026-12-10: section 10 of the privacy policy, in every build, matches the minimum age of the
 * terms (AGE_RULE) instead of saying that the service is made for developers and businesses and not directed at children.
 * Approved as written by the owner on 2026-12-10 (decision 3).
 */
const CHILDREN_PRIVACY = {
  before: 'The service is made for developers and businesses. It is not directed at children, and we do not knowingly collect personal data from children. If you believe a child has given us personal data, email us and we will delete it.',
  now: 'The service is not meant for children under 13, and we do not knowingly collect personal data from them. If you believe a child under 13 has given us personal data, email us and we will delete it.',
} as const;
// Round 1 of 2026-12-10 (game images): the AI paragraph's first sentence names a game icon, and a second sentence says
// what a game thumbnail counts (AI_GAME_SIZES in src/config.ts). Both approved by the owner on 2026-12-10 and live in
// production since then. Round 2 of 2026-12-10 adds "a Roblox shirt or pants template" to the first sentence
// (AI_CLOTHING; approved by the owner on 2026-12-10). Its fix D6 says that the model draws the pattern of such a template
// too, and the owner's decision 1 leaves clothing templates out of the Free-plan mark: both approved by the owner on
// 2026-12-12.
const AI_TERMS: ReadonlyArray<readonly string[]> = [
  ['', 'It also offers AI image tools: covers, newsletter headers and QR codes on a background picture drawn by an AI model (section 4b). The model draws only the background, or the pattern of a Roblox shirt or pants template. Your text, your logo and the QR code are drawn by the service\'s own renderer.'],
  ['', '## 4b. AI images', '', 'The outputs of the AI image tools are made by Black Forest Labs\' FLUX.2 [klein] model, run by Cloudflare Workers AI.', '', 'You may not use the AI image tools to make, or to try to make:', '', '- nudity or sexual content;', '- the face of a real person, a face swap, an avatar or any other likeness of a person;', '- the logo or mark of a brand that you do not own or may not use;', '- documents, identity documents or anything that resembles a verification document, such as a passport, an ID card, a driving licence, a certificate, a ticket, a badge, or a bank or utility statement;', '- anything that impersonates a person, a brand or an organisation;', '- QR codes that mislead people about where they lead, or that lead to phishing, malware or any other page made to deceive or harm the people who scan them.', '', 'When you upload a logo or a reference image, you promise that it is yours or that you have the right to use it in this way, and that it shows no person, no face, no document and no logo of a brand you do not own.', '', 'Each background picture is checked automatically before it is used, and each QR code is read back by a decoder before you get it. These checks can miss things, so look at an image before you use it. A QR code that passed our check is not guaranteed to scan on every device, camera, printer or screen: test it before you print it.', '', 'A background drawn by the model may look like pictures it draws for other people, and we do not promise that it can be protected by copyright.', '', 'We may refuse to make an image, remove an image or a QR code made with the service, and suspend or close an account that breaks these rules. Section 4 applies to how we act: where the matter is urgent, such as a QR code that leads to phishing or malware, we may act at once and tell you afterwards. Anyone can report an AI image or a QR code made with the service, from the tool page or at <[[site.supportEmail]]>, and we look into every report.'],
  ['**AI images:** a full-size AI image counts as [[ai.creditsPerImageImages]] when it is made: a cover, a newsletter header, a QR code, a game icon, a Roblox shirt or pants template, each finished cover of a batch and the first view of a signed cover URL. A game thumbnail counts as [[ai.thumbnailCreditsImages]], taken together from the monthly images or from one top-up. If an error on our side, or our server stopping, keeps an image from being counted when it is made, it is not counted, shown in your dashboard or served at that time. A cover of a signed cover URL or of a batch is then counted once, and shown from then on, if a later view of that URL or a later try of the batch charges it; if the account has no credit left for it then, the cover is deleted instead. Any other such image is never counted or shown. An image still not counted is deleted by our daily clean-up after it is [[ai.unpaidKeepDays]] days old. A later view of that signed cover URL, or a later try of that batch item, then makes a new cover, when one can be made at that time, and it is counted once, like a first view. [[ai.paidByText]] Previews, and requests that are refused or fail, are not counted. A request whose answer does not reach you, because the connection closed or your software stopped waiting, continues on our side: it counts if it finishes, and its image is then in the AI images tab of your dashboard. If it stops before it finishes, it is not counted. A request that answers with an error from our side after its image was counted also counts; that image is in the AI images tab too. AI images made on the Free plan carry its small mark, except Roblox shirt and pants templates.', ''],
];
const AI_TERMS_SWAPS: ReadonlyArray<{ now: readonly string[]; before: readonly string[] }> = [
  {
    now: ['- There is no visual editor, no website screenshots, no video or GIF output, and no face generation. AI is used only by the AI image tools, and only to draw background pictures (section 4b).'],
    before: ['- There is no visual editor, no website screenshots, no video or GIF output, and no AI or face generation.'],
  },
  // The owner's decision 1 of 2026-12-10 ("No mark on clothing"): where the AI tools are built, section 6's Free line
  // leaves the clothing templates out of the mark rule (feature:ai text; these words approved by the owner on
  // 2026-12-12). A build without "ai" prints the line as before.
  {
    now: [`${TOPUP_WITHOUT_SUBSCRIPTION[0]!.now.replace('in one corner.', 'in one corner, except Roblox shirt and pants templates.')}`],
    before: [TOPUP_WITHOUT_SUBSCRIPTION[0]!.now],
  },
];
const AI_PRIVACY: ReadonlyArray<readonly string[]> = [
  ['| **AI images**: your choices (style, colours, motif, layout, size), the text set on an image (title, description, site name), the link of a QR code, the logos and reference images you upload, your brand presets, the items of a batch (from a feed, a CSV file or a list), and the previews, backgrounds and images made from them | You enter them on the AI tool pages, in the dashboard or through the API. A feed is read by our server from the address you give. |', '| **Free AI previews and reports**: a count of free previews per IP address (IPv6: per /64 network) and per page or QR link, and a count of abuse reports per IP address or network, for the current day (UTC) | Created when you make a free preview or send a report on an AI tool page. |', '| **Refused QR links and abuse reports**: a QR link the service refused and why, with your account ID if it came from a full-size QR code request, signed in or with an API key (removed when your account is deleted; a refused free preview keeps no account ID), and what a report says, with the email address if you give one | Created when a link is refused, or when you send a report from an AI tool page or by email. |'],
  ['- **To keep AI images safe:** checking each picture and each QR link before you get it, and looking into refused links and reports.'],
  ['To make an AI image, the service sends Cloudflare Workers AI the image prompt that our server writes from your choices (our own words and the colours you picked) and, if you use them, your reference images. It never sends the text you set on the image, the page you make it for or the link of a QR code. The picture that comes back, and each logo and reference image you upload, also go to a second model on Cloudflare Workers AI that checks them for text, faces, people, logos, documents and nudity. Cloudflare is already our host, so no further company receives them. In its Workers AI model catalogue, on the page of the FLUX.2 [klein] 4B model that draws the pictures, Cloudflare lists that model as zero data retention.', '', 'The uploads, previews, backgrounds and finished AI images are stored in Cloudflare R2, our object storage, for the times in section 5.', '', 'To check the link of a QR code, our server asks Cloudflare\'s security DNS resolver about its domain name; only the domain name is sent, not the rest of the link.', ''],
  ['- **AI previews,** and the full-size background behind each: [[ai.previewHours]] hours, then deleted.', '- **Full-size AI images** (covers, newsletter headers, QR codes and their SVG files): until you delete them or your account is deleted, because an image named in a page\'s meta tags must not disappear. An image whose charge could not be completed, because of an error on our side, is not shown in your dashboard or served until it is paid for, and nothing is charged for it until then. If it was made for a signed cover URL or a batch, a later view of that URL or a later try of that batch item may still charge it; if your account cannot pay for it then, it is deleted. An image that is still not paid for is deleted by our daily clean-up after it is [[ai.unpaidKeepDays]] days old.', '- **Logos and reference images:** [[ai.uploadHours]] hours, for the images you make with them, unless you save them in a brand preset; then until you delete the preset or your account. **Brand presets:** until you delete them or your account.', '- **Backgrounds drawn for your account** and not used in a full-size image: [[ai.backgroundHours]] hours.', '- **AI batches:** a batch and its items (the titles, descriptions and links, and the address of its feed) are kept until your account is deleted.', '- **Signed cover URLs:** for each one we count, a record that it was counted (your account id and a one-way hash, no text from the cover), kept for [[ai.signedCoverChargeDays]] days from that count so it is not counted again, and deleted with your account.', '- **Counts of free AI previews and of abuse reports** per IP address or network: until the end of the next day (UTC); the daily clean-up then deletes them.', '- **Refused QR links and abuse reports:** [[ai.abuseRetentionDays]] days.', '- **Abuse reports in our support mailbox:** deleted once the matter is handled, and at the latest [[ai.abuseRetentionDays]] days after the report.'],
  ['The AI image pages set no cookie either. Before each free preview they show the Turnstile check described below; while that check is not set up on the website, they make no free previews.', ''],
];
/** Draft 13 (approved 2026-11-30): the AI sentence inside the Resend row of section 4, put back to deploy 2's row. */
const AI_PRIVACY_SWAPS: ReadonlyArray<{ now: readonly string[]; before: readonly string[] }> = [
  {
    now: ['| **Resend** | Email delivery | Your email address and the content of the emails we send you, such as sign-in links and usage warnings. Messages sent with the contact form also pass through Resend on their way to our support mailbox. A report sent with the "Report this QR code" form on an AI tool page also passes through Resend to our support mailbox: the reported link or image address, what the report says, and your email address if you give one. |'],
    before: ['| **Resend** | Email delivery | Your email address and the content of the emails we send you, such as sign-in links and usage warnings. Messages sent with the contact form also pass through Resend on their way to our support mailbox. |'],
  },
];

/** The lines with each swap's `now` lines, which must be there once in a row, put back to its `before` lines. */
/**
 * Office files to PDF (round 3 of 2026-12-10; its wording approved by the owner that day), in production since the ship of
 * 2026-12-12: the feature:office paragraph of section 6 of the terms, and the two rows of the privacy policy.
 */
const OFFICE_TERMS: ReadonlyArray<readonly string[]> = [
  [
    '**Office files converted to PDF:** each Word, Excel or PowerPoint file converted to PDF on our tool pages counts as [[office.creditsImages]], whatever its number of pages, from your monthly allowance or a top-up, and only once its PDF is made. A file that cannot be converted, or whose PDF would have more than [[office.maxPages]] pages, counts nothing; after [[office.maxUnchargedPerDay]] such files in one day (UTC), your account can convert no more files until the day ends. The PDF is not stored: it is sent to you once, and a PDF whose download does not reach you, for example because the connection broke, still counts.',
    '',
  ],
];
const OFFICE_PRIVACY: ReadonlyArray<readonly string[]> = [
  [
    "| **Office files you convert to PDF**: the Word, Excel or PowerPoint file you upload, the PDF made from it, a record of each file converted and charged, and a count per day of your account's files that were not converted or whose PDF was refused | You upload them on the [Word to PDF](/tools/word-to-pdf), [Excel to PDF](/tools/excel-to-pdf) or [PowerPoint to PDF](/tools/powerpoint-to-pdf) page. |",
  ],
  [
    "- **Office files converted to PDF:** not stored. The file is processed on our servers only while it is converted, and the PDF goes straight back to your browser; neither is kept. We keep a record that one file was converted and charged (when, which account, whether the credit came from your plan's monthly images or a top-up and in which billing period, the file type and the PDF's size; not the file, its name or its content) for [[office.ledgerDays]] days, and a count of your account's files that were not converted or whose PDF was refused on the current day (UTC) until the end of that day. The daily clean-up then deletes both, normally within a day.",
  ],
];

function withSwapsUndone(lines: readonly string[], swaps: ReadonlyArray<{ now: readonly string[]; before: readonly string[] }>, label: string): string[] {
  let rest = [...lines];
  for (const { now, before } of swaps) {
    const starts = rest.map((_line, index) => index).filter((index) => now.every((line, offset) => rest[index + offset] === line));
    expect(starts, `${label}: once: ${now[0]!.slice(0, 40)}`).toHaveLength(1);
    rest = [...rest.slice(0, starts[0]!), ...before, ...rest.slice(starts[0]! + now.length)];
  }
  return rest;
}

/** The lines without each block, which must be there once, its lines in a row. */
function withoutBlocks(lines: readonly string[], blocks: ReadonlyArray<readonly string[]>, label: string): string[] {
  let rest = [...lines];
  for (const block of blocks) {
    const text = block.find((line) => line !== '')!;
    const at = rest.indexOf(text);
    expect(at, `${label}: ${text.slice(0, 40)}`).toBeGreaterThan(0);
    expect(rest.lastIndexOf(text), `${label}: once: ${text.slice(0, 40)}`).toBe(at);
    const start = at - block.indexOf(text);
    expect(rest.slice(start, start + block.length), `${label}: ${text.slice(0, 40)}`).toEqual([...block]);
    rest = [...rest.slice(0, start), ...rest.slice(start + block.length)];
  }
  return rest;
}

/** A copy of site/ (content read from the repository) whose site.config.json has this legalUpdated. */
function siteWithLegalUpdated(name: string, legalUpdated: string): string {
  const siteDir = join(temp, name);
  mkdirSync(siteDir, { recursive: true });
  for (const part of ['layouts', 'partials', 'pages']) cpSync(join(ROOT, 'site', part), join(siteDir, part), { recursive: true });
  symlinkSync(join(ROOT, 'site/public'), join(siteDir, 'public'));
  writeFileSync(join(siteDir, 'site.config.json'), JSON.stringify({ ...siteConfig, legalUpdated }, null, 2));
  return siteDir;
}

let production: RenderedSite;
let staging: RenderedSite;
beforeAll(() => {
  production = renderSite({ env: buildEnv('deploy:production'), now: NOW });
  staging = renderSite({ env: buildEnv('deploy:staging'), now: NOW });
});

describe('the Terms of Service', () => {
  it('were, in production before deploy 2 outside the whop feature\'s blocks, the text of 89270a7 plus the counterfeit rule, the two top-up lines of 2026-11-28, the four card sizes and the cards-from-links and chart blocks of deploy 1, and nothing else', () => {
    // Production sells through Whop: its build has "whop", and its Paddle build (a switch back) has the
    // rest of its text. Deploy 1's build of it is pinned here; what deploy 2 adds, in the next test.
    expect(siteFeatures(buildEnv('deploy:production')).whop).toBe(true);
    expect(siteFeatures(paddleProductionEnv()).whop).toBe(false);
    expect(siteFeatures(deploy1PaddleEnv()).whop).toBe(false);
    expect(productionSource('terms')).not.toBe(paddleProductionSource('terms'));
    // The Paddle production source differs from 89270a7 by its date (front matter, which a build does not
    // print), by the one line the owner published on 2026-11-27, right after the fraud rule, and by
    // the Free and Top-up lines of section 6, rewritten on 2026-11-28 for the top-up without a subscription.
    // `updated.ai` dates the AI text (section 4b and the AI lines), which deploy 1's and deploy 2's builds leave out
    // (production prints it with deploy 3, whose drafts 16 to 19 moved the date to 2026-12-01), and `updated.whop` the
    // Whop wording of sections 6, 7, 8 and 10, which production prints since go-live. `updated.pdf`, `updated.batch`,
    // `updated.toolkit` and `updated.email` date deploy 2's text (next test).
    // Option B (2026-12-01) changed the Top-up line once more, in every build (OPTION_B_TOPUP): undone first, below.
    const source = deploy1PaddleSource('terms');
    // The release of sections 14 to 17 dates its feature text 2026-12-04 (provisional ship day).
    // `updated.office` dates the office-to-PDF text (its wording approved by the owner on 2026-12-10), and `updated` the
    // text of every build: both the ship day of 2026-12-12 (the owner's decision 4 of that day).
    expect(featureDates(source)).toEqual(['updated.pdf: 2026-12-04', 'updated.batch: 2026-12-04', 'updated.toolkit: 2026-11-30', 'updated.email: 2026-11-30', 'updated.ai: 2026-12-04', 'updated.office: 2026-12-12', 'updated.whop: 2026-11-29']);
    expect(source).toMatch(/^---\n[\s\S]*?^updated: 2026-12-12$[\s\S]*?^---$/m);
    // Deploy 1 (2026-11-30) publishes the two cards-from-links blocks and the two chart blocks; deploy 1's build has no
    // other feature text here.
    expect([siteFeatures(deploy1PaddleEnv()).linkcards, siteFeatures(deploy1PaddleEnv()).charts]).toEqual([true, true]);
    for (const feature of DEPLOY_2_SITE_FEATURES) expect(siteFeatures(deploy1PaddleEnv())[feature], feature).toBe(false);
    const lines = withSwapsUndone(
      withoutBlocks(source.replace(/^updated: \d{4}-\d{2}-\d{2}\n/m, '').replace(/^updated\.[a-z-]+: .*\n/gm, '').split('\n'), [...LINKCARDS_TERMS, ...CHARTS_TERMS], 'terms'),
      // Round 2's rule for paid features under 18 (AGE_RULE, every build) is undone the same way.
      [
        { now: [OPTION_B_TOPUP.noPdf], before: [OPTION_B_TOPUP.before] },
        { now: [AGE_RULE.now], before: [AGE_RULE.before] },
      ],
      'terms',
    );
    for (const line of [...TOPUP_WITHOUT_SUBSCRIPTION, FOUR_SIZES]) {
      const index = lines.indexOf(line.now);
      expect(index, `in the production terms: ${line.now.slice(0, 24)}`).toBeGreaterThan(0);
      expect(lines).not.toContain(line.before);
      lines[index] = line.before;
    }
    const at = lines.indexOf(COUNTERFEIT_RULE);
    expect(at, 'the counterfeit rule is in the production terms').toBeGreaterThan(0);
    expect(lines[at - 1]).toMatch(/^- commit fraud, phishing or impersonation/);
    const terms = [...lines.slice(0, at), ...lines.slice(at + 1)].join('\n');
    const previous = previousSource('terms');
    if (previous !== null) {
      expect(blobId(previous), 'the pinned blob id is the one of 89270a7').toBe(BLOBS_89270A7.terms);
      expect(terms).toBe(previous);
    }
    expect(blobId(terms)).toBe(BLOBS_89270A7.terms);
  });

  it('were, in production since deploy 2 (before deploy 3) outside the whop feature\'s blocks, that text plus exactly the PDF, bulk, toolkit and email text, with the approved draft 10', () => {
    // Deploy 2 (2026-11-30) adds the four features to production, with SITE_PDF=on: their blocks of the terms, and the
    // feature:pdf text in place of the feature:no-pdf text. Nothing else changes. Pinned on deploy 2's build; what deploy 3
    // adds, in the next test.
    for (const feature of DEPLOY_2_SITE_FEATURES) expect(siteFeatures(deploy2PaddleEnv())[feature], feature).toBe(true);
    expect(siteFeatures(deploy2PaddleEnv()).ai).toBe(false);
    const lines = deploy2PaddleSource('terms').split('\n');
    // Option B's sentence on PDFs (2026-12-01) is feature:pdf text too, and the Bulk preview clause in it (approved wording 1
    // of 2026-12-01, evening) feature:batch text; so is the browser-time sentence (2026-12-01, feature:pdf): undone first.
    const before = withoutBlocks(withSwapsUndone(lines, [...PDF_TERMS_SWAPS, ...BULK_PREVIEW_TERMS_SWAPS, ...OPTION_B_TERMS_SWAPS, ...TIMECAP_TERMS_SWAPS], 'terms'), [...PDF_TERMS, ...BATCH_TERMS, ...TOOLKIT_TERMS, ...EMAIL_TERMS], 'terms');
    expect(before.join('\n')).toBe(deploy1PaddleSource('terms'));
    // Draft 10: the free PDF tools' daily cap, next to the hourly one.
    const source = deploy2PaddleSource('terms');
    expect(source).toContain('make at most [[pdf.toolPdfsPerHour]] PDFs per hour and [[pdf.toolPdfsPerDay]] per day from one network');
    expect(source).not.toContain('PDFs per hour from one network');
    expect(text(mainOf(html(production, 'terms.html')))).toContain(`make at most ${PDF.toolPdfsPerHour} PDFs per hour and ${PDF.toolPdfsPerDay} per day from one network`);
    // The Whop build adds only the whop feature's text to it, as before.
    expect(productionSource('terms')).not.toBe(paddleProductionSource('terms'));
  });

  it('carry option B (approved 2026-12-01, change 1): the Top-up line in every build, and its sentence on PDFs, word for word, in every build with PDFs', () => {
    const source = read('site/content/terms.md');
    expect(source.split(OPTION_B_TOPUP_SOURCE)).toHaveLength(2);
    expect(source).not.toContain('A top-up adds images only');
    const approved = 'A top-up adds images; it does not change your plan, and Free-plan images keep their mark. While you hold top-up images, PDFs you make on the Free plan are not paused by the daily limit on free PDF rendering';
    // Every deployed build (deploy:staging and deploy:production) publishes PDFs, and prints the approved text, with the
    // Bulk preview clause of 2026-12-01 (evening; next test) before its full stop.
    for (const site of [production, staging]) {
      expect(site.features.pdf).toBe(true);
      expect(text(mainOf(html(site, 'terms.html'))).split(`${approved}${BULK_PREVIEW_CLAUSE}.`)).toHaveLength(2);
    }
    // A build with PDFs and without bulk documents prints option B's sentence as approved, with its full stop.
    for (const env of [{ SITE_PDF: 'on' }, { SITE_FEATURES: 'pdf,toolkit,email' }]) {
      const site = renderSite({ env, now: NOW });
      expect([site.features.pdf, site.features.batch], JSON.stringify(env)).toEqual([true, false]);
      expect(text(mainOf(html(site, 'terms.html'))).split(`${approved}.`), JSON.stringify(env)).toHaveLength(2);
    }
    // A build without PDFs says nothing about PDFs here, and no longer that a top-up adds images "only".
    for (const env of [{}, deploy1PaddleEnv(), { ...DEPLOY_1_BUILD_ENV }]) {
      const site = renderSite({ env, now: NOW });
      expect(site.features.pdf, JSON.stringify(env)).toBe(false);
      const terms = text(mainOf(html(site, 'terms.html')));
      expect(terms, JSON.stringify(env)).toContain('A top-up adds images; it does not change your plan, and Free-plan images keep their mark. ');
      expect(terms, JSON.stringify(env)).not.toContain('While you hold top-up images');
      expect(terms, JSON.stringify(env)).not.toContain('A top-up adds images only');
    }
  });

  it('name the Bulk preview as still paused in builds with bulk documents (approved wording 1 of 2026-12-01, evening), word for word, and not in a build with PDFs only', () => {
    // Ahmad's decision: "Approved 1–3 exactly as written: the Bulk preview clause in the Terms Top-up line, ...".
    const approved = 'While you hold top-up images, PDFs you make on the Free plan are not paused by the daily limit on free PDF rendering, except the "Preview row 1" check in the Bulk documents tab of your dashboard, which the free PDF tool makes.';
    expect(`${OPTION_B_PDF_STEM}${BULK_PREVIEW_CLAUSE}.`).toBe(` ${approved}`);
    expect(read('site/content/terms.md').split(OPTION_B_TOPUP_SOURCE)).toHaveLength(2);
    // The deploy:production and deploy:staging feature sets have bulk documents and print the clause once.
    for (const [name, site] of [['production', production], ['staging', staging]] as const) {
      expect(site.features.batch, name).toBe(true);
      expect(text(mainOf(html(site, 'terms.html'))).split(approved), name).toHaveLength(2);
    }
    // A build with PDFs and without bulk documents has no Bulk tab, and no clause.
    for (const env of [{ SITE_PDF: 'on' }, { SITE_FEATURES: 'pdf,toolkit,email' }]) {
      const terms = text(mainOf(html(renderSite({ env, now: NOW }), 'terms.html')));
      expect(terms, JSON.stringify(env)).toContain('not paused by the daily limit on free PDF rendering.');
      expect(terms, JSON.stringify(env)).not.toContain('Preview row 1');
      expect(terms, JSON.stringify(env)).not.toContain(BULK_PREVIEW_CLAUSE);
    }
    // True of the code: the dashboard's Bulk tab and its button, and the preview is a request to the free PDF tool, which
    // the free brake pauses for everyone (src/pdf/guard.ts assertFreeBrowserCapacity, called by src/routes/tools-pdf.ts).
    const bulk = read('site/public/assets/js/dashboard/bulk.js');
    expect(bulk).toContain("h('h2', {}, 'Bulk documents')");
    expect(bulk).toContain("button('Preview row 1',");
    expect(bulk).toContain("const PREVIEW_PATH = '/api/tools/pdf';");
    expect(read('src/routes/tools-pdf.ts')).toContain('assertFreeBrowserCapacity(');
  });

  it('are, in production since deploy 3 outside the whop feature\'s blocks, that text plus exactly the AI text (section 4b and its lines), with the approved draft 9', () => {
    // Deploy 3 (prepared 2026-11-30) adds the feature "ai" to production: its blocks of the terms, and its line in place
    // of the feature:no-ai line. Nothing else changes.
    // Production's text from deploy 3 to the ship of 2026-12-12, which adds the office paragraph (the next test).
    for (const feature of DEPLOY_3_SITE_FEATURES) expect(siteFeatures(paddleBeforeOfficeEnv())[feature], feature).toBe(true);
    const lines = paddleBeforeOfficeSource('terms').split('\n');
    const before = withoutBlocks(withSwapsUndone(lines, AI_TERMS_SWAPS, 'terms'), AI_TERMS, 'terms');
    expect(before.join('\n')).toBe(deploy2PaddleSource('terms'));
    // Draft 9, word for word, once, as its own paragraph right after the QR caveat and before the paragraph on refusals.
    const source = paddleProductionSource('terms');
    expect(source.split(DRAFT_9)).toHaveLength(2);
    expect(source).toContain(`A QR code that passed our check is not guaranteed to scan on every device, camera, printer or screen: test it before you print it.\n\n${DRAFT_9}\n\nWe may refuse to make an image,`);
    expect(read('site/content/terms.md').split(DRAFT_9)).toHaveLength(2);
    const visible = text(mainOf(html(production, 'terms.html')));
    expect(visible.split(DRAFT_9)).toHaveLength(2);
    expect(visible).toContain('4b. AI images');
    // Deploy 2's build printed none of it, and had the no-AI line.
    const deploy2 = text(mainOf(html(renderSite({ env: { ...DEPLOY_2_BUILD_ENV }, now: NOW }), 'terms.html')));
    expect(deploy2).not.toContain(DRAFT_9);
    expect(deploy2).not.toContain('4b. AI images');
    expect(deploy2).toContain('no video or GIF output, and no AI or face generation.');
    // The Whop build adds only the whop feature's text to it, as before.
    expect(productionSource('terms')).not.toBe(paddleProductionSource('terms'));
  });

  it('are, in production since the ship of 2026-12-12 outside the whop feature\'s blocks, that text plus exactly the office paragraph of section 6', () => {
    // "Approved for production, Office ON" (the owner, 2026-12-12): the feature:office block of the terms, approved by the
    // owner on 2026-12-10 with the rest of the feature's wording, is now part of production's text. Nothing else changes.
    for (const feature of OFFICE_SITE_FEATURES) expect(siteFeatures(paddleProductionEnv())[feature], feature).toBe(true);
    for (const feature of OFFICE_SITE_FEATURES) expect(siteFeatures(paddleBeforeOfficeEnv())[feature], feature).toBe(false);
    const lines = paddleProductionSource('terms').split('\n');
    expect(withoutBlocks(lines, OFFICE_TERMS, 'terms').join('\n')).toBe(paddleBeforeOfficeSource('terms'));
    expect(text(mainOf(html(production, 'terms.html')))).toContain('Office files converted to PDF: each Word, Excel or PowerPoint file converted to PDF on our tool pages counts as 1 image');
  });

  it('carry the counterfeit rule in every build, and the suspension on report and "other files" with PDFs only (in production since deploy 2)', () => {
    const counterfeit = 'create counterfeit or misleading documents in any form the service produces';
    const urgent = 'Counterfeit and misleading documents are always urgent. When we receive a report that the service was used to make one, we suspend the API keys and the account involved straight away, look into the report, and tell you afterwards.';
    // A build without PDFs (the default build, and production before deploy 2): the rule, without the PDF text.
    for (const env of [{}, deploy1PaddleEnv(), { ...DEPLOY_1_BUILD_ENV }]) {
      const terms = text(mainOf(html(renderSite({ env, now: NOW }), 'terms.html')));
      expect(terms, JSON.stringify(env)).toContain(counterfeit);
      expect(terms, JSON.stringify(env)).not.toContain('always urgent');
      expect(terms, JSON.stringify(env)).toContain('the data you send to be rendered, and the images the service produces for you.');
    }
    // Staging, and production since deploy 2, which builds with "pdf" and "batch".
    for (const site of [staging, production]) {
      const terms = text(mainOf(html(site, 'terms.html')));
      expect(terms).toContain(COUNTERFEIT_RULE.slice(2));
      expect(terms).toContain(urgent);
      expect(terms).toContain('the data you send to be rendered, and the images and other files the service produces for you.');
      // Section 4a (bulk documents) refers to the counterfeit rule of section 4, which the PDF build has.
      expect(terms).toContain('handled like a counterfeit document (section 4)');
    }
  });

  it('give section 4a and the toolkit the PDF text they build on, in every build that has them', () => {
    // A build with bulk documents or the toolkit and without PDFs would hand a reported record to a
    // counterfeit rule section 4 does not have; scripts/build-site.ts refuses it (GO-LIVE.md 11c, "Needs first").
    for (const features of ['batch', 'toolkit', 'batch,previews,localpdf,apidocs']) {
      expect(() => renderSite({ env: { SITE_FEATURES: features, SITE_PDF: 'off' }, now: NOW }), features).toThrow(/SITE_FEATURES: "(batch|toolkit)" needs "pdf" too/);
    }
    const bulk = text(mainOf(html(renderSite({ env: { SITE_FEATURES: 'batch', SITE_PDF: 'on' }, now: NOW }), 'terms.html')));
    expect(bulk).toContain('handled like a counterfeit document (section 4)');
    expect(bulk).toContain('create counterfeit or misleading documents in any form the service produces');
    expect(bulk).toContain('Counterfeit and misleading documents are always urgent.');
    const toolkit = text(mainOf(html(renderSite({ env: { SITE_FEATURES: 'pdf,toolkit' }, now: NOW }), 'terms.html')));
    expect(toolkit).toContain('The result is stored like your other documents.');
    expect(toolkit).toContain('and the images and other files the service produces for you.');
    expect(toolkit).toContain('create counterfeit or misleading documents in any form the service produces');
  });
});

describe('Cloudflare Web Analytics (owner decision of 2026-11-27)', () => {
  const csp = read('site/public/_headers').split('\n').find((line) => line.trim().startsWith('Content-Security-Policy:')) ?? '';
  const directive = (name: string): string[] => (csp.split(';').map((part) => part.trim().replace(/^Content-Security-Policy:\s*/, '')).find((part) => part.startsWith(`${name} `)) ?? '').split(/\s+/).slice(1);

  it("the site's CSP lets its beacon run and report, and allows no other new source", () => {
    // Cloudflare injects <script type="module" src="https://static.cloudflareinsights.com/beacon.min.js/...">
    // into every HTML page for browsers; on this proxied zone it reports to /cdn-cgi/rum ('self').
    // The whole policy is pinned: the two Web Analytics hosts are the only change of 2026-11-27.
    const policy = Object.fromEntries(
      csp.replace(/^\s*Content-Security-Policy:\s*/, '').split(';').map((part) => part.trim().split(/\s+/)).filter((part) => part[0]).map(([name, ...sources]) => [name, sources]),
    );
    expect(policy).toEqual({
      'default-src': ["'self'"],
      'script-src': ["'self'", 'https://cdn.paddle.com', 'https://challenges.cloudflare.com', 'https://static.cloudflareinsights.com'],
      'style-src': ["'self'", "'unsafe-inline'", 'https://*.paddle.com'],
      'img-src': ["'self'", 'data:', 'blob:', 'https://*.paddle.com'],
      'font-src': ["'self'"],
      'connect-src': ["'self'", 'https://*.paddle.com', 'https://cloudflareinsights.com'],
      'frame-src': ['https://*.paddle.com', 'https://challenges.cloudflare.com'],
      'form-action': ["'self'", 'mailto:'],
      'base-uri': ["'self'"],
      'object-src': ["'none'"],
      'frame-ancestors': ["'none'"],
    });
    expect(directive('script-src')).not.toContain("'unsafe-inline'");
  });

  it('the privacy policy names it in both builds and no longer says that no analytics are used', () => {
    for (const site of [production, staging]) {
      const privacy = text(mainOf(html(site, 'privacy.html')));
      expect(privacy).toContain('our only website analytics are cookieless Cloudflare Web Analytics');
      expect(privacy).not.toContain('we do not use analytics');
      expect(privacy).toContain('counted by Cloudflare Web Analytics so we can see how the website is used and how fast it is. It is cookieless: it sets no cookie and stores nothing on your device, and Cloudflare says it does not fingerprint visitors. Cloudflare works out the country from the connection');
      expect(privacy).toContain('We see only totals, not individual visitors.');
      // IP addresses: security, and the country of the statistics.
      expect(privacy).toContain('This is what IP addresses are used for, apart from the country in the website statistics (section 2).');
      expect(privacy).toContain('Web Analytics, the cookieless statistics of this website');
      // Still true: the beacon sets no cookie (checked in Chromium on 2026-11-27: no Set-Cookie, no storage).
      expect(privacy).toContain('We use no analytics cookies, no advertising cookies and no tracking pixels.');
    }
  });

  it("verification pages keep a policy without script, as the privacy policy says they load none", () => {
    // Their own policy (VERIFY_PAGE_CSP) has no script-src, so default-src 'none' blocks the injected beacon
    // there; tests/verify-page.test.ts checks the policy the Worker actually sends.
    const policy = /export const VERIFY_PAGE_CSP =\s*"([^"]+)"/.exec(read('src/batch/verify-page.ts'))?.[1] ?? '';
    expect(policy).toMatch(/^default-src 'none';/);
    expect(policy).not.toMatch(/script-src|cloudflareinsights/);
    expect(text(mainOf(html(staging, 'privacy.html')))).toContain('Verification pages set no cookie and load no script.');
  });
});

describe('"Last updated"', () => {
  it('is 12 December 2026 on the terms and the privacy policy in every build (the ship day of 2026-12-12) and 29 November 2026 on the refund policy in production and on staging; a build without "whop" keeps 25 November on the refund policy', () => {
    // The Whop wording (feature "whop", in production since go-live, GO-LIVE-WHOP.md step 4) is dated with `updated.whop`:
    // 29 November 2026 on the terms and the refund policy, 30 November 2026 on the privacy policy, whose Whop text gained
    // the sentence about the Whop alert then. legalUpdated is unchanged (2026-11-25), so a build without "whop" (the
    // default build, production's Paddle build of a switch back) shows each page's own date, as production did before.
    // Deploy 1's approved text (2026-11-30) dates the terms in every build (`updated`: four fixed sizes) and the
    // privacy policy where it prints cards from links or charts (`updated.linkcards`, `updated.charts`). Deploy 3's AI
    // text is dated `updated.ai` 2026-12-01 (drafts 16 to 19, approved that day; provisional, GO-LIVE.md section 12), so
    // a build that prints it (production and staging since deploy 3) dates the terms and the privacy policy 1 December.
    // The privacy policy's playground line (approved on 2026-12-01, outside every feature block) dates it 1 December 2026
    // in every build (`updated`; provisional like `updated.ai`: GO-LIVE.md section 12 sets the deploy day on both).
    // Option B (2026-12-01, change 1 of the terms) is text every build prints (`updated`) and feature:pdf text
    // (`updated.pdf`), both 2026-12-01 (provisional: the day option B goes out, GO-LIVE.md section 13), so every build
    // dates the terms 1 December 2026.
    // The release of sections 14 to 17 (integration of 2026-12-04) dates its PDF, bulk and AI text 2026-12-04
    // (`updated.pdf`, `updated.batch`, `updated.ai`; provisional: the production ship day, UTC), so every build that
    // prints PDFs or AI images showed 4 December 2026 on the terms and the privacy policy; the others 1 December.
    // The ship of 2026-12-12 sets `updated` (text of every build) and `updated.office` of both pages to that day (the
    // owner: "Set the Terms and Privacy "Last updated" dates to today's ship date."), later than every other date: every
    // build now shows 12 December 2026 on both.
    const whopDates: Record<string, string> = { 'terms.html': '12 December 2026', 'privacy.html': '12 December 2026', 'refund.html': '29 November 2026' };
    const aiDates: Record<string, string> = { ...whopDates };
    // Staging also prints the office-to-PDF text (feature "office"), dated `updated.office` 2026-12-12 as well.
    const officeDates: Record<string, string> = { ...aiDates };
    for (const [site, dates] of [[production, aiDates], [staging, officeDates]] as Array<[RenderedSite, Record<string, string>]>) {
      expect(site.features.whop).toBe(true);
      expect(site.features.ai).toBe(true);
      for (const page of ['terms.html', 'privacy.html', 'refund.html']) expect(lastUpdated(html(site, page)), page).toEqual([dates[page]]);
    }
    // Production prints the office-to-PDF text too since the ship of 2026-12-12.
    expect([production.features.office, staging.features.office]).toEqual([true, true]);
    // The chart and cards-from-links text of the privacy policy (features "charts" and "linkcards", in production
    // since deploy 1) is dated 30 November 2026 (`updated.charts`, `updated.linkcards`), and the AI text (`updated.ai`)
    // 1 December 2026 since drafts 16 to 19 (deploy 3), so a build with it shows 1 December on both pages. Since
    // 2026-12-01 the privacy policy's own date (`updated`, the playground line) is 1 December 2026, later than both,
    // so every build shows it there; before, a build without either feature (the default build) showed 27 November.
    // Since the ship of 2026-12-12 both pages' own `updated` (2026-12-12) is later than all of that, in every build.
    const privacyWithoutWhop: Array<[RenderedSite, string, string]> = [
      [renderSite({ env: paddleProductionEnv(), now: NOW }), '12 December 2026', '12 December 2026'],
      [renderSite({ env: deploy2PaddleEnv(), now: NOW }), '12 December 2026', '12 December 2026'],
      [renderSite({ env: { SITE_FEATURES: 'ai' }, now: NOW }), '12 December 2026', '12 December 2026'],
      [renderSite({ env: deploy1PaddleEnv(), now: NOW }), '12 December 2026', '12 December 2026'],
      [renderSite({ env: { SITE_FEATURES: 'pdf,batch,toolkit,email' }, now: NOW }), '12 December 2026', '12 December 2026'],
      [renderSite({ env: {}, now: NOW }), '12 December 2026', '12 December 2026'],
    ];
    for (const [site, termsDate, privacyDate] of privacyWithoutWhop) {
      expect(site.features.whop).toBe(false);
      expect(lastUpdated(html(site, 'terms.html'))).toEqual([termsDate]);
      expect(lastUpdated(html(site, 'privacy.html'))).toEqual([privacyDate]);
      expect(lastUpdated(html(site, 'refund.html'))).toEqual(['25 November 2026']);
    }
    expect(staging.features.charts && production.features.charts).toBe(true);
    // Production publishes the AI text since deploy 3; deploy 2's build (its way back) shows the same dates without it.
    expect(staging.features.ai && production.features.ai).toBe(true);
    const deploy2 = renderSite({ env: { ...DEPLOY_2_BUILD_ENV }, now: NOW });
    expect(deploy2.features.ai).toBe(false);
    for (const page of ['terms.html', 'privacy.html', 'refund.html']) expect(lastUpdated(html(deploy2, page)), `deploy 2: ${page}`).toEqual([whopDates[page]]);
    // The site-wide date is unchanged; the terms and the privacy policy have a date of their own, and the
    // Whop wording dates all three where it is printed. The top-up decision of 2026-11-28 changed the terms
    // only: the privacy policy and the refund policy say nothing that it made untrue.
    expect(siteConfig.legalUpdated).toBe('2026-11-25');
    expect(read('site/content/terms.md')).toMatch(/^---\n[\s\S]*?^updated: 2026-12-12$[\s\S]*?^---$/m);
    expect(read('site/content/privacy.md')).toMatch(/^---\n[\s\S]*?^updated: 2026-12-12$[\s\S]*?^---$/m);
    expect(read('site/content/refund.md').split(/^---$/m)[1]).not.toMatch(/^updated:/m);
    // The feature dates: the chart maker's line of the privacy policy (feature "charts", in production since
    // deploy 1), the AI text of the terms and the privacy policy (feature "ai", in production with deploy 3), and the
    // Whop wording of all three (feature "whop"), in production since go-live. Cards from links (privacy only) since deploy 1.
    // Deploy 2 (2026-11-30) dates the text of its four features on both pages (`updated.pdf`, `updated.batch`,
    // `updated.toolkit`, `updated.email`), the day it goes live in production for the first time. Deploy 3 dates the AI
    // text (`updated.ai`) 2026-12-01, the day drafts 16 to 19 were approved: a provisional date. If deploy 3 goes out on a
    // later day (UTC), GO-LIVE.md section 12 sets `updated.ai` to that day on both pages, and the privacy policy's own
    // `updated` (the playground line, approved on 2026-12-01) with it, and these pins move with them. The approved wording
    // of 2026-12-01 (evening) dates the Bulk preview clause of the terms (`updated.batch`) and the row on records of PDF
    // renders of the privacy policy (`updated.pdf`) 2026-12-01, provisional too: GO-LIVE.md section 16 moves both to the
    // day it ships, and these pins with them. The integration of 2026-12-04 set every key of the release of sections 14
    // to 17 (terms `updated.pdf`, `updated.batch`, `updated.ai`; privacy `updated.pdf`, `updated.ai`) to 2026-12-04, the
    // provisional ship day; the lead moves them, and these pins, if production ships on a later UTC day.
    const featureDatesOf: Record<string, string[]> = {
      terms: ['updated.pdf: 2026-12-04', 'updated.batch: 2026-12-04', 'updated.toolkit: 2026-11-30', 'updated.email: 2026-11-30', 'updated.ai: 2026-12-04', 'updated.office: 2026-12-12', 'updated.whop: 2026-11-29'],
      privacy: [
        'updated.charts: 2026-11-30',
        'updated.linkcards: 2026-11-30',
        'updated.pdf: 2026-12-04',
        'updated.batch: 2026-11-30',
        'updated.toolkit: 2026-11-30',
        'updated.email: 2026-11-30',
        'updated.ai: 2026-12-04',
        // Office files to PDF (its wording approved by the owner on 2026-12-10), dated the ship day of 2026-12-12.
        'updated.office: 2026-12-12',
        'updated.whop: 2026-11-30',
      ],
      refund: ['updated.whop: 2026-11-29'],
    };
    // Each page has blocks of every feature it dates.
    for (const page of ['terms', 'privacy'] as const) {
      for (const feature of [...DEPLOY_2_SITE_FEATURES, ...DEPLOY_3_SITE_FEATURES]) expect(read(`site/content/${page}.md`), `${page}: ${feature}`).toContain(`<!-- feature:${feature} -->`);
    }
    for (const page of ['terms', 'privacy', 'refund']) expect(featureDates(read(`site/content/${page}.md`)), page).toEqual(featureDatesOf[page]);
  });

  it('of the terms is 12 December 2026 in every build: its own `updated` (the ship day of 2026-12-12) is later than every feature\'s date', () => {
    const terms = (env: Record<string, string>): string[] => lastUpdated(html(renderSite({ env, now: NOW }), 'terms.html'));
    // Without PDFs or AI images (option B's Top-up line and the four card sizes were dated 2026-12-01 and 2026-11-30),
    // with them (`updated.pdf`, `updated.batch` and `updated.ai`, 2026-12-04), and with office files to PDF
    // (`updated.office`, 2026-12-12 too).
    for (const env of [{}, { SITE_FEATURES: 'linkcards', SITE_PDF: 'off' }, { SITE_PDF: 'on' }, { SITE_FEATURES: 'pdf,batch,toolkit,email' }, deploy2PaddleEnv(), { SITE_FEATURES: 'office' }] as Record<string, string>[]) {
      expect(terms(env), JSON.stringify(env)).toEqual(['12 December 2026']);
    }
    expect(siteFeatures(paddleProductionEnv()).ai).toBe(true);
    expect(terms(paddleProductionEnv())).toEqual(['12 December 2026']);
  });

  it('follows legalUpdated when a launch raises it past the pages\' own dates, in production and on staging', () => {
    // GO-LIVE.md sections 10 and 11c: set legalUpdated to the launch day. That alone must build.
    // A day after every page's own date (the latest is 2026-12-12, the ship day: `updated` and `updated.office` of the
    // terms and the privacy policy).
    const siteDir = siteWithLegalUpdated('raised', '2026-12-13');
    for (const script of ['deploy:production', 'deploy:staging']) {
      const site = renderSite({ siteDir, contentDir: join(ROOT, 'site/content'), env: buildEnv(script), now: NOW });
      for (const page of ['terms.html', 'privacy.html', 'refund.html']) expect(lastUpdated(html(site, page)), `${script} ${page}`).toEqual(['13 December 2026']);
    }
  });

  it('of the privacy policy is its own because its production text changed since 89270a7', () => {
    // Without its `updated` line, the production source outside the whop feature's blocks (its Paddle
    // build) differs from 89270a7 in text that is no feature's: Turnstile, the clean-up, Cloudflare
    // Web Analytics and, since 2026-12-01, the playground's place (the share card builder). The same line also dates the privacy text of the feature blocks written on 26 and
    // 27 November (staging), so it must stay even if those sentences were reverted, until a raised
    // legalUpdated covers that text. `updated.<feature>` lines date text of a feature (chart maker:
    // updated.charts; the Whop wording, which production prints since go-live: updated.whop).
    // Checked on production's text before deploy 2 (deploy 1's build); what deploy 2 adds is pinned in the next test.
    const source = deploy1PaddleSource('privacy').replace(/^updated: .*\n/m, '').replace(/^updated\.[a-z-]+: .*\n/gm, '');
    expect(blobId(source)).not.toBe(BLOBS_89270A7.privacy);
    // Deploy 1 (2026-11-30) publishes the three cards-from-links blocks and the chart maker's line; deploy 1's build has
    // no other feature text here.
    expect([siteFeatures(deploy1PaddleEnv()).linkcards, siteFeatures(deploy1PaddleEnv()).charts]).toEqual([true, true]);
    // Section 10 as the review of round 2 rewrites it (CHILDREN_PRIVACY, every build) is undone first.
    const privacy = withoutBlocks(withSwapsUndone(source.split('\n'), [{ now: [CHILDREN_PRIVACY.now], before: [CHILDREN_PRIVACY.before] }], 'privacy'), [...LINKCARDS_PRIVACY, ...CHARTS_PRIVACY], 'privacy').join('\n');
    expect(blobId(privacy)).not.toBe(BLOBS_89270A7.privacy);
    const visible = text(mainOf(html(production, 'privacy.html')));
    expect(visible).toContain('Turnstile, the check that tells people from bots, if a free tool on the website shows it');
    expect(visible).toContain('Expired entries are deleted by the daily clean-up, normally within a day.');
    // That wording is true in production: the one-app preview checkers can show Turnstile.
    expect(read('site/public/assets/js/og-platform.js')).toContain("problem.code === 'verification_required' && problem.siteKey");
    const previous = previousSource('privacy');
    if (previous !== null) {
      expect(blobId(previous)).toBe(BLOBS_89270A7.privacy);
      const removed = previous.split('\n').filter((line) => !privacy.split('\n').includes(line));
      expect(removed).toHaveLength(5);
      expect(removed.join('\n')).toContain('we do not use analytics or advertising trackers');
      expect(removed.join('\n')).toContain('This is what IP addresses are used for.');
      expect(removed.join('\n')).toContain('if the Open Graph checker shows it');
      expect(removed.join('\n')).toContain('by a regular clean-up shortly afterwards');
      expect(removed).toContain('- **Previews from the playground on the home page:** about one day.');
      const added = privacy.split('\n').filter((line) => !previous.split('\n').includes(line));
      expect(added).toHaveLength(6);
      expect(added.filter((line) => /Web Analytics|website statistics/.test(line))).toHaveLength(4);
      // The owner's wording of 2026-12-01 (approved that day): the playground moved to /tools/share-card-builder.
      expect(added).toContain('- **Previews from the playground of the share card builder:** about one day.');
    }
    // The refund policy has not changed in production outside the whop feature's blocks: its only other new
    // line, `updated.whop`, dates the Whop wording.
    expect(blobId(paddleProductionSource('refund').replace(/^updated\.[a-z-]+: .*\n/gm, ''))).toBe(BLOBS_89270A7.refund);
    expect(productionSource('refund')).not.toBe(paddleProductionSource('refund'));
    // Deploy 2 adds nothing to the refund policy.
    expect(paddleProductionSource('refund')).toBe(deploy1PaddleSource('refund'));
  });

  it('of the privacy policy covered, since deploy 2 (before deploy 3), exactly the PDF, bulk, toolkit and email text added to production, with the approved drafts 1, 7 and 10', () => {
    // Pinned on deploy 2's build; what deploy 3 adds, in the next test.
    for (const feature of DEPLOY_2_SITE_FEATURES) expect(siteFeatures(deploy2PaddleEnv())[feature], feature).toBe(true);
    const lines = deploy2PaddleSource('privacy').split('\n');
    // The row on records of PDF renders as deploy 2 printed it (approved wording 2 of 2026-12-01, evening, undone first).
    const before = withoutBlocks(withSwapsUndone(lines, [...RECORDS_PRIVACY_SWAPS, ...PDF_PRIVACY_SWAPS], 'privacy'), [...PDF_PRIVACY, ...BATCH_PRIVACY, ...TOOLKIT_PRIVACY, ...EMAIL_PRIVACY], 'privacy');
    expect(before.join('\n')).toBe(deploy1PaddleSource('privacy'));
    const source = deploy2PaddleSource('privacy');
    // Draft 1: the images of a PDF document, right after the remote images of a card and before the toolkit's downloads.
    const card = 'When a card references an image hosted somewhere else, the service requests that image from that host, in the way any web client would.';
    const draft1 = 'The images of a PDF document, such as the logo address you enter in the invoice or certificate generator, are downloaded in the same way before it is printed.';
    const toolkit = 'When you give the PDF toolkit the address of a file, our server downloads that file from its host in the same way, identifying itself as `LinkToCard-FileFetcher/1.0`.';
    expect(source).toContain(`${card}\n\n${draft1}\n\n${toolkit}\n`);
    expect(read('site/content/privacy.md')).toContain(`${card}\n<!-- feature:pdf -->\n\n${draft1}\n<!-- /feature:pdf -->\n<!-- feature:toolkit -->\n`);
    // Draft 7: the values sent with toolkit files, in section 2 and in section 5.
    expect(source).toContain('the PDFs and images you send, upload or link to, the values you send with them (such as form entries, stamp text and passwords), and the files the toolkit makes from them');
    expect(source).toContain('- **Files sent to the PDF toolkit,** the values sent with them, and files it downloads for you: not stored;');
    // Draft 10: the free PDF tools' count for the day too; the Open Graph checker's count stays per hour.
    expect(source).toContain('a count of PDFs per IP address (IPv6: per /64 network) for the current hour and day (UTC) |');
    expect(source).toContain('a count of checks per IP address (IPv6: per /64 network) for the current hour |');
    expect(source).toContain('The count of PDFs per IP address or network is kept until the end of that hour, and the daily count until the end of that day (UTC); the daily clean-up then deletes it, normally within a day.');
    const visible = text(mainOf(html(production, 'privacy.html')));
    for (const words of [draft1, 'for the current hour and day (UTC)', 'and the daily count until the end of that day (UTC)', 'the values sent with them, and files it downloads for you']) expect(visible, words).toContain(words);
  });

  it('of the privacy policy prints the row on records of PDF renders with their top-up status (approved wording 2 of 2026-12-01, evening) in production and on staging', () => {
    // Ahmad's decision: "Approved 1–3 exactly as written: ..., the privacy "Records of PDF renders" row, ...".
    const approved = `- Records of PDF renders (when, which account if any and its plan at the time, including whether a Free account held top-up images then, whether it worked, the pages and the browser time; no document content): ${PDF.browserUsageRetentionDays} days.`;
    expect(PDF.browserUsageRetentionDays).toBe(90);
    const source = read('site/content/privacy.md');
    expect(source.split(RECORDS_OF_PDF_RENDERS.now)).toHaveLength(2);
    expect(source).not.toContain(RECORDS_OF_PDF_RENDERS.before);
    // Inside the feature:pdf block of section 5.
    const at = source.indexOf(RECORDS_OF_PDF_RENDERS.now);
    expect(source.lastIndexOf('<!-- feature:pdf -->', at)).toBeGreaterThan(source.lastIndexOf('<!-- /feature:pdf -->', at));
    for (const [name, site] of [['production', production], ['staging', staging]] as const) {
      const visible = text(mainOf(html(site, 'privacy.html')));
      expect(visible.split(approved.replace(/^- /, '')), name).toHaveLength(2);
      expect(visible, name).not.toContain('its plan at the time, whether it worked');
    }
    // True of the code: a Free account's render made while it held a usable top-up image is recorded as 'free_topup'.
    expect(read('src/pdf/guard.ts')).toContain("export const FREE_TOPUP_USAGE_PLAN = 'free_topup';");
    expect(read('src/pdf/service.ts')).toContain("if (attempt.plan === 'free' && attempt.holdsTopup === true) return FREE_TOPUP_USAGE_PLAN;");
  });

  it('moves, with the ship day of the approved wording of 2026-12-01 (evening), only where GO-LIVE.md section 16 and the README say (TEXT-0-1, TEXT-0-2, SCOPE-0-1)', () => {
    const flat = (value: string): string => value.replace(/\s+/g, ' ');
    const goLive = read('GO-LIVE.md');
    const from = goLive.indexOf('## 16. Approved wording of 2026-12-01 (evening)');
    expect(from).toBeGreaterThan(-1);
    const section16 = goLive.slice(from);
    const dates = flat(section16.slice(section16.indexOf('**The dates.**'), section16.indexOf('**Live checks after production**')));
    expect(dates).not.toContain('Nothing else moves');
    // Every Node suite that names the provisional ship day (4 December 2026, set by the integration of 2026-12-04) is named
    // there. Since the ship of 2026-12-12 the "Last updated" pins are 12 December 2026 (both pages' own `updated`), so
    // fewer suites name the old day; each one that still does must be in the list.
    const nodeDir = join(ROOT, 'tests/node');
    const pinning = readdirSync(nodeDir)
      .filter((file) => file.endsWith('.test.ts') && readFileSync(join(nodeDir, file), 'utf8').includes('4 December 2026'))
      .sort();
    expect(pinning).toContain('legal-pages.test.ts');
    for (const file of pinning) expect(dates, file).toContain(`\`tests/node/${file}\``);
    expect(dates).toContain('`tests/node/whop-site.test.ts` ("Last updated" of the terms and the privacy policy on staging, in production and in production\'s Paddle build;');
    expect(dates).toContain('`tests/node/charts-site.test.ts` (the privacy policy\'s "Last updated" on staging and in production;');
    // The README's dates paragraph states the two keys as the front matter has them.
    const keyOf = (page: string, key: string): string => read(`site/content/${page}.md`).split(/^---$/m)[1].match(new RegExp(`^${key.replace('.', '\\.')}: (\\S+)$`, 'm'))![1];
    const readme = flat(read('README.md'));
    const today = readme.slice(readme.indexOf('Today `terms.md` has'), readme.indexOf('`legalUpdated` stays'));
    expect(today).toContain(`the terms \`updated.batch: ${keyOf('terms', 'updated.batch')}\` (the Bulk preview clause) and the privacy policy \`updated.pdf: ${keyOf('privacy', 'updated.pdf')}\` (the "Records of PDF renders" row)`);
    expect(today).toContain(`the privacy policy \`updated.batch\` ${keyOf('privacy', 'updated.batch')}`);
    expect(today).not.toContain('the privacy policy `updated.pdf` 2026-11-30');
    // The changelog entry names the same suites.
    const entry = readme.slice(readme.indexOf('**2026-12-01: Approved wording of 2026-12-01 (evening)'), readme.indexOf('**2026-12-01: Option B:'));
    for (const file of pinning) expect(entry, file).toContain(`\`tests/node/${file}\``);
  });

  it('of the privacy policy prints drafts 12 to 15 (approved 2026-11-30, draft 14 with 90 days) in production, and the database keeps abuse rows 90 days', () => {
    // Ahmad's words: "Draft 14 with 90 days instead of 365, and set the database copy of abuse reports to 90 days as well, so the text stays true."
    expect(AI.abuse.retentionDays).toBe(90);
    expect(read('src/lib/cleanup.ts')).toContain('now - AI.abuse.retentionDays * DAY_MS,');
    const visible = text(mainOf(html(production, 'privacy.html')));
    const approved = [
      'A report sent with the "Report this QR code" form on an AI tool page also passes through Resend to our support mailbox: the reported link or image address, what the report says, and your email address if you give one.',
      'Refused QR links and abuse reports: 90 days.',
      'Abuse reports in our support mailbox: deleted once the matter is handled, and at the latest 90 days after the report.',
      'a QR link the service refused and why, with your account ID if it came from a full-size QR code request, signed in or with an API key (removed when your account is deleted; a refused free preview keeps no account ID), and what a report says, with the email address if you give one',
      'The AI image pages set no cookie either. Before each free preview they show the Turnstile check described below; while that check is not set up on the website, they make no free previews.',
    ];
    for (const words of approved) expect(visible.split(words), words).toHaveLength(2);
    expect(visible).not.toContain('365 days');
    // Deploy 2's build prints none of them.
    const deploy2 = text(mainOf(html(renderSite({ env: { ...DEPLOY_2_BUILD_ENV }, now: NOW }), 'privacy.html')));
    for (const words of approved) expect(deploy2, words).not.toContain(words);
  });

  it('prints drafts 16, 17, 17b, 18 and 19 (approved 2026-12-01 as worded in the recheck) once each in production, and deploy 2\'s build none of them', () => {
    // Ahmad's words of 2026-12-01: "Drafts 16, 17, 17b, 18 and 19: all approved as worded in your re-checked version.",
    // and later that day: "Approved: [...] the corrected 17b grammar ("…also counts")" (draft 17b as pinned below).
    const privacy = text(mainOf(html(production, 'privacy.html')));
    const terms = text(mainOf(html(production, 'terms.html')));
    const approvedPrivacy = [
      'with your account ID if it came from a full-size QR code request, signed in or with an API key (removed when your account is deleted; a refused free preview keeps no account ID)', // draft 16
      'An image whose charge could not be completed, because of an error on our side, is not shown in your dashboard or served until it is paid for, and nothing is charged for it until then. If it was made for a signed cover URL or a batch, a later view of that URL or a later try of that batch item may still charge it; if your account cannot pay for it then, it is deleted.', // draft 18 (its last sentence replaced by draft 20 on 2026-12-01)
    ];
    const approvedTerms = [
      'If an error on our side, or our server stopping, keeps an image from being counted when it is made, it is not counted, shown in your dashboard or served at that time. A cover of a signed cover URL or of a batch is then counted once, and shown from then on, if a later view of that URL or a later try of the batch charges it; if the account has no credit left for it then, the cover is deleted instead. Any other such image is never counted or shown.', // draft 19
      'A request whose answer does not reach you, because the connection closed or your software stopped waiting, continues on our side: it counts if it finishes, and its image is then in the AI images tab of your dashboard. If it stops before it finishes, it is not counted.', // draft 17
      'A request that answers with an error from our side after its image was counted also counts; that image is in the AI images tab too.', // draft 17b
    ];
    for (const words of approvedPrivacy) expect(privacy.split(words), words).toHaveLength(2);
    for (const words of approvedTerms) expect(terms.split(words), words).toHaveLength(2);
    // The order in the terms' AI paragraph: 19 after its first sentence, 17 after "... are not counted.", 17b after 17.
    const paragraph = read('site/content/terms.md').split('\n').find((line) => line.startsWith('**AI images:**')) ?? '';
    // Draft 21 (2026-12-01) follows draft 19, before [[ai.paidByText]] (its own test below).
    // Round 1 of 2026-12-10 put the game thumbnail's sentence (not approved yet) between the first sentence and draft 19.
    expect(paragraph).toContain('the first view of a signed cover URL. A game thumbnail counts as [[ai.thumbnailCreditsImages]], taken together from the monthly images or from one top-up. ' + approvedTerms[0] + ' An image still not counted is deleted by our daily clean-up');
    expect(paragraph).toContain('like a first view. [[ai.paidByText]]');
    expect(paragraph).toContain('Previews, and requests that are refused or fail, are not counted. ' + approvedTerms[1] + ' ' + approvedTerms[2] + ' AI images made on the Free plan');
    // Draft 16 replaced draft 15's "if you were signed in".
    expect(privacy).not.toContain('with your account ID if you were signed in');
    const deploy2 = renderSite({ env: { ...DEPLOY_2_BUILD_ENV }, now: NOW });
    const deploy2Text = text(mainOf(html(deploy2, 'privacy.html'))) + ' ' + text(mainOf(html(deploy2, 'terms.html')));
    for (const words of [...approvedPrivacy, ...approvedTerms]) expect(deploy2Text, words).not.toContain(words);
  });

  it('prints drafts 20 and 21 (approved 2026-12-01: unpaid AI images are deleted after AI.unpaidImageKeepDays) once each in production, in place, with the day count from src/config.ts, and deploy 2\'s build neither', () => {
    // Ahmad's words of 2026-12-01: "5. Unpaid AI images: approved. Delete them after 7 days, with the charge-code guard so
    // a deleted image can never be charged, plus drafts 20 and 21 as written."
    expect(AI.unpaidImageKeepDays).toBe(7);
    const draft20 = `An image that is still not paid for is deleted by our daily clean-up after it is ${AI.unpaidImageKeepDays} days old.`;
    const draft21 = `An image still not counted is deleted by our daily clean-up after it is ${AI.unpaidImageKeepDays} days old. A later view of that signed cover URL, or a later try of that batch item, then makes a new cover, when one can be made at that time, and it is counted once, like a first view.`;
    expect(draft20).toBe('An image that is still not paid for is deleted by our daily clean-up after it is 7 days old.');
    expect(draft21).toBe('An image still not counted is deleted by our daily clean-up after it is 7 days old. A later view of that signed cover URL, or a later try of that batch item, then makes a new cover, when one can be made at that time, and it is counted once, like a first view.');
    const privacy = text(mainOf(html(production, 'privacy.html')));
    const terms = text(mainOf(html(production, 'terms.html')));
    expect(privacy.split(draft20), 'draft 20').toHaveLength(2);
    expect(terms.split(draft21), 'draft 21').toHaveLength(2);
    // Draft 20 replaces draft 18's last sentence; draft 21 follows draft 19's last sentence. Both print the number
    // through the token, never typed into the page.
    expect(privacy).not.toContain('Otherwise it is kept until your account is deleted.');
    expect(privacy).toContain('if your account cannot pay for it then, it is deleted. ' + draft20 + ' Logos and reference images:');
    expect(terms).toContain('Any other such image is never counted or shown. ' + draft21 + ' ');
    const privacyLine = read('site/content/privacy.md').split('\n').find((line) => line.startsWith('- **Full-size AI images**')) ?? '';
    const termsLine = read('site/content/terms.md').split('\n').find((line) => line.startsWith('**AI images:**')) ?? '';
    expect(privacyLine.endsWith('An image that is still not paid for is deleted by our daily clean-up after it is [[ai.unpaidKeepDays]] days old.')).toBe(true);
    expect(termsLine).toContain('Any other such image is never counted or shown. An image still not counted is deleted by our daily clean-up after it is [[ai.unpaidKeepDays]] days old. A later view');
    expect(`${privacyLine}\n${termsLine}`).not.toMatch(/\b7 days old\b/);
    // Both are AI text (feature "ai"), dated `updated.ai`: 2026-12-04 (GO-LIVE.md sections 15 and 18: the production
    // deploy day, UTC). Since the ship of 2026-12-12 both pages' own `updated` is later, so both say 12 December 2026.
    for (const page of ['terms', 'privacy']) {
      const source = read(`site/content/${page}.md`);
      expect(featureDates(source), page).toContain('updated.ai: 2026-12-04');
      const blocks = source.split('<!-- feature:ai -->').slice(1).map((part) => part.split('<!-- /feature:ai -->')[0]!);
      expect(blocks.filter((block) => block.includes('[[ai.unpaidKeepDays]]')), page).toHaveLength(1);
      expect(lastUpdated(html(production, `${page}.html`)), page).toEqual(['12 December 2026']);
    }
    const deploy2 = renderSite({ env: { ...DEPLOY_2_BUILD_ENV }, now: NOW });
    const deploy2Text = text(mainOf(html(deploy2, 'privacy.html'))) + ' ' + text(mainOf(html(deploy2, 'terms.html')));
    expect(deploy2Text).not.toContain(draft20);
    expect(deploy2Text).not.toContain(draft21);
  });

  it('of the privacy policy covers, since deploy 3, exactly the AI text added to production, with the approved draft 8', () => {
    // Production's text from deploy 3 to the ship of 2026-12-12, which adds the two office rows (the next test).
    for (const feature of DEPLOY_3_SITE_FEATURES) expect(siteFeatures(paddleBeforeOfficeEnv())[feature], feature).toBe(true);
    const lines = paddleBeforeOfficeSource('privacy').split('\n');
    const before = withoutBlocks(withSwapsUndone(lines, AI_PRIVACY_SWAPS, 'privacy'), AI_PRIVACY, 'privacy');
    expect(before.join('\n')).toBe(deploy2PaddleSource('privacy'));
    // Draft 8, word for word, once each, in place of the line it replaces, between the backgrounds and the free counts.
    const source = paddleProductionSource('privacy');
    expect(source).toContain(
      `- **Backgrounds drawn for your account** and not used in a full-size image: [[ai.backgroundHours]] hours.\n${DRAFT_8.join('\n')}\n- **Counts of free AI previews and of abuse reports**`,
    );
    for (const line of DRAFT_8) expect(read('site/content/privacy.md').split(line), line).toHaveLength(2);
    expect(read('site/content/privacy.md')).not.toContain(DRAFT_8_REPLACES);
    // [[ai.signedCoverChargeDays]] prints AI.signedCover.chargeMemoryDays (400), the days src/ai/signed-cover.ts remembers a charge.
    expect(AI.signedCover.chargeMemoryDays).toBe(400);
    const visible = text(mainOf(html(production, 'privacy.html')));
    const signed = 'Signed cover URLs: for each one we count, a record that it was counted (your account id and a one-way hash, no text from the cover), kept for 400 days from that count so it is not counted again, and deleted with your account.';
    const batches = 'AI batches: a batch and its items (the titles, descriptions and links, and the address of its feed) are kept until your account is deleted.';
    for (const words of [signed, batches]) expect(visible.split(words), words).toHaveLength(2);
    expect(visible).not.toContain('[[');
    expect(visible).not.toContain('the items of a batch are kept with the batch');
    // Deploy 2's build printed none of the AI text.
    const deploy2 = text(mainOf(html(renderSite({ env: { ...DEPLOY_2_BUILD_ENV }, now: NOW }), 'privacy.html')));
    for (const words of [signed, batches, 'Cloudflare Workers AI', 'AI previews']) expect(deploy2, words).not.toContain(words);
    // Web Risk stays out of production's privacy policy (SITE_WEB_RISK=off): three outside companies, no Google.
    expect(visible).toContain('We use three outside companies.');
    expect(visible).not.toMatch(/Google|Web Risk/);
  });

  it('of the privacy policy covers, since the ship of 2026-12-12, exactly the office text added to production: its two rows', () => {
    for (const feature of OFFICE_SITE_FEATURES) expect(siteFeatures(paddleProductionEnv())[feature], feature).toBe(true);
    const lines = paddleProductionSource('privacy').split('\n');
    expect(withoutBlocks(lines, OFFICE_PRIVACY, 'privacy').join('\n')).toBe(paddleBeforeOfficeSource('privacy'));
    const visible = text(mainOf(html(production, 'privacy.html')));
    expect(visible).toContain('Office files converted to PDF: not stored.');
    expect(visible).toContain('Office files you convert to PDF : the Word, Excel or PowerPoint file you upload');
  });
});

describe('the "updated" front matter of a legal page', () => {
  const contentDir = join(temp, 'content');
  const write = (file: string, body: string): void => {
    mkdirSync(dirname(join(contentDir, file)), { recursive: true });
    writeFileSync(join(contentDir, file), body);
  };
  const render = (): RenderedSite => renderSite({ contentDir, env: {}, now: NOW });
  const legal = (updated: string | null, layout = 'legal', body = 'Last updated: [[legal.updated]] ([[legal.updatedIso]])\n\nText.\n'): string =>
    `---\ntitle: Notice\ndescription: A notice.\nlayout: ${layout}\n${updated === null ? '' : `updated: ${updated}\n`}---\n\n${body}`;
  const siteDate = new Date(`${siteConfig.legalUpdated}T00:00:00Z`);
  const later = new Date(siteDate.getTime() + 2 * 86_400_000).toISOString().slice(0, 10);
  const earlier = new Date(siteDate.getTime() - 86_400_000).toISOString().slice(0, 10);
  const longDate = (iso: string): string => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

  it('sets the date of that page only, in its tokens and in the layout\'s own "Last updated" line', () => {
    write('a.md', legal(later));
    write('b.md', legal(null));
    write('c.md', legal(later, 'legal', 'Text without a date line.\n'));
    try {
      const site = render();
      expect(text(mainOf(html(site, 'a.html')))).toContain(`Last updated: ${longDate(later)} (${later})`);
      expect(text(mainOf(html(site, 'b.html')))).toContain(`Last updated: ${longDate(siteConfig.legalUpdated)} (${siteConfig.legalUpdated})`);
      expect(html(site, 'c.html')).toContain(`<p class="eyebrow">Last updated <time datetime="${later}">${longDate(later)}</time></p>`);
    } finally {
      for (const file of ['a.md', 'b.md', 'c.md']) rmSync(join(contentDir, file));
    }
  });

  it('may equal legalUpdated', () => {
    write('a.md', legal(siteConfig.legalUpdated));
    try {
      expect(text(mainOf(html(render(), 'a.html')))).toContain(`Last updated: ${longDate(siteConfig.legalUpdated)}`);
    } finally {
      rmSync(join(contentDir, 'a.md'));
    }
  });

  it('gives way to a later legalUpdated: the page shows legalUpdated and the build goes on', () => {
    write('a.md', legal(earlier));
    try {
      const page = html(render(), 'a.html');
      expect(text(mainOf(page))).toContain(`Last updated: ${longDate(siteConfig.legalUpdated)} (${siteConfig.legalUpdated})`);
    } finally {
      rmSync(join(contentDir, 'a.md'));
    }
  });

  it('per feature (updated.<feature>) counts only in a build with that switch, and the latest date that counts wins', () => {
    const latest = new Date(siteDate.getTime() + 5 * 86_400_000).toISOString().slice(0, 10);
    const page = (lines: string, env: Record<string, string>): string => {
      write('a.md', `---\ntitle: Notice\ndescription: A notice.\nlayout: legal\n${lines}---\n\nLast updated: [[legal.updated]] ([[legal.updatedIso]])\n\nText.\n`);
      try {
        return text(mainOf(html(renderSite({ contentDir, env, now: NOW }), 'a.html')));
      } finally {
        rmSync(join(contentDir, 'a.md'));
      }
    };
    const shows = (iso: string): string => `Last updated: ${longDate(iso)} (${iso})`;
    expect(page(`updated.linkcards: ${later}\n`, {})).toContain(shows(siteConfig.legalUpdated));
    expect(page(`updated.linkcards: ${later}\n`, { SITE_FEATURES: 'linkcards' })).toContain(shows(later));
    expect(page(`updated.no-pdf: ${later}\n`, {})).toContain(shows(later));
    expect(page(`updated.no-pdf: ${later}\n`, { SITE_PDF: 'on' })).toContain(shows(siteConfig.legalUpdated));
    const both = `updated: ${later}\nupdated.email: ${latest}\n`;
    expect(page(both, {})).toContain(shows(later));
    expect(page(both, { SITE_FEATURES: 'email' })).toContain(shows(latest));
    expect(page(`updated: ${latest}\nupdated.email: ${later}\n`, { SITE_FEATURES: 'email' })).toContain(shows(latest));
    expect(page(`updated.email: ${earlier}\n`, { SITE_FEATURES: 'email' })).toContain(shows(siteConfig.legalUpdated));
  });

  it.each([
    ['a date that does not exist', '2026-11-31', /a\.md: "updated" must be a YYYY-MM-DD date, not "2026-11-31"/],
    ['a 29 February of a common year', '2027-02-29', /a\.md: "updated" must be a YYYY-MM-DD date/],
    ['a written-out date', '27 November 2026', /a\.md: "updated" must be a YYYY-MM-DD date, not "27 November 2026"/],
    ['a date without leading zeros', '2026-1-5', /a\.md: "updated" must be a YYYY-MM-DD date/],
    ['a date and time', '2026-11-27T10:00', /a\.md: "updated" must be a YYYY-MM-DD date/],
    ['an empty value', '', /a\.md: "updated" must be a YYYY-MM-DD date, not ""/],
  ])('stops the build, naming the file, on %s', (_case, value, message) => {
    write('a.md', legal(value));
    try {
      expect(render).toThrow(message);
    } finally {
      rmSync(join(contentDir, 'a.md'));
    }
  });

  it.each([
    ['a date that does not exist', 'updated.batch: 2026-11-31', /a\.md: "updated\.batch" must be a YYYY-MM-DD date, not "2026-11-31"/],
    ['a written-out date', 'updated.no-pdf: 26 November 2026', /a\.md: "updated\.no-pdf" must be a YYYY-MM-DD date, not "26 November 2026"/],
    ['an unknown feature', 'updated.bulk: 2026-11-26', /a\.md: "updated\.bulk": unknown feature "bulk"/],
    ['no feature', 'updated.: 2026-11-26', /a\.md: "updated\.": unknown feature ""/],
  ])('stops the build, naming the file and key, on a per-feature date with %s, whatever the build', (_case, line, message) => {
    write('a.md', `---\ntitle: Notice\ndescription: A notice.\nlayout: legal\n${line}\n---\n\nText.\n`);
    try {
      expect(render).toThrow(message);
      expect(() => renderSite({ contentDir, env: { SITE_FEATURES: FEATURES.join(','), SITE_PDF: 'on' }, now: NOW })).toThrow(message);
    } finally {
      rmSync(join(contentDir, 'a.md'));
    }
  });

  it.each(['page', 'doc'])('stops the build on a page with layout %s, which prints no "Last updated" date', (layout) => {
    write('a.md', legal(later, layout, 'Text.\n'));
    try {
      expect(render).toThrow(/a\.md: "updated" is only for legal pages \(layout: legal\)/);
    } finally {
      rmSync(join(contentDir, 'a.md'));
    }
    write('a.md', `---\ntitle: Notice\ndescription: A notice.\nlayout: ${layout}\nupdated.email: ${later}\n---\n\nText.\n`);
    try {
      expect(render).toThrow(/a\.md: "updated\.email" is only for legal pages \(layout: legal\)/);
    } finally {
      rmSync(join(contentDir, 'a.md'));
    }
  });
});
