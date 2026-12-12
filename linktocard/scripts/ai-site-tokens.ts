/**
 * The [[tokens]] and generated partials of the AI image pages (site feature "ai"): the three tool pages
 * under site/pages/tools/, their partials site/partials/ai-*.html, /docs/ai-images and the AI blocks of
 * the terms and the privacy policy. Every number those pages print about AI images is read from AI in
 * src/config.ts (and the plans of src/billing/plans.ts), so a page never types a limit itself
 * (tests/node/ai-site.test.ts fails when one does).
 *
 * scripts/build-site.ts merges them into its own tokens, like the other *-site-tokens.ts files.
 */
import { CANVAS, QR_LADDER, checkGrid, placement, plateModules, qrModules } from '../src/ai/qr-layout';
import { PLANS, PLAN_ORDER, formatCount } from '../src/billing/plans';
import { AI, AI_MOTIFS, AI_STYLES, BATCH } from '../src/config';

const KB = 1024;
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;

const escapeHtml = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** "Free", "Starter and Pro", "Free, Starter and Pro". */
const nameList = (names: string[]): string => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** "soft-gradient" -> "Soft gradient". */
export const aiLabel = (id: string): string => {
  const words = id.replace(/-/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

function wholeHours(ms: number, name: string): number {
  const hours = ms / HOUR_MS;
  if (!Number.isInteger(hours) || hours < 1) throw new Error(`AI.${name} must be whole hours for the site, got ${ms} ms`);
  return hours;
}

function wholeMinutes(ms: number, name: string): number {
  const minutes = ms / MINUTE_MS;
  if (!Number.isInteger(minutes) || minutes < 1) throw new Error(`${name} must be whole minutes for the site, got ${ms} ms`);
  return minutes;
}

function wholeSeconds(ms: number, name: string): number {
  const seconds = ms / 1000;
  if (!Number.isInteger(seconds) || seconds < 1) throw new Error(`${name} must be whole seconds for the site, got ${ms} ms`);
  return seconds;
}

function wholeKb(bytes: number, name: string): number {
  if (bytes % KB !== 0) throw new Error(`AI.uploads.${name} must be whole KB for the site, got ${bytes}`);
  return bytes / KB;
}

/**
 * Which images pay for AI images, in words, from AI.freePlanAllowance and the plans: the monthly images
 * of the paid plans (and of Free only when freePlanAllowance is true), and top-up images on every plan
 * that can buy one.
 */
/** Who may upload a logo (src/ai/service.ts assertMayUpload): a paid plan, or credits that pay for an AI image. */
function uploadNeedsText(): string {
  const paid = PLAN_ORDER.map((id) => PLANS[id]).filter((plan) => plan.priceUsd > 0).map((plan) => plan.name);
  const either = paid.length <= 1 ? paid.join('') : `${paid.slice(0, -1).join(', ')} or ${paid[paid.length - 1]}`;
  return `Uploading a logo needs a ${either} plan, or ${AI.freePlanAllowance ? 'images left that pay for AI images' : 'top-up images'}. An upload costs no credit.`;
}

function paidByText(): string {
  const plans = PLAN_ORDER.map((id) => PLANS[id]);
  const free = plans.filter((plan) => plan.priceUsd === 0);
  const monthly = plans.filter((plan) => plan.monthlyImages > 0 && (plan.priceUsd > 0 || AI.freePlanAllowance));
  const topUps = plans.filter((plan) => plan.topUps);
  const topUpPlans =
    topUps.length === plans.length
      ? `every plan${free.length > 0 && topUps.some((plan) => free.includes(plan)) ? `, ${nameList(free.map((plan) => plan.name))} included` : ''}`
      : nameList(topUps.map((plan) => plan.name));
  const paidBy = `AI images are paid from the monthly images of ${nameList(monthly.map((plan) => plan.name))}${topUps.length > 0 ? `, and from top-up images on ${topUpPlans}` : ''}.`;
  const excluded = plans.filter((plan) => plan.monthlyImages > 0 && !monthly.includes(plan));
  return excluded.length === 0 ? paidBy : `${paidBy} The monthly images of the ${nameList(excluded.map((plan) => plan.name))} plan${excluded.length === 1 ? '' : 's'} do not pay for AI images.`;
}

const plural = (n: number, word: string): string => `${formatCount(n)} ${word}${n === 1 ? '' : 's'}`;

/**
 * A link of `chars` characters as a QR code holds it: the URL's href (src/ai/url-safety.ts parseQrUrl), which is
 * ASCII and starts with a lower-case scheme, so uqr encodes it in byte mode and the code's size depends on the
 * length alone.
 */
export const qrLinkOfLength = (chars: number): string => 'https://example.com/'.padEnd(chars, 'x').slice(0, chars);

/**
 * The share of the paid PNG's width (AI.qrPaidSide) that one module takes for a link of `chars` characters: the
 * smallest over every step of QR_LADDER (any step may be the one that verifies; the palette step, the first, is the
 * smallest), with the modules on whole pixels of the grid the scan check reads (src/ai/qr-layout.ts placement).
 */
export function qrPngModuleFraction(chars: number): number {
  const size = qrModules(qrLinkOfLength(chars));
  const grid = checkGrid(AI.qrPaidSide);
  return Math.min(...QR_LADDER.map((step) => placement({ size }, plateModules(size), step, grid).scale / CANVAS));
}

/** The share of the QR code's SVG file (src/ai/qr.ts qrLayerSvg: plate, quiet zone and code) that one module takes. */
export const qrSvgModuleFraction = (chars: number): number => 1 / plateModules(qrModules(qrLinkOfLength(chars)));

/** `value` rounded up to a multiple of `step` (a float a hair above a multiple stays on it). */
const ceilTo = (value: number, step: number): number => Math.round(Math.ceil(value / step - 1e-9) * step * 1000) / 1000;

export interface QrPrintFloors {
  /** AI.qr.printModuleMm and AI.qr.printLongLinkChars, as the pages print them. */
  moduleMm: number;
  longLinkChars: number;
  /** The smallest printed width, in cm, that keeps every module at least moduleMm: links of up to longLinkChars characters, and longer ones. */
  pngCm: number;
  pngLongCm: number;
  svgCm: number;
  svgLongCm: number;
  /** Modules per side of the code of an AI.qr.maxUrlChars-character link. */
  maxUrlModules: number;
}

let printFloors: QrPrintFloors | undefined;

/**
 * The print sizes of /tools/ai-qr-code-art and /docs/ai-images: for each band of link lengths (1 to
 * AI.qr.printLongLinkChars, and up to AI.qr.maxUrlChars), the largest width any link of the band needs so that every
 * module is at least AI.qr.printModuleMm, rounded up to 0.5 cm for the PNG and 0.1 cm for the SVG.
 */
export function qrPrintFloors(): QrPrintFloors {
  if (printFloors) return printFloors;
  const { printModuleMm, printLongLinkChars, maxUrlChars } = AI.qr;
  if (!(printLongLinkChars >= 1 && printLongLinkChars < maxUrlChars)) throw new Error(`AI.qr.printLongLinkChars must be from 1 to below AI.qr.maxUrlChars, got ${printLongLinkChars}`);
  const widestCm = (from: number, to: number, fraction: (chars: number) => number): number => {
    let most = 0;
    for (let chars = from; chars <= to; chars++) most = Math.max(most, printModuleMm / fraction(chars) / 10);
    return most;
  };
  printFloors = {
    moduleMm: printModuleMm,
    longLinkChars: printLongLinkChars,
    pngCm: ceilTo(widestCm(1, printLongLinkChars, qrPngModuleFraction), 0.5),
    pngLongCm: ceilTo(widestCm(printLongLinkChars + 1, maxUrlChars, qrPngModuleFraction), 0.5),
    svgCm: ceilTo(widestCm(1, printLongLinkChars, qrSvgModuleFraction), 0.1),
    svgLongCm: ceilTo(widestCm(printLongLinkChars + 1, maxUrlChars, qrSvgModuleFraction), 0.1),
    maxUrlModules: qrModules(qrLinkOfLength(maxUrlChars)),
  };
  return printFloors;
}

export function aiSiteTokens(): Record<string, string> {
  const { cover, header } = AI.coverSizes;
  const { icon, thumbnail } = AI.gameSizes;
  const percent = AI.qr.minWidthFraction * 100;
  if (!Number.isInteger(Math.round(percent * 1000) / 1000)) throw new Error(`AI.qr.minWidthFraction must be a whole percentage for the site, got ${AI.qr.minWidthFraction}`);
  if (AI.timeoutMs % 1000 !== 0) throw new Error(`AI.timeoutMs must be whole seconds for the site, got ${AI.timeoutMs}`);
  const print = qrPrintFloors();
  return {
    'ai.styles': AI_STYLES.map((style) => `\`${style}\``).join(', '),
    'ai.motifs': AI_MOTIFS.map((motif) => `\`${motif}\``).join(', '),
    'ai.styleCount': String(AI_STYLES.length),
    'ai.motifCount': String(AI_MOTIFS.length),
    'ai.maxPaletteColors': String(AI.maxPaletteColours),
    'ai.coverWidth': String(cover.width),
    'ai.coverHeight': String(cover.height),
    'ai.headerWidth': String(header.width),
    'ai.headerHeight': String(header.height),
    'ai.previewWidth': String(AI.previewCover.width),
    'ai.previewHeight': String(AI.previewCover.height),
    'ai.qrPreviewPx': String(AI.qrPreviewSide),
    'ai.qrFullPx': String(AI.qrPaidSide),
    'ai.creditsPerImage': String(AI.creditsPerImage),
    'ai.creditsPerImageText': plural(AI.creditsPerImage, 'credit'),
    'ai.creditsPerImageImages': plural(AI.creditsPerImage, 'image'),
    // The game pages' sizes and what each costs (AI_GAME_SIZES, src/ai/service.ts createGameImage).
    'ai.iconWidth': String(icon.width),
    'ai.iconHeight': String(icon.height),
    'ai.iconCreditsText': plural(icon.credits, 'credit'),
    'ai.iconCreditsImages': plural(icon.credits, 'image'),
    'ai.thumbnailWidth': String(thumbnail.width),
    'ai.thumbnailHeight': String(thumbnail.height),
    'ai.thumbnailCreditsText': plural(thumbnail.credits, 'credit'),
    'ai.thumbnailCreditsImages': plural(thumbnail.credits, 'image'),
    // The Roblox clothing maker's template (AI_CLOTHING, src/ai/service.ts createClothingImage): one design costs
    // ai.creditsPerImageText, like every other AI image.
    'ai.clothingWidth': String(AI.clothing.template.width),
    'ai.clothingHeight': String(AI.clothing.template.height),
    // The maker's hint under the theme (the owner's words of 2026-12-12): how many patterns resolveClothingTheme
    // (src/ai/prompt.ts) takes from a theme, besides its one fabric.
    'ai.clothingMaxPatternsText': plural(AI.clothingPrompt.maxPatterns, 'pattern'),
    'ai.paidByText': paidByText(),
    'ai.uploadNeedsText': uploadNeedsText(),
    'ai.freePreviewsPerDay': String(AI.freePreviewsPerIpPerDay),
    'ai.freePreviewsPerPageText': plural(AI.freePreviewsPerPagePerIpPerDay, 'preview'),
    'ai.previewHours': String(wholeHours(AI.freePreviewTtlMs, 'freePreviewTtlMs')),
    'ai.backgroundHours': String(wholeHours(AI.backgroundTtlMs, 'backgroundTtlMs')),
    'ai.uploadHours': String(wholeHours(AI.uploadTtlMs, 'uploadTtlMs')),
    'ai.maxImagesPerAccountPerDay': formatCount(AI.maxImagesPerAccountPerDay),
    'ai.maxUploadsPerAccountPerDay': formatCount(AI.maxUploadsPerAccountPerDay),
    'ai.timeoutSeconds': String(AI.timeoutMs / 1000),
    'ai.maxLogoKb': String(wholeKb(AI.uploads.maxLogoBytes, 'maxLogoBytes')),
    'ai.maxLogoPx': formatCount(AI.uploads.maxLogoSide),
    'ai.maxReferences': String(AI.uploads.maxReferences),
    'ai.maxReferenceKb': String(wholeKb(AI.uploads.maxReferenceBytes, 'maxReferenceBytes')),
    'ai.maxReferencePx': formatCount(AI.uploads.maxReferenceSide),
    'ai.maxUrlChars': String(AI.qr.maxUrlChars),
    'ai.qrErrorCorrection': AI.qr.ecc,
    'ai.qrQuietZoneModules': String(AI.qr.quietZoneModules),
    'ai.qrMinContrast': String(AI.qr.minContrast),
    'ai.qrMinWidthPercent': String(Math.round(percent)),
    // How wide to print a QR code (qrPrintFloors): every module at least AI.qr.printModuleMm, per band of link lengths.
    'ai.qrPrintModuleMm': String(print.moduleMm),
    'ai.qrPrintLongLinkChars': String(print.longLinkChars),
    'ai.qrPrintPngCm': String(print.pngCm),
    'ai.qrPrintPngLongCm': String(print.pngLongCm),
    'ai.qrPrintSvgCm': String(print.svgCm),
    'ai.qrPrintSvgLongCm': String(print.svgLongCm),
    'ai.qrMaxUrlModules': String(print.maxUrlModules),
    'ai.abuseRetentionDays': String(AI.abuse.retentionDays),
    // How long the charge of a signed cover URL is remembered (the privacy policy, section 5).
    'ai.signedCoverChargeDays': String(AI.signedCover.chargeMemoryDays),
    // After how many days a full-size cover or QR code that is still not paid for is deleted by the daily cleanup
    // (AI.unpaidImageKeepDays, src/ai/storage.ts deleteUnpaidAiImages): the privacy policy, section 5, and the terms.
    'ai.unpaidKeepDays': String(AI.unpaidImageKeepDays),
    // The longest a paid AI request can take (AI.modelRequestMs: every drawing and check at AI.timeoutMs, finishing),
    // rounded up to whole minutes: how long a client should wait for the answer (/docs/ai-images, Covers and QR codes).
    'ai.requestMaxText': plural(Math.ceil(AI.modelRequestMs / MINUTE_MS), 'minute'),
    // The longest a credit hold lasts, counted from its request's start (src/ai/service.ts holdAiCredit): a request
    // that stopped before it finished holds the credit until then at the latest (503 credits_held, details.held_until).
    'ai.creditHoldText': plural(wholeMinutes(Math.max(AI.modelCreditHoldMs, AI.creditHoldMs), 'AI.modelCreditHoldMs and AI.creditHoldMs'), 'minute'),
    // A bulk item that keeps getting credits_held or cover_in_progress waits this long after it was first sent again,
    // then its job pauses (src/ai/batches.ts sendAgainLater, AI.bulkHeldCreditsWaitMs); each retry comes at least
    // BATCH.retryDelaySeconds later.
    'ai.bulkHeldWaitText': plural(wholeMinutes(AI.bulkHeldCreditsWaitMs, 'AI.bulkHeldCreditsWaitMs'), 'minute'),
    'ai.batchRetrySeconds': String(BATCH.retryDelaySeconds),
    // How long a bulk item's claim lasts (BATCH.claimTimeoutMinutes, src/ai/batches.ts claimItem): a cover whose try
    // stopped on our side without an answer is tried again, or cancelled in a cancelled batch, once it has timed out
    // (waitForClaim); the batch then finishes.
    'ai.batchClaimTimeoutText': plural(BATCH.claimTimeoutMinutes, 'minute'),
    // Retry-After of a 503 ai_busy that clears in a moment (AI.busyRetryAfterSeconds, src/ai/service.ts): credits_held
    // while the request that holds the credit may still run, and cover_in_progress.
    'ai.busyRetrySeconds': String(wholeSeconds(AI.busyRetryAfterSeconds * 1000, 'AI.busyRetryAfterSeconds x 1000')),
    // How long a view of a signed cover URL waits for the request that is making that cover (AI.claimWaitMs,
    // src/ai/service.ts waitForClaimedCover) before it answers 503 cover_in_progress.
    'ai.claimWaitSeconds': String(wholeSeconds(AI.claimWaitMs, 'AI.claimWaitMs')),
    // How long Cloudflare lets a request's work go on after its client went away (AI.waitUntilGraceMs, src/ai/service.ts
    // untilSettled): an AI image ready by then is stored and charged.
    'ai.waitUntilGraceSeconds': String(wholeSeconds(AI.waitUntilGraceMs, 'AI.waitUntilGraceMs')),
    // Unformatted, for the maxlength="..." and data-max-* attributes the page script reads.
    'ai.raw.maxPaletteColors': String(AI.maxPaletteColours),
    'ai.raw.iconCredits': String(icon.credits),
    'ai.raw.thumbnailCredits': String(thumbnail.credits),
    'ai.raw.maxTitleChars': String(AI.maxChars.title),
    'ai.raw.maxThemeChars': String(AI.maxThemeChars),
    'ai.raw.maxDescriptionChars': String(AI.maxChars.description),
    'ai.raw.maxSiteNameChars': String(AI.maxChars.siteName),
    'ai.raw.maxUrlChars': String(AI.qr.maxUrlChars),
    'ai.raw.maxReportTargetChars': String(AI.abuse.maxTargetChars),
    'ai.raw.maxReportChars': String(AI.abuse.maxReasonChars),
  };
}

/** [[> ai-style-options]] and [[> ai-motif-options]]: the <option>s of the style and motif <select>s. */
export function aiPartials(): Record<string, string> {
  const option = (value: string, label: string, selected: boolean): string => `<option value="${escapeHtml(value)}"${selected ? ' selected' : ''}>${escapeHtml(label)}</option>`;
  return {
    'ai-style-options': AI_STYLES.map((style, i) => option(style, aiLabel(style), i === 0)).join(''),
    'ai-motif-options': [option('auto', 'Chosen from the title', true), ...AI_MOTIFS.map((motif) => option(motif, aiLabel(motif), false))].join(''),
  };
}
