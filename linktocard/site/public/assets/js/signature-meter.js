// /tools/email-signature-generator: the size meter (characters, bytes, what a signature adds to each email
// and to a mailbox in a year, the size guide). Arithmetic only: no DOM, no network, no storage.
//
// Build spec section 4 and 7.2 (reports/email-signature-tool/spec.md). It measures the exact string the copy
// buttons deliver. Every threshold and estimate comes from the `limits` argument (the SIGNATURE object of
// src/config.ts); none is written here.

/** UTF-8 bytes of a string, as TextEncoder counts them (a lone surrogate counts as U+FFFD, 3 bytes). */
export function utf8Bytes(s) {
  const text = s == null ? '' : String(s);
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const unit = text.charCodeAt(i);
    if (unit < 0x80) bytes += 1;
    else if (unit < 0x800) bytes += 2;
    else if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i += 1;
      } else bytes += 3;
    } else bytes += 3;
  }
  return bytes;
}

/**
 * Bytes of a text in quoted-printable, the usual coding of the HTML and text parts of an email (4.1): exact
 * arithmetic on the UTF-8 bytes, "=XX" for "=", controls, bytes above 126 and white space before a line end, a
 * soft line break every 76 characters, and CR LF for each line break. An estimate on the page, because the mail
 * app chooses the coding. Copied from the reference implementation of the spec.
 */
export function qpBytes(s) {
  const bytes = new TextEncoder().encode(s == null ? '' : String(s));
  let total = 0;
  let line = 0;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === 10) { total += 2; line = 0; continue; }           // a line break is sent as CR LF
    if (b === 13) continue;
    const next = bytes[i + 1];
    const endOfLine = next === undefined || next === 10 || next === 13;
    const w = (b === 61 || (b < 32 && b !== 9) || b > 126 || ((b === 32 || b === 9) && endOfLine)) ? 3 : 1;
    if (line + w > 75) { total += 3; line = 0; }                 // soft line break "=" CR LF
    total += w; line += w;
  }
  return total;
}

/** Bytes of `n` file bytes in base64 as MIME carries them: lines of 76 characters, each ended by CR LF. */
export function base64WireBytes(n) {
  const encoded = 4 * Math.ceil(n / 3);
  return encoded + 2 * Math.ceil(encoded / 76);
}

/** The decoded byte count of a base64 data: URI (white space ignored), or null for anything else. */
export function dataUriBytes(uri) {
  if (typeof uri !== 'string') return null;
  const comma = uri.indexOf(',');
  if (comma === -1 || !/^data:[^,]*;base64$/i.test(uri.slice(0, comma).replace(/\s+/g, ''))) return null;
  const payload = uri.slice(comma + 1).replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(payload)) return null;
  const padding = payload.length - payload.replace(/=+$/, '').length;
  return Math.max(0, Math.floor((payload.length * 3) / 4) - padding);
}

const DATA_RUN = /data:[^"'<>]*/gi;
const DATA_IMAGE = /^data:image\/(png|jpeg|jpg|gif|bmp);base64,([A-Za-z0-9+/]+={0,2})$/i;

/** A data: picture URI in the form the sanitiser writes (control characters and spaces out, type lowercase), else null. */
function canonicalDataUri(raw) {
  const found = DATA_IMAGE.exec(raw.replace(/[\u0000-\u001f\u007f]/g, '').trim().replace(/ /g, ''));
  return found ? `data:image/${found[1].toLowerCase()};base64,${found[2]}` : null;
}

/** How SHRINK counts a picture by how it is referred to (4.1): inside each email, or the mail app decides. */
export function meterKind(sourceKind) {
  return sourceKind === 'data' || sourceKind === 'cid' || sourceKind === 'relative' ? 'embedded' : 'either';
}

const isBytes = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const KINDS = ['embedded', 'linked', 'either'];

/**
 * The measurement of 4.1. input: { html, text, dataUris, hiddenBytes, images: [{ bytes, kind }] }.
 * A data: picture is counted as a picture, not twice: every URI of `dataUris` is taken out of the HTML before its
 * quoted-printable size is worked out. A picture without bytes is counted in unmeasuredImages and left out of the
 * sums. With hidden Word or Outlook data (hiddenBytes above 0) the string is not what a mail app sends: comparable
 * is false and both per-email figures are null. `hiddenBytes` is returned too, for the findings (L30).
 */
export function measure(input, limits) {
  const given = input && typeof input === 'object' ? input : {};
  const html = typeof given.html === 'string' ? given.html : '';
  const text = typeof given.text === 'string' ? given.text : '';
  const uris = (Array.isArray(given.dataUris) ? given.dataUris : []).filter((uri) => typeof uri === 'string' && uri !== '');
  uris.sort((a, b) => b.length - a.length);
  let bare = html;
  for (const uri of uris) bare = bare.split(uri).join('');
  // A pasted source may spell the same URI differently (line breaks or spaces in the base64, `Data:Image/PNG;Base64`):
  // each data: run is put in the form the sanitiser writes and taken out too when that form is one of `dataUris`.
  if (uris.length > 0) {
    const wanted = new Set(uris);
    bare = bare.replace(DATA_RUN, (run) => {
      if (wanted.has(canonicalDataUri(run))) return '';
      const token = run.split(/\s/)[0];
      return wanted.has(canonicalDataUri(token)) ? run.slice(token.length) : run;
    });
  }
  const htmlWire = qpBytes(bare);
  const textWire = qpBytes(text);
  const base = htmlWire + textWire;

  const images = Array.isArray(given.images) ? given.images : [];
  let imageBytes = 0;
  let unmeasuredImages = 0;
  let picturesInside = 0;
  let picturesMaybe = 0;
  let anyEither = false;
  let anyEmbedded = false;
  for (const image of images) {
    // A kind the meter does not know is counted as 'either': both figures are shown, never "no storage".
    const kind = image && KINDS.indexOf(image.kind) !== -1 ? image.kind : 'either';
    if (kind === 'either') anyEither = true;
    if (kind === 'embedded') anyEmbedded = true;
    const bytes = image ? image.bytes : null;
    if (!isBytes(bytes)) {
      unmeasuredImages += 1;
      continue;
    }
    imageBytes += bytes;
    const wire = base64WireBytes(bytes) + limits.mimeHeaderBytes;
    if (kind === 'embedded') picturesInside += wire;
    else if (kind === 'either') picturesMaybe += wire;
  }
  const hiddenBytes = isBytes(given.hiddenBytes) ? given.hiddenBytes : 0;
  const comparable = hiddenBytes === 0;
  return {
    chars: html.length,
    htmlBytes: utf8Bytes(html),
    textBytes: utf8Bytes(text),
    htmlWire,
    textWire,
    imageBytes,
    unmeasuredImages,
    picturesInside,
    picturesMaybe,
    minPerEmail: comparable ? base + picturesInside : null,
    maxPerEmail: comparable ? base + picturesInside + picturesMaybe : null,
    mode: images.length === 0 ? 'none' : anyEither ? 'either' : anyEmbedded ? 'embedded' : 'linked',
    comparable,
    hiddenBytes,
  };
}

const within = (value, min, max) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

/** Bytes a year at the visitor's numbers; null unless all three are numbers inside the limits (null in, null out). */
export function perYear(perEmailBytes, emailsPerDay, daysPerYear, limits) {
  if (!isBytes(perEmailBytes) || !within(emailsPerDay, 1, limits.maxEmailsPerDay) || !within(daysPerYear, 1, limits.maxDaysPerYear)) return null;
  return perEmailBytes * emailsPerDay * daysPerYear;
}

/** The fraction of a mailbox of `mailboxGb` GB (1 GB = 1,024^3 bytes); null without the visitor's number. */
export function shareOfMailbox(bytes, mailboxGb, limits) {
  if (!isBytes(bytes) || !within(mailboxGb, 1, limits.maxMailboxGb)) return null;
  return bytes / (mailboxGb * 1024 * 1024 * 1024);
}

/** 'good' up to and including `good`, 'warn' up to and including `heavy`, 'heavy' above. */
export function band(value, good, heavy) {
  if (value <= good) return 'good';
  return value <= heavy ? 'warn' : 'heavy';
}

/**
 * The rows of the size guide that apply (4.3, 4.5), in its order: the HTML; one row per picture and one for all
 * pictures together; what pictures inside each email add (only when pictures may be inside, and only as a figure
 * when every picture is measured); the displayed width. A value that is not measured has value and band null, never
 * "good". extra: { widthPx: number | null, perImageBytes: Array<number | null>, iconBytes?: number }.
 * `iconBytes` is the sum of the icon, logo and flag pictures (spec-round2.md 1.15): it counts in "all pictures"
 * without a row of its own, and it makes the "all pictures" and per-email rows appear without another picture.
 */
export function budget(measurement, extra, limits) {
  const m = measurement && typeof measurement === 'object' ? measurement : {};
  const e = extra && typeof extra === 'object' ? extra : {};
  const chars = isBytes(m.chars) ? m.chars : 0;
  const rows = [{ id: 'html', index: null, value: chars, band: band(chars, limits.htmlGoodChars, limits.htmlHeavyChars) }];
  const pictures = Array.isArray(e.perImageBytes) ? e.perImageBytes : [];
  const iconBytes = isBytes(e.iconBytes) ? e.iconBytes : 0;
  pictures.forEach((bytes, index) => {
    const known = isBytes(bytes);
    rows.push({ id: 'image', index, value: known ? bytes : null, band: known ? band(bytes, limits.imageGoodBytes, limits.imageHeavyBytes) : null });
  });
  if (pictures.length > 0 || iconBytes > 0) {
    const total = pictures.every(isBytes) ? pictures.reduce((sum, bytes) => sum + bytes, iconBytes) : null;
    rows.push({ id: 'images', index: null, value: total, band: total === null ? null : band(total, limits.imagesGoodBytes, limits.imagesHeavyBytes) });
    if ((m.mode === 'embedded' || m.mode === 'either') && isBytes(m.maxPerEmail)) {
      const measured = total !== null && !(m.unmeasuredImages > 0);
      rows.push({ id: 'per-email', index: null, value: measured ? m.maxPerEmail : null, band: measured ? band(m.maxPerEmail, limits.perEmailGoodBytes, limits.perEmailHeavyBytes) : null });
    }
  }
  const width = typeof e.widthPx === 'number' && Number.isFinite(e.widthPx) && e.widthPx > 0 ? e.widthPx : null;
  rows.push({ id: 'width', index: null, value: width, band: width === null ? null : width <= limits.maxWidthPx ? 'good' : 'warn' });
  return rows;
}

const decimal = (value) => value.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** "N bytes" under 1,024; "N.N KB" under 1,048,576 (1 KB = 1,024 bytes); else "N.N MB". */
export function formatBytes(n) {
  const bytes = typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  if (bytes < 1024) return `${formatCount(bytes)} ${bytes === 1 ? 'byte' : 'bytes'}`;
  const kb = Math.round((bytes / 1024) * 10) / 10;
  if (bytes < 1024 * 1024 && kb < 1024) return `${decimal(kb)} KB`;
  return `${decimal(Math.round((bytes / (1024 * 1024)) * 10) / 10)} MB`;
}

/** A count with thousands separators, like the site's formatCount. */
export function formatCount(n) {
  return (typeof n === 'number' && Number.isFinite(n) ? n : 0).toLocaleString('en-US');
}

/**
 * A fraction as a number of percent, without the sign: the sentences write "%" themselves (W-M22, W-S61). Whole
 * numbers from 10, one decimal from 1, two significant digits below 1, never an exponent; '' for no number.
 */
export function formatPercent(fraction) {
  if (typeof fraction !== 'number' || !Number.isFinite(fraction)) return '';
  const percent = fraction * 100;
  const size = Math.abs(percent);
  if (size === 0) return '0';
  if (size >= 10) return percent.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (size >= 1) return percent.toLocaleString('en-US', { maximumFractionDigits: 1 });
  return percent.toLocaleString('en-US', { maximumSignificantDigits: 2 });
}
