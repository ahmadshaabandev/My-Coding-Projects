/**
 * The [[tokens]] of the email signature tool (site/pages/tools/email-signature-generator.html, site
 * feature "signature"): every number that page prints about its limits, its size guide and the two limits
 * of mail services, read from SIGNATURE in src/config.ts, so the page never types one itself
 * (tests/node/signature-site.test.ts checks that every token resolves).
 *
 * scripts/build-site.ts merges them into its own tokens, like the other *-site-tokens.ts files.
 * Formatting follows build-site.ts: counts through formatCount ("10,000"); "KB" and "MB" are 1,024 and
 * 1,024 x 1,024 bytes, and a size that is not a whole number of them stops the build instead of being
 * printed rounded.
 *
 * The page script does not read these one by one: [[signature.raw.config]] is the whole SIGNATURE object
 * as JSON, printed into the data-config attribute of the page's root (the build escapes it), and
 * signature.js hands the parsed object to every module as `limits`.
 */
import { formatCount } from '../src/billing/plans';
import { SIGNATURE } from '../src/config';

const KB = 1024;
const MB = 1024 * 1024;

/** A size in whole units, with thousands separators; a size that is not whole stops the build. */
function whole(value: number, unit: number, name: string): string {
  const units = value / unit;
  if (!Number.isInteger(units) || units < 1) throw new Error(`SIGNATURE.${name} must be a whole number of its unit for the page, got ${value}`);
  return formatCount(units);
}

export function signatureSiteTokens(): Record<string, string> {
  return {
    // The page script's limits: the whole object, as JSON.
    'signature.raw.config': JSON.stringify(SIGNATURE),
    // Unformatted, for the maxlength, min, max and value attributes of the form.
    'signature.raw.maxNameChars': String(SIGNATURE.maxNameChars),
    'signature.raw.maxLineChars': String(SIGNATURE.maxLineChars),
    'signature.raw.maxLabelChars': String(SIGNATURE.maxLabelChars),
    'signature.raw.maxPhoneChars': String(SIGNATURE.maxPhoneChars),
    'signature.raw.maxEmailChars': String(SIGNATURE.maxEmailChars),
    'signature.raw.maxUrlChars': String(SIGNATURE.maxUrlChars),
    'signature.raw.maxAddressChars': String(SIGNATURE.maxAddressChars),
    'signature.raw.maxCustomLabelChars': String(SIGNATURE.maxCustomLabelChars),
    'signature.raw.maxCtaChars': String(SIGNATURE.maxCtaChars),
    'signature.raw.maxDisclaimerChars': String(SIGNATURE.maxDisclaimerChars),
    'signature.raw.maxAltChars': String(SIGNATURE.maxAltChars),
    'signature.raw.imageMinWidthPx': String(SIGNATURE.imageMinWidthPx),
    'signature.raw.imageMaxWidthPx': String(SIGNATURE.imageMaxWidthPx),
    'signature.raw.imageDefaultWidthPx': String(SIGNATURE.imageDefaultWidthPx),
    'signature.raw.maxEmailsPerDay': String(SIGNATURE.maxEmailsPerDay),
    'signature.raw.maxDaysPerYear': String(SIGNATURE.maxDaysPerYear),
    'signature.raw.maxMailboxGb': String(SIGNATURE.maxMailboxGb),
    'signature.raw.defaultDaysPerYear': String(SIGNATURE.defaultDaysPerYear),
    // The logo size slider (spec-round3.md 1.2): its min, max and value attributes, and the numbers of its hint.
    'signature.raw.logoMinPx': String(SIGNATURE.logoMinPx),
    'signature.raw.logoMaxPx': String(SIGNATURE.logoMaxPx),
    'signature.raw.logoDefaultPx': String(SIGNATURE.logoDefaultPx),
    // The smallest logo size of LinkedIn and Instagram, in the labels of their "below the smallest size" choice
    // (spec-round4.md 3.6, W-I84).
    'signature.raw.logoNetworkMinPx.linkedin': String(SIGNATURE.logoNetworkMinPx.linkedin),
    'signature.raw.logoNetworkMinPx.instagram': String(SIGNATURE.logoNetworkMinPx.instagram),
    // For sentences.
    'signature.maxInputMb': whole(SIGNATURE.maxInputBytes, MB, 'maxInputBytes'),
    'signature.maxImageMb': whole(SIGNATURE.maxImageFileBytes, MB, 'maxImageFileBytes'),
    'signature.maxImageMegapixels': whole(SIGNATURE.maxImagePixels, 1_000_000, 'maxImagePixels'),
    'signature.gmailChars': formatCount(SIGNATURE.gmailSignatureChars),
    'signature.exchangeChars': formatCount(SIGNATURE.exchangeDisclaimerChars),
    'signature.maxDisclaimerChars': formatCount(SIGNATURE.maxDisclaimerChars),
    'signature.maxSocialLinks': formatCount(SIGNATURE.maxSocialLinks),
    'signature.imageMinWidth': formatCount(SIGNATURE.imageMinWidthPx),
    'signature.imageMaxWidth': formatCount(SIGNATURE.imageMaxWidthPx),
    'signature.htmlGoodChars': formatCount(SIGNATURE.htmlGoodChars),
    'signature.htmlHeavyChars': formatCount(SIGNATURE.htmlHeavyChars),
    'signature.imageGoodKb': whole(SIGNATURE.imageGoodBytes, KB, 'imageGoodBytes'),
    'signature.imageHeavyKb': whole(SIGNATURE.imageHeavyBytes, KB, 'imageHeavyBytes'),
    'signature.imagesGoodKb': whole(SIGNATURE.imagesGoodBytes, KB, 'imagesGoodBytes'),
    'signature.imagesHeavyKb': whole(SIGNATURE.imagesHeavyBytes, KB, 'imagesHeavyBytes'),
    'signature.perEmailGoodKb': whole(SIGNATURE.perEmailGoodBytes, KB, 'perEmailGoodBytes'),
    'signature.perEmailHeavyKb': whole(SIGNATURE.perEmailHeavyBytes, KB, 'perEmailHeavyBytes'),
    'signature.maxWidthPx': formatCount(SIGNATURE.maxWidthPx),
    'signature.daysPerYear': formatCount(SIGNATURE.defaultDaysPerYear),
    'signature.pngColours': formatCount(SIGNATURE.pngColours),
    'signature.pngFewColours': formatCount(SIGNATURE.pngFewColours),
  };
}
