// /tools/email-signature-generator: the pure core of the tool (clean and check what was typed, build the
// signature's HTML, its preview and its plain text, check the colours). No DOM, no network, no storage.
//
// Build spec sections 3 and 7.2 (reports/email-signature-tool/spec.md) and the round 2 to round 5 addenda
// (reports/email-signature-tool/spec-round2.md, spec-round3.md: LinkedIn's logo, the logo size slider, the network
// minimums, the dark-background choices, Telegram; spec-round4.md: LinkedIn's [in] square, one size for the whole logo
// row, one gap, the email-safe structure with one vertical spacing scale; spec-round5.md: no network minimum, every
// logo at the slider's size; the later wins where they differ). Every limit comes from the `limits`
// argument, the SIGNATURE object of src/config.ts that the page receives through the signature.raw.config token; the
// icon, logo and flag sizes come from ICON_DATA (signature-icon-data.js, generated from the same config); no limit is
// written here. The output holds what the visitor typed, plus, when the visitor adds them, the addresses of icon, logo
// and flag pictures on our domain (spec-round2.md 1.1), which name only the icon, its colour and size, or a country,
// and, unless the visitor unticks it, one last row: the small grey line "Made with Link To Card", a link to
// https://linktocard.com/ (MADE_WITH; the owner's go-ahead of 2026-12-18, spec-round6.md 2.14, which replaced the
// decision of 2026-12-16 that the output carry no line or link of ours). Round 6 part 2 (spec-round6.md 2.2):
// pictureLink turns a Google Drive or Dropbox share link into the picture's own address, by its text only; nothing is
// requested.
//
// What the builder writes is fixed by this file: tag names, attribute names and style values come from the
// fragments below, colours are checked against #rrggbb, fonts and sizes are chosen by id from fixed tables, and
// picture sizes are positive integers. Visitor text goes through escapeText, visitor values in attributes
// through escapeAttr, and every link address has passed safeUrl, emailAddress or telHref first, and a picture's
// address pictureLink.

import { ICON_DATA } from './signature-icon-data.js';

export const TEMPLATES = Object.freeze(['side', 'stacked', 'divider', 'bar', 'compact']);
export const MAIL_APPS = Object.freeze(['any', 'gmail', 'outlook-classic', 'outlook-new', 'outlook-mac', 'apple-mail', 'iphone', 'thunderbird']);

/**
 * The ten font stacks (spec-round2.md 1.9), by the id the form sends, in the order of the form. Each is written
 * inline on every text cell. Every stack but Helvetica's starts with a font Windows has, so that Outlook for Windows
 * (classic) does not fall back to Times New Roman; no web font, no font link.
 */
export const FONTS = Object.freeze({
  arial: 'Arial,Helvetica,sans-serif',
  helvetica: 'Helvetica,Arial,sans-serif',
  verdana: 'Verdana,Geneva,sans-serif',
  tahoma: 'Tahoma,Geneva,sans-serif',
  trebuchet: "'Trebuchet MS',Arial,sans-serif",
  georgia: "Georgia,'Times New Roman',serif",
  times: "'Times New Roman',Times,serif",
  courier: "'Courier New',Courier,monospace",
  segoe: "'Segoe UI',Arial,sans-serif",
  system: "'Segoe UI',system-ui,-apple-system,Roboto,Arial,sans-serif",
});

/** font-size and line-height in pixels (3.4). */
export const SIZES = Object.freeze({ small: Object.freeze([12, 16]), medium: Object.freeze([13, 18]), large: Object.freeze([14, 20]) });

/**
 * The one vertical scale of every layout (spec-round4.md 1.6), from the text size: the text's font and line height
 * (SIZES), the name's font (fs + 2) and line (line + 1: odd, so that the 15 px name flag sits on whole pixels), the gap V
 * between blocks (line / 2), and compact's name span line height (line - 4: keeps compact's first line exactly `line`).
 * Every line height minus the height of the picture centred on it is even.
 */
export const SPACING = Object.freeze({
  small: Object.freeze({ fs: 12, line: 16, nameFs: 14, nameLine: 17, block: 8, compactNameLine: 12 }),
  medium: Object.freeze({ fs: 13, line: 18, nameFs: 15, nameLine: 19, block: 9, compactNameLine: 14 }),
  large: Object.freeze({ fs: 14, line: 20, nameFs: 16, nameLine: 21, block: 10, compactNameLine: 16 }),
});
/** The gap between two rows of boxes: the boxes' own horizontal gap (round 2). */
export const BOX_ROW_GAP = 6;

export const ACCENTS = Object.freeze([
  Object.freeze({ id: 'blue', hex: '#2563eb' }),
  Object.freeze({ id: 'teal', hex: '#0f766e' }),
  Object.freeze({ id: 'green', hex: '#15803d' }),
  Object.freeze({ id: 'amber', hex: '#b45309' }),
  Object.freeze({ id: 'orange', hex: '#c2410c' }),
  Object.freeze({ id: 'violet', hex: '#7c3aed' }),
]);

const network = (id, name, hosts, logo) => Object.freeze({ id, name, hosts: Object.freeze(hosts), logo });

/**
 * The networks of the form, in the order their links are written (3.1, spec-round2.md 1.3), for an ICON_DATA-like object
 * (`logos.linkedinLogo` is the LinkedIn switch, spec-round3.md 1.1; its logo is the [in] square `li`, spec-round4.md 1.1); the website entry and the "other" link come after
 * them. `logo` is the glyph of the logo row, or null: that network is a word in the logo row (its rules restrict its
 * logo; LinkedIn while the switch is off). Turning one into a logo is this line plus a glyph in the icon catalogue.
 */
export function socialNetworks(iconData) {
  const linkedin = Boolean(iconData && iconData.logos && iconData.logos.linkedinLogo);
  return Object.freeze([
    network('linkedin', 'LinkedIn', ['linkedin.com'], linkedin ? 'li' : null),
    network('x', 'X', ['x.com', 'twitter.com'], 'x'),
    network('facebook', 'Facebook', ['facebook.com', 'fb.com'], 'facebook'),
    network('instagram', 'Instagram', ['instagram.com'], 'instagram'),
    network('youtube', 'YouTube', ['youtube.com', 'youtu.be'], null),
    network('github', 'GitHub', ['github.com'], 'github'),
    network('tiktok', 'TikTok', ['tiktok.com'], 'tiktok'),
    network('whatsapp', 'WhatsApp', ['wa.me', 'whatsapp.com'], 'whatsapp'),
    network('telegram', 'Telegram', ['t.me', 'telegram.me'], 'telegram'),
    network('pinterest', 'Pinterest', ['pinterest.com', 'pin.it', 'pinterest.ca', 'pinterest.co.uk', 'pinterest.com.au', 'pinterest.de', 'pinterest.fr', 'pinterest.es', 'pinterest.it', 'pinterest.jp', 'pinterest.com.mx'], 'pinterest'),
    network('snapchat', 'Snapchat', ['snapchat.com'], null),
    network('threads', 'Threads', ['threads.com', 'threads.net'], 'threads'),
    network('discord', 'Discord', ['discord.com', 'discord.gg'], null),
  ]);
}

/** The networks of this page (socialNetworks of the generated ICON_DATA). */
export const SOCIAL_NETWORKS = socialNetworks(ICON_DATA);

export const BOXES_PER_ROW = 3;
/** At most this many logos (or words) in one row of the logo row; a row also ends before it would be wider than
 * LOGO_ROW_MAX_PX. */
export const ICONS_PER_ROW = 7;
/** The widest a row of logos may be, in CSS px, with what stands beside it (the picture's column, the bar): a phone's
 * mail app shows about 343 px (a 375 px screen less 16 px on each side). So 6 logos to a row at 36 px with their gaps
 * (6 x 36 + 5 x 18 = 306 px), 7 at 30 (7 x 30 + 6 x 15 = 300 px), fewer next to a picture. */
const LOGO_ROW_MAX_PX = 343;
/** A word in the logo row (YouTube, Snapchat, Discord, Other's label, a logo the visitor shows as a word) is counted
 * 0.65 of the font size wide per character, more than Courier New's 0.6 (an estimate: a label in capitals can be wider). */
const WORD_EM = 0.65;
/** The choices for a logo that is hard to see on a dark background (spec-round3.md 1.3); the first is the default, and
 * anything else reads as it. */
export const LOGO_DARK_CHOICES = Object.freeze(['keep', 'white', 'word']);
/** The grey of "Grey" for icons and logos (the default colour of the smaller lines). */
export const ICON_GREY = '#767676';
/** Where icon and flag addresses point when the page's own origin is not one we serve the tool from. */
export const DEFAULT_ICON_BASE = 'https://linktocard.com';

/** The contact lines, in the order they are written (spec-round2.md 1.7), and their icon, word and short label. */
export const CONTACT_LINES = Object.freeze(['company', 'phone', 'mobile', 'whatsapp', 'fax', 'email', 'website', 'booking', 'address']);
export const CONTACT_GLYPHS = Object.freeze({ company: 'office', phone: 'phone', mobile: 'mobile', whatsapp: 'chat', fax: 'fax', email: 'email', website: 'web', booking: 'calendar', address: 'pin' });
/** W-I5: the alt text of each contact icon and the word before each line of the plain text. */
export const CONTACT_WORDS = Object.freeze({ company: 'Company', phone: 'Phone', mobile: 'Mobile', whatsapp: 'WhatsApp', fax: 'Fax', email: 'Email', website: 'Website', booking: 'Booking', address: 'Address' });
/** W-I6: the short labels (no letter for two lines; the company has none). */
export const CONTACT_LABELS = Object.freeze({ company: '', phone: 'T:', mobile: 'M:', whatsapp: 'WA:', fax: 'F:', email: 'E:', website: 'W:', booking: 'B:', address: 'A:' });
export const CONTACT_MARKS = Object.freeze(['none', 'labels', 'icons']);
export const ICON_COLOURS = Object.freeze(['brand', 'accent', 'grey', 'black', 'white', 'custom']);
/** The text sizes, in the order the contact icon sizes (contactIconPx) follow them (spec-round2.md 1.5). */
export const ICON_SIZES = Object.freeze(['small', 'medium', 'large']);
const WHATSAPP_SHOW = ['social', 'line', 'both'];
const NAME_WEIGHTS = ['bold', 'regular'];
const FLAG_PLACES = ['none', 'name', 'address'];

/** The words the signature holds where the visitor adds the picture in the mail app (wording W-B41). */
export const PICTURE_MARKER = '[Put your picture here]';
/**
 * The "Made with Link To Card" line (spec-round6.md 2.14): its words, its link (the site's address and nothing else: no
 * path, no query, no tracking; written as a browser and the HTML engine write https://linktocard.com, with its "/", as
 * every other address of the signature is, so that the HTML engine gives the signature back byte for byte) and its grey,
 * the default text colour of DEFAULT_OPTIONS. The signature's last row, below the disclaimer, in every layout, and the
 * plain text's last line, while `madeWith` is on (the default).
 */
export const MADE_WITH = Object.freeze({ text: 'Made with Link To Card', href: 'https://linktocard.com/', colour: '#666666' });

const ALL_MARKS = Object.freeze(Object.fromEntries(CONTACT_LINES.map((line) => [line, true])));

const glyphOf = (id) => (typeof id === 'string' && Object.prototype.hasOwnProperty.call(ICON_DATA.glyphs, id) ? ICON_DATA.glyphs[id] : null);
/** Every network drawn as a logo (`logo_dark_<id>`), in field order (spec-round3.md 3.5). */
const LOGO_NETWORKS = SOCIAL_NETWORKS.filter((n) => n.logo).map((n) => n.id);

/** Each network's choice from `given`, as `allowed(id, value)` accepts it; anything else is `choices[0]`. */
function choicesOf(given, ids, choices, allowed) {
  const source = given && typeof given === 'object' ? given : {};
  const out = {};
  for (const id of ids) {
    const value = Object.prototype.hasOwnProperty.call(source, id) ? source[id] : undefined;
    out[id] = choices.indexOf(value) !== -1 && allowed(id, value) ? value : choices[0];
  }
  return Object.freeze(out);
}
/** logoDark: 'keep', 'white' or 'word' per network with a logo; anything else, and 'white' for a network without a white
 * version, 'keep'. */
const logoDarkOf = (given) => choicesOf(given, LOGO_NETWORKS, LOGO_DARK_CHOICES, (id, value) => value !== 'white' || whiteVersion(SOCIAL_NETWORKS.find((n) => n.id === id).logo) !== null);

/**
 * Every option at its default. `logoPx` is the logo size slider (spec-round3.md 1.2; every logo is drawn at it since
 * round 5, spec-round5.md 1.1); `logoDark` the choice of 1.3 per network; `iconContrastMin` the 3:1 of the dark check
 * (1.3): normalizeFields copies SIGNATURE.iconContrastMin into it, and without it no logo is checked or changed for a
 * dark background.
 */
export const DEFAULT_OPTIONS = Object.freeze({
  template: 'side', font: 'arial', nameFont: 'same', nameWeight: 'bold', size: 'medium', accent: '#2563eb', text: '#666666', muted: '#767676',
  socialStyle: 'text', logoPx: ICON_DATA.logos.defaultPx, logoDark: logoDarkOf(null), iconContrastMin: null,
  iconColour: 'brand', iconHex: '#2563eb', contactMarks: 'none', marks: ALL_MARKS, whatsappShow: 'social', iconBase: DEFAULT_ICON_BASE,
  madeWith: true,
});

/** "Fill in an example": fictional values, keyed by the form's name attributes. */
export const EXAMPLE_FIELDS = Object.freeze({
  name: 'Alex Example',
  title: 'Sales Manager',
  company: 'Example Co',
  phone: '+1 555 0100',
  email: 'alex@example.com',
  website: 'example.com',
});

/** The two backgrounds of the preview's switch (3.8), against which the colours are checked. */
const LIGHT_BACKGROUND = '#ffffff';
const DARK_BACKGROUND = '#121212';
const HEX = /^#[0-9a-f]{6}$/i;
const SOCIAL_STYLES = ['text', 'boxes', 'icons'];

/** The CSS sizes of the pictures, smallest first, as the generated data module has them (spec-round2.md 1.5); the logo
 * sizes come from the slider (ICON_DATA.logos, spec-round3.md 1.2). */
const sizesOf = (bytes) => Object.keys(bytes).map(Number).sort((a, b) => a - b);
const CONTACT_PX = sizesOf(ICON_DATA.glyphs.phone.bytes);
const FLAG_PX = sizesOf(ICON_DATA.flags[Object.keys(ICON_DATA.flags)[0]].bytes);

// ---------------------------------------------------------------------------------------------------------------
// Text

/** Characters cleanText removes: C0 controls but tab and line breaks, DEL, zero-width space, word joiner, byte-order
 * mark, and the bidi embeddings, overrides and isolates. U+200C to U+200F (joiners and direction marks) are kept. */
const INVISIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B\u2060\uFEFF\u202A-\u202E\u2066-\u2069]/g;

const isHigh = (unit) => unit >= 0xd800 && unit <= 0xdbff;
const isLow = (unit) => unit >= 0xdc00 && unit <= 0xdfff;

/** Every lone surrogate replaced with U+FFFD, by a loop over the code units (no lookbehind, no toWellFormed). */
function wellFormed(text) {
  let out = '';
  let start = 0;
  let changed = false;
  for (let i = 0; i < text.length; i += 1) {
    const unit = text.charCodeAt(i);
    if (isHigh(unit) && isLow(text.charCodeAt(i + 1))) {
      i += 1;
    } else if (isHigh(unit) || isLow(unit)) {
      out += text.slice(start, i) + '\uFFFD';
      start = i + 1;
      changed = true;
    }
  }
  return changed ? out + text.slice(start) : text;
}

/** The number of code points of a well-formed string. */
function codePoints(text) {
  let count = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (isHigh(text.charCodeAt(i)) && isLow(text.charCodeAt(i + 1))) i += 1;
    count += 1;
  }
  return count;
}

/** The first `max` code points, never ending inside a surrogate pair; the whole string without a finite max. */
function cut(text, max) {
  if (!(max >= 0) || text.length <= max) return text;
  let count = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (count >= max) return text.slice(0, i);
    if (isHigh(text.charCodeAt(i)) && isLow(text.charCodeAt(i + 1))) i += 1;
    count += 1;
  }
  return text;
}

/**
 * A typed value made safe to show (3.9): lone surrogates become U+FFFD, U+2028 and U+2029 line breaks, invisible
 * and direction-override characters are removed, line breaks are made "\n"; then white space is collapsed (on one
 * line: every run becomes one space; multiline: spaces and tabs collapse, at most two line breaks stay in a row),
 * the result is trimmed and cut to `max` code points. null and undefined give ''.
 */
export function cleanText(value, max, multiline = false) {
  let text = wellFormed(value == null ? '' : String(value));
  text = text.replace(/[\u2028\u2029]/g, '\n').replace(INVISIBLE, '').replace(/\r\n?/g, '\n');
  text = multiline ? text.replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n') : text.replace(/\s+/g, ' ');
  return cut(text.trim(), max).trim();
}

/**
 * The separators a typed part may already end or start with: comma and semicolon, Arabic (U+060C, U+061B), full width
 * (U+FF0C, U+FF1B), the ideographic comma (U+3001), its halfwidth form (U+FF64) and the small forms (U+FE50, U+FE51,
 * U+FE54).
 */
const SEPARATOR = '[,;\\u060C\\u061B\\uFF0C\\uFF1B\\u3001\\uFF64\\uFE50\\uFE51\\uFE54]';
// White space around a separator at a part's end or start counts as part of it: cleanText trims only ASCII spaces at a
// line break, so a no-break, thin or ideographic space (U+00A0, U+2009, U+3000: all \s) can follow a typed comma.
const ENDS_WITH_SEPARATOR = new RegExp(`${SEPARATOR}\\s*$`);
const STARTS_WITH_SEPARATOR = new RegExp(`^\\s*${SEPARATOR}`);
const LEADING_SEPARATORS = new RegExp(`^(?:${SEPARATOR}|\\s)+`);
const TRAILING_SPACE = /\s+$/;
const LEADING_SPACE = /^\s+/;

/**
 * Typed parts joined with ", " (spec-round6.md 1.1): empty parts are skipped; a part that already ends with a separator
 * (white space after it is dropped) is followed by a space only; a next part that starts with one (white space before
 * it is dropped) is joined without the comma (both: the next part's leading separators and spaces are dropped). So no
 * separator is ever doubled, and a part without one at its ends is joined exactly as before. The parts arrive trimmed
 * (cleanText).
 */
export function joinParts(parts) {
  let out = '';
  for (const part of parts) {
    let next = typeof part === 'string' ? part : '';
    if (next === '') continue;
    if (out === '') {
      out = next;
      continue;
    }
    const ends = ENDS_WITH_SEPARATOR.test(out);
    const starts = STARTS_WITH_SEPARATOR.test(next);
    if (ends && starts) {
      next = next.replace(LEADING_SEPARATORS, '');
      if (next !== '') out = out.replace(TRAILING_SPACE, '') + ' ' + next;
    } else if (ends) out = out.replace(TRAILING_SPACE, '') + ' ' + next;
    else if (starts) out += next.replace(LEADING_SPACE, '');
    else out += ', ' + next;
  }
  return out;
}

export function escapeText(s) {
  return (s == null ? '' : String(s)).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\u00A0/g, '&nbsp;');
}

export function escapeAttr(s) {
  return escapeText(s).replace(/"/g, '&quot;');
}

// ---------------------------------------------------------------------------------------------------------------
// Addresses

/**
 * "https://" put in front of an address typed without a scheme (3.9): "example.com", "linkedin.com/in/alex" and
 * "example.com:8080/x" become https addresses. A value with another scheme, one that starts with "/" and one with a
 * backslash stay as they are, so that safeUrl refuses them.
 */
export function withScheme(value) {
  const text = cleanText(value);
  if (text === '') return '';
  if (text.charAt(0) === '/' || text.indexOf('\\') !== -1) return text;
  if (/^https?:\/\//i.test(text)) return text;
  if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(text)) return text;
  return 'https://' + text;
}

/**
 * The browser's own normal form of an http or https address (only https with `{ https: true }`), or null: control
 * characters are removed, a backslash, credentials, an empty host, another scheme and an address longer than
 * limits.maxUrlChars are refused. What is returned is url.href, never the typed string.
 */
export function safeUrl(value, options = { https: false }, limits) {
  const text = String(value == null ? '' : value).replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (text === '' || text.indexOf('\\') !== -1 || text.length > limits.maxUrlChars) return null;
  let url;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  const httpsOnly = Boolean(options && options.https);
  if (url.protocol !== 'https:' && (httpsOnly || url.protocol !== 'http:')) return null;
  if (!url.hostname || url.username || url.password) return null;
  return url.href.length > limits.maxUrlChars ? null : url.href;
}

const EMAIL = /^[^\s@<>"(),:;[\]\\?#&%/]+@[^\s@<>"(),:;[\]\\?#&%/]+\.[^\s@<>"(),:;[\]\\?#&%/]+$/;

/** { text, href } of a plain email address, or null: no query, no second "@", nothing that is not an address. */
export function emailAddress(value, limits) {
  const text = cleanText(value);
  if (text === '' || codePoints(text) > limits.maxEmailChars || !EMAIL.test(text)) return null;
  const at = text.indexOf('@');
  try {
    return { text, href: 'mailto:' + encodeURIComponent(text.slice(0, at)) + '@' + encodeURIComponent(text.slice(at + 1)) };
  } catch {
    return null;
  }
}

/** "tel:" and the digits of a plain phone number, or null for one with letters, an extension or "(0)". */
export function telHref(value, limits) {
  const text = cleanText(value);
  if (!/^\+?[\d\s()./-]+$/.test(text) || text.indexOf('(0)') !== -1) return null;
  const digits = text.replace(/\D/g, '');
  if (digits.length < limits.telMinDigits || digits.length > limits.telMaxDigits) return null;
  return 'tel:' + (text.charAt(0) === '+' ? '+' : '') + digits;
}

/** One "xn--" label of a host back in its own letters (RFC 3492); throws on a label that is not valid Punycode. */
function punycodeLabel(encoded) {
  const base = 36;
  const tMin = 1;
  const tMax = 26;
  let n = 128;
  let i = 0;
  let bias = 72;
  const delimiter = encoded.lastIndexOf('-');
  const output = delimiter > 0 ? Array.from(encoded.slice(0, delimiter)) : [];
  let at = delimiter > 0 ? delimiter + 1 : 0;
  while (at < encoded.length) {
    const old = i;
    let w = 1;
    for (let k = base; ; k += base) {
      if (at >= encoded.length) throw new RangeError('punycode');
      const c = encoded.charCodeAt(at++);
      const digit = c >= 48 && c < 58 ? c - 22 : c >= 65 && c < 91 ? c - 65 : c >= 97 && c < 123 ? c - 97 : base;
      if (digit >= base) throw new RangeError('punycode');
      i += digit * w;
      const t = k <= bias ? tMin : k >= bias + tMax ? tMax : k - bias;
      if (digit < t) break;
      w *= base - t;
    }
    const length = output.length + 1;
    let delta = old === 0 ? Math.floor((i - old) / 700) : (i - old) >> 1;
    delta += Math.floor(delta / length);
    let k = 0;
    while (delta > ((base - tMin) * tMax) >> 1) {
      delta = Math.floor(delta / (base - tMin));
      k += base;
    }
    bias = Math.floor(k + ((base - tMin + 1) * delta) / (delta + 38));
    n += Math.floor(i / length);
    i %= length;
    if (n > 0x10ffff) throw new RangeError('punycode');
    output.splice(i, 0, String.fromCodePoint(n));
    i += 1;
  }
  return output.join('');
}

/** A host as people write it: every "xn--" label in its own letters (the URL keeps the encoded form). */
function readableHost(host) {
  try {
    return host
      .split('.')
      .map((label) => (/^xn--/i.test(label) ? punycodeLabel(label.slice(4)) : label))
      .join('.');
  } catch {
    return host;
  }
}

/** A path with its %-escapes read, unless that would show a space, a control character or a broken escape. */
function readablePath(path) {
  try {
    const decoded = decodeURI(path);
    return /[\s\u0000-\u001f\u007f-\u009f]/.test(decoded) ? path : decoded;
  } catch {
    return path;
  }
}

/**
 * The host and path of an address, without the scheme and without a final "/" (the website link's words); an
 * international host and path are shown in their own letters, not as "xn--" and %-escapes.
 */
export function websiteLabel(href) {
  const text = href == null ? '' : String(href);
  try {
    const url = new URL(text);
    const port = url.port ? `:${url.port}` : '';
    return (readableHost(url.hostname) + port + readablePath(url.pathname)).replace(/\/$/, '');
  } catch {
    return text.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/\/$/, '');
  }
}

/** Whether the address's host is one of the network's hosts or ends with a dot and one of them (3.1). */
export function socialHostOk(id, href) {
  const network = SOCIAL_NETWORKS.find((item) => item.id === id);
  if (!network) return false;
  let host;
  try {
    host = new URL(String(href)).hostname.toLowerCase();
  } catch {
    return false;
  }
  return network.hosts.some((name) => host === name || host.endsWith('.' + name));
}

/**
 * A WhatsApp number typed as a phone number, as its wa.me address (spec-round2.md 1.7): "+1 555 0101" and
 * "001 555 0101" become "https://wa.me/15550101". The number needs its country code ("+" or "00" first), holds only
 * digits, spaces and ( ) . / -, has no "(0)", and has telMinDigits to telMaxDigits digits after the "+" or "00".
 */
export function whatsappHref(value, limits) {
  const text = cleanText(value);
  if (!/^(?:\+|00)[\d\s()./-]+$/.test(text) || text.indexOf('(0)') !== -1) return null;
  const digits = text.replace(/^00/, '').replace(/\D/g, '');
  if (digits.length < limits.telMinDigits || digits.length > limits.telMaxDigits) return null;
  return 'https://wa.me/' + digits;
}

/**
 * Whether a text is a Telegram username by the owner's rule (spec-round3.md 1.5): 5 to 32 characters, each an ASCII
 * letter, a digit or "_", and not ending with "_". No other rule is applied ("starts with a letter" is unconfirmed).
 */
export function telegramName(text) {
  return typeof text === 'string' && /^[A-Za-z0-9_]{5,32}$/.test(text) && text.charAt(text.length - 1) !== '_';
}

/** A Telegram username, typed with or without "@", as its t.me address; null when it is not a username (telegramName). */
export function telegramHref(value) {
  const text = cleanText(value).replace(/^@/, '');
  return telegramName(text) ? 'https://t.me/' + text : null;
}

/**
 * Whether a Telegram address is acceptable (spec-round3.md 1.5): on t.me or telegram.me (or www. of them), a path of one
 * segment (a final "/" allowed) that does not start with "+" is a profile, and that segment must be a username; every
 * other path (an invite link /+..., /joinchat/..., /s/<name>, a post /<name>/<n>) is not checked here. A path with an
 * empty segment ("t.me//name") is refused. Telegram's username subdomain (<name>.t.me, <name>.telegram.me) must be a
 * username too (TEL-2). Other hosts are not checked here (socialHostOk refuses them).
 */
function telegramProfileOk(href) {
  let url;
  try {
    url = new URL(href);
  } catch {
    return true;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const sub = /^(.+)\.(?:t\.me|telegram\.me)$/.exec(host);
  if (host !== 't.me' && host !== 'telegram.me' && !sub) return true;
  if (url.pathname.indexOf('//') !== -1) return false;
  if (sub) return telegramName(sub[1]);
  const found = /^\/([^/]+)\/?$/.exec(url.pathname);
  if (!found || found[1].charAt(0) === '+') return true;
  return telegramName(found[1]);
}

/**
 * Whether a value typed into the Telegram box is read as a username rather than an address (spec-round3.md 1.5, TEL-1):
 * one that starts with "@", and one without "/" or ":" that is not on Telegram's own hosts ("alex.smith", "aléx_x").
 * Such a value becomes a t.me address or gets the Telegram message (bad-telegram), never a generic address error.
 */
function telegramTyped(value) {
  if (value.charAt(0) === '@') return true;
  if (/[/:]/.test(value)) return false;
  return !ADDRESS_SIGN.test(value) || !socialHostOk('telegram', withScheme(value));
}

// ---------------------------------------------------------------------------------------------------------------
// Icon, logo and flag pictures (spec-round2.md 1.1, 2.1)

/** The file names of src/signature/icon-catalog.ts ICON_FILE_PATTERN (the glyph id is 1 to 16 characters: X's is "x"). */
const ICON_PATH = /^\/i\/([a-z0-9]+)\/([a-z][a-z0-9]{0,15})-([0-9a-f]{6})-([0-9]{2})\.png$/;
const FLAG_PATH = /^\/assets\/signature-flags\/([a-z0-9]+)\/([a-z]{2}(?:-[a-z]{2})?)-([0-9]{2})\.png$/;

const flagOf = (cc) => (typeof cc === 'string' && Object.prototype.hasOwnProperty.call(ICON_DATA.flags, cc) ? ICON_DATA.flags[cc] : null);
const bare = (hex) => String(hex == null ? '' : hex).replace(/^#/, '').toLowerCase();

/** Whether the icon route hands out this glyph in this colour ('rrggbb'): any colour, its brand or a variant. */
function colourAllowed(glyph, hex) {
  return glyph.anyColour || hex === glyph.brand || Object.keys(glyph.variants).some((key) => glyph.variants[key] === hex);
}

/** Whether the icon route serves this glyph at all: LinkedIn's three only while the LinkedIn switch is on
 * (spec-round3.md 1.1, the route's glyphServed). */
const served = (glyph) => glyph.network !== 'linkedin' || Boolean(ICON_DATA.logos.linkedinLogo);

/** ICONSRC of 2.1: `{base}/i/{set}/{glyph}-{rrggbb}-{px}.png` (set s2 since round 4); the hex with or without "#", written in lower case without it. */
export function iconSrc(base, glyph, hex, px) {
  return `${base}/i/${ICON_DATA.iconSet}/${glyph}-${bare(hex)}-${px}.png`;
}

/** FLAGSRC of 2.1: `{base}/assets/signature-flags/v1/{cc}-{width}.png`. */
export function flagSrc(base, cc, width) {
  return `${base}/assets/signature-flags/${ICON_DATA.flagSet}/${cc}-${width}.png`;
}

/**
 * The origin the signature's pictures point at: the page's own origin when it is https:// + host (+ port), or
 * http://localhost or http://127.0.0.1 (+ port) for `npm run dev`; DEFAULT_ICON_BASE otherwise.
 */
export function iconBase(origin) {
  const text = typeof origin === 'string' ? origin.trim().toLowerCase() : '';
  if (/^https:\/\/[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*(?::\d{1,5})?$/.test(text)) return text;
  if (/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/.test(text)) return text;
  return DEFAULT_ICON_BASE;
}

/**
 * One of our icon or flag pictures, recognised by its host (one of `hosts`, compared with the URL's host and port)
 * and its path, with the exact bytes of its file; null for any other address. The query string is ignored, as the
 * icon route ignores it. An icon in a colour the route does not hand out for that glyph is not ours (it does not load).
 */
export function ourPicture(src, hosts) {
  let url;
  try {
    url = new URL(String(src));
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const allowed = (Array.isArray(hosts) ? hosts : []).map((host) => String(host).toLowerCase());
  if (allowed.indexOf(url.host.toLowerCase()) === -1) return null;
  const icon = ICON_PATH.exec(url.pathname);
  if (icon && icon[1] === ICON_DATA.iconSet) {
    const glyph = glyphOf(icon[2]);
    const px = Number(icon[4]);
    if (!glyph || !served(glyph) || !Object.prototype.hasOwnProperty.call(glyph.bytes, px) || !colourAllowed(glyph, icon[3])) return null;
    return { type: 'icon', glyph: icon[2], hex: icon[3], px, bytes: glyph.bytes[px] };
  }
  const flag = FLAG_PATH.exec(url.pathname);
  if (flag && flag[1] === ICON_DATA.flagSet) {
    const entry = flagOf(flag[2]);
    const width = Number(flag[3]);
    if (!entry || !Object.prototype.hasOwnProperty.call(entry.bytes, width)) return null;
    return { type: 'flag', cc: flag[2], width, bytes: entry.bytes[width] };
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// Picture links (spec-round6.md 2.2)

/** A Google Drive file id: Drive's characters, 20 to 100 of them (older ids have 28 characters, current ones 33, Docs 44). */
const DRIVE_ID = /^[A-Za-z0-9_-]{20,100}$/;
/** A resource key (Drive's 2021 link security update): the same characters, 1 to 100 of them. */
const DRIVE_KEY = /^[A-Za-z0-9_-]{1,100}$/;

/**
 * THE address a Google Drive file becomes in a signature (spec-round6.md 2.2, 2.7). This is the one place to change it
 * after the lead's live tests (research/picture-links.md section 8, T1 to T10): for example to
 * 'https://drive.google.com/thumbnail?id=' + id + '&sz=w1000' (+ '&resourcekey=' + key), or with a size suffix
 * ('=w1000' after the id). Every such form is one pictureLink reads back, so the output stays idempotent; then update
 * the "direct" values of tests/node/fixtures/signature/picture-links.json. Never 'uc?export=view' (broken since 2024).
 * The resource key is kept: PENDING THE LEAD'S LIVE TEST T7.
 */
function driveAddress(id, resourceKey) {
  return 'https://lh3.googleusercontent.com/d/' + id + (resourceKey ? '?resourcekey=' + resourceKey : '');
}

const hostIs = (url, ...names) => names.indexOf(url.hostname) !== -1;
/** The host is `domain` or one of its subdomains. */
const hostUnder = (url, domain) => url.hostname === domain || url.hostname.endsWith('.' + domain);
const refusedLink = (service, reason) => ({ kind: 'refused', service, reason });
/** A Drive file from its id (null when there is none) and the link's resourcekey parameter. */
function driveFile(id, params) {
  if (typeof id !== 'string' || !DRIVE_ID.test(id)) return refusedLink('drive', 'not-file');
  const key = params.get('resourcekey');
  return { kind: 'drive', direct: driveAddress(id, key && DRIVE_KEY.test(key) ? key : '') };
}

/**
 * A picture's https address as safeUrl returns it, read by its text only (spec-round6.md 2.2):
 * - { kind: 'drive', direct }: a Google Drive file link, as driveAddress gives it;
 * - { kind: 'dropbox', direct }: a Dropbox file link, on www.dropbox.com with raw=1, dl removed, every other parameter
 *   kept in its order, no fragment;
 * - { kind: 'refused', service, reason }: a link no mail app can show as a picture. service: 'drive', 'dropbox',
 *   'onedrive', 'sharepoint', 'photos', 'icloud' or 'box'; reason: 'unusable' (the service's share links are pages),
 *   'folder' (a Drive or Dropbox folder), 'not-file' (a Drive address that names no picture file) or 'not-share' (a
 *   Dropbox address that is not a share link: a page of its website, or the short-lived address a link redirects to);
 * - { kind: 'other', direct }: any other address, `direct` the same string, unchanged.
 * Idempotent: pictureLink(r.direct) gives r again for every kind but 'refused'. Nothing is requested.
 */
export function pictureLink(href) {
  const text = href == null ? '' : String(href);
  let url;
  try {
    url = new URL(text);
  } catch {
    return { kind: 'other', direct: text };
  }
  if (url.protocol !== 'https:') return { kind: 'other', direct: text };
  const path = url.pathname;
  const params = url.searchParams;
  // Services whose share links open a page, never the picture (research 3 and 5; iCloud Drive and Box: 2.7).
  if (hostIs(url, '1drv.ms', 'onedrive.live.com') || hostUnder(url, 'onedrive.com')) return refusedLink('onedrive', 'unusable');
  if (hostUnder(url, 'sharepoint.com')) return refusedLink('sharepoint', 'unusable');
  if (hostIs(url, 'photos.app.goo.gl', 'photos.google.com') || (hostIs(url, 'goo.gl') && /^\/photos\//.test(path))) return refusedLink('photos', 'unusable');
  if (hostIs(url, 'www.icloud.com', 'icloud.com') && /^\/iclouddrive\//.test(path)) return refusedLink('icloud', 'unusable');
  if (hostUnder(url, 'box.com') && /^\/s\//.test(path)) return refusedLink('box', 'unusable');
  // Google Drive (research 2.1): an older Workspace prefix /a/<domain> and an account prefix /u/<n> are skipped.
  if (hostIs(url, 'drive.google.com', 'docs.google.com')) {
    const rest = /^(?:\/a\/[^/]+)?(?:\/u\/\d+)?(\/.*)$/.exec(path)[1];
    const docs = url.hostname === 'docs.google.com';
    if (docs && /^\/(?:document|spreadsheets|presentation|forms)(?:\/|$)/.test(rest)) {
      // A Docs, Sheets, Slides or Forms file is not a picture; a chart published as a picture, or a slide exported as one
      // (export/png, export/jpeg, export/svg), is one (kept).
      return /\/(?:pubchart|export\/(?:png|jpeg|svg))$/.test(rest) ? { kind: 'other', direct: text } : refusedLink('drive', 'not-file');
    }
    if (/\/folders(?:\/|$)/.test(rest) || /^\/(?:folderview|embeddedfolderview)\/?$/.test(rest)) return refusedLink('drive', 'folder');
    const file = /^\/file\/(?:u\/\d+\/)?d\/([^/]+)/.exec(rest);
    if (file) return driveFile(file[1], params);
    if (/^\/(?:open|uc|thumbnail)\/?$/.test(rest)) return driveFile(params.get('id'), params);
    // Any other page of drive.google.com names no file; docs.google.com's other addresses (a published drawing ...) are kept.
    return docs ? { kind: 'other', direct: text } : refusedLink('drive', 'not-file');
  }
  if (hostIs(url, 'drive.usercontent.google.com')) return driveFile(params.get('id'), params);
  if (hostIs(url, 'lh3.googleusercontent.com') && /^\/d\//.test(path)) {
    // Already converted, with or without a size suffix (=w600, =w600-h200, =s200); other lh3 paths are kept.
    const found = /^\/d\/([^/=]+)(?:=[^/]*)?\/?$/.exec(path);
    return driveFile(found ? found[1] : null, params);
  }
  // Dropbox (research 4): file links /s/<key>/<name> and /scl/fi/<id>/<name>; folder links /scl/fo/ and /sh/.
  if (hostIs(url, 'www.dropbox.com', 'dropbox.com')) {
    if (/^\/(?:scl\/fo|sh)(?:\/|$)/.test(path)) return refusedLink('dropbox', 'folder');
    if (/^\/(?:s|scl\/fi)\/[^/]+\/[^/]+$/.test(path)) {
      const kept = url.search.slice(1).split('&').filter((pair) => {
        const name = pair.split('=')[0];
        return pair !== '' && name !== 'dl' && name !== 'raw';
      });
      kept.push('raw=1');
      return { kind: 'dropbox', direct: 'https://www.dropbox.com' + path + '?' + kept.join('&') };
    }
    // Round 6 decision 5 (spec-round6.md 2.13): any other page of Dropbox's website (/home/, /preview/, /work/ ...) is
    // not a share link. A path under /s/ or /scl/fi/ that is not a whole file link is kept as typed, as before.
    if (!/^\/(?:s|scl\/fi)\//.test(path)) return refusedLink('dropbox', 'not-share');
  }
  // The short-lived address a Dropbox link redirects to (/cd/0/inline/..., /cd/0/get/...): a new host and token on every
  // request (research/picture-links-live.md section 3). dl.dropboxusercontent.com itself serves the picture: kept.
  if (/^uc[a-z0-9]+\.dl\.dropboxusercontent\.com$/.test(url.hostname)) return refusedLink('dropbox', 'not-share');
  return { kind: 'other', direct: text };
}

/**
 * The country of a phone number from its calling code (spec-round2.md 1.8): the digits after a leading "+" or "00";
 * the longest prefix of 1 to 3 digits that is a calling code wins (the codes are prefix-free). `countries` has more
 * than one entry for a shared code (+1, +7, +44 ...): the visitor chooses. null without "+" or "00", or for a code
 * that is no country's (+800 ...). Area codes are never used.
 */
export function detectCountry(number) {
  const text = cleanText(number);
  const found = /^(?:\+|00)\s*(\d[\d\s()./-]*)$/.exec(text);
  if (!found) return null;
  const digits = found[1].replace(/\D/g, '');
  for (let length = Math.min(3, digits.length); length >= 1; length -= 1) {
    const code = digits.slice(0, length);
    if (Object.prototype.hasOwnProperty.call(ICON_DATA.callingCodes, code)) return { code, countries: [...ICON_DATA.callingCodes[code]] };
  }
  return null;
}

/** Every flag's country, in the order of the picker (English names, sorted). */
export function flagCountries() {
  return Object.keys(ICON_DATA.flags).map((cc) => ({ cc, name: ICON_DATA.flags[cc].name }));
}

// ---------------------------------------------------------------------------------------------------------------
// The picture's delivery (3.7) and how the meter counts it (4.1)

const knownApp = (mailApp) => (MAIL_APPS.indexOf(mailApp) === -1 ? 'any' : mailApp);

/** The picture choices a mail app offers, its default, and its two switches; an unknown mail app counts as 'any'. */
export function deliveryChoices(mailApp, limits) {
  const app = knownApp(mailApp);
  const mailapp = limits.mailAppPictureApps.indexOf(app) !== -1;
  const inline = limits.inlinePictureApps.indexOf(app) !== -1;
  const offered = [];
  if (mailapp) offered.push('mailapp');
  offered.push('hosted');
  if (inline) offered.push('inline');
  return { offered, fallback: mailapp ? 'mailapp' : inline ? 'inline' : 'hosted', scale2Offered: app !== 'outlook-classic', copyRendered: !inline };
}

/** 'embedded' (inside each email), 'linked' (stays a link) or 'either' (the mail app decides): the table of 4.1. */
export function pictureKind(delivery, mailApp, limits) {
  if (delivery === 'inline') return 'embedded';
  if (delivery === 'hosted' && limits.keepsLinkedPictures.indexOf(knownApp(mailApp)) !== -1) return 'linked';
  return 'either';
}


// ---------------------------------------------------------------------------------------------------------------
// The form

const has = (object, key) => typeof key === 'string' && Object.prototype.hasOwnProperty.call(object, key);
const oneOf = (value, list, fallback) => (list.indexOf(value) === -1 ? fallback : value);
const hexOr = (value, fallback) => (typeof value === 'string' && HEX.test(value) ? value.toLowerCase() : fallback);

/** Options with every value checked: an unknown id or a colour that is not #rrggbb falls back to the default. */
function settings(options) {
  const o = options && typeof options === 'object' ? options : {};
  const accent = hexOr(o.accent, DEFAULT_OPTIONS.accent);
  const given = o.marks && typeof o.marks === 'object' ? o.marks : {};
  const marks = {};
  for (const line of CONTACT_LINES) marks[line] = !(has(given, line) && given[line] === false);
  return {
    template: oneOf(o.template, TEMPLATES, DEFAULT_OPTIONS.template),
    font: has(FONTS, o.font) ? o.font : DEFAULT_OPTIONS.font,
    nameFont: has(FONTS, o.nameFont) ? o.nameFont : DEFAULT_OPTIONS.nameFont,
    nameWeight: oneOf(o.nameWeight, NAME_WEIGHTS, DEFAULT_OPTIONS.nameWeight),
    size: has(SIZES, o.size) ? o.size : DEFAULT_OPTIONS.size,
    accent,
    text: hexOr(o.text, DEFAULT_OPTIONS.text),
    muted: hexOr(o.muted, DEFAULT_OPTIONS.muted),
    socialStyle: oneOf(o.socialStyle, SOCIAL_STYLES, DEFAULT_OPTIONS.socialStyle),
    logoPx: clampInt(o.logoPx, ICON_DATA.logos.minPx, ICON_DATA.logos.maxPx, ICON_DATA.logos.defaultPx),
    logoDark: logoDarkOf(o.logoDark),
    iconContrastMin: typeof o.iconContrastMin === 'number' && Number.isFinite(o.iconContrastMin) && o.iconContrastMin > 0 ? o.iconContrastMin : null,
    iconColour: oneOf(o.iconColour, ICON_COLOURS, DEFAULT_OPTIONS.iconColour),
    iconHex: hexOr(o.iconHex, accent),
    contactMarks: oneOf(o.contactMarks, CONTACT_MARKS, DEFAULT_OPTIONS.contactMarks),
    marks,
    whatsappShow: oneOf(o.whatsappShow, WHATSAPP_SHOW, DEFAULT_OPTIONS.whatsappShow),
    iconBase: iconBase(o.iconBase),
    // The "Made with Link To Card" line (spec-round6.md 2.14): on unless it is false, so options without it have it.
    madeWith: o.madeWith !== false,
  };
}

/** A whole number between min and max; `fallback` when the value is not a number (numeric strings are read). */
function clampInt(value, min, max, fallback) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

const INLINE_URI = /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;
/** A value typed into the WhatsApp box that is a phone number, not an address: digits and the signs of a number only. */
const NUMBER_LIKE = /^[+\d\s()./-]+$/;
/** A value typed into the WhatsApp box that starts like a phone number ("+", "00" or a digit, also full width): it is
 * read as a number (and refused as one, 'bad-whatsapp'), never as an address. */
const NUMBER_START = /^[+\uFF0B0-9\uFF10-\uFF19]/;
/** A value typed into the Telegram box that is read as a username, not an address: no slash, dot or colon (1.5). */
const ADDRESS_SIGN = /[/.:]/;

/** "+" and the digits of a https://wa.me/<digits> address, or '' for any other WhatsApp address. */
function waNumber(href, limits) {
  try {
    const url = new URL(href);
    const found = /^\/(\d+)\/?$/.exec(url.pathname);
    if (url.hostname !== 'wa.me' || !found || found[1].length < limits.telMinDigits || found[1].length > limits.telMaxDigits) return '';
    return '+' + found[1];
  } catch {
    return '';
  }
}

/**
 * The form's raw strings (keyed by the name attributes of 3.1 and spec-round2.md 3.4) and the picture made by the
 * page, checked and cleaned: { data, options, errors, notes } (7.2). A field that fails is left out and gets an
 * error; the rest is still used. Only `name` is required. Checkboxes arrive as 'on' or 'off'.
 */
export function normalizeFields(fields, limits) {
  const f = fields && typeof fields === 'object' ? fields : {};
  const errors = [];
  const notes = [];
  const raw = (key) => (f[key] == null ? '' : String(f[key]));
  const typed = (key) => cleanText(raw(key)) !== '';
  const fail = (field, code) => {
    errors.push({ field, code });
    return null;
  };
  const text = (key, max, multiline = false) => {
    const value = cleanText(raw(key), undefined, multiline);
    if (codePoints(value) > max) {
      fail(key, 'too-long');
      return '';
    }
    return value;
  };
  /** An http or https address, "https://" added when typed without a scheme; null when empty or refused. */
  const address = (key) => {
    const value = cleanText(raw(key));
    if (value === '') return null;
    if (codePoints(value) > limits.maxUrlChars) return fail(key, 'too-long');
    return safeUrl(withScheme(value), { https: false }, limits) || fail(key, 'bad-url');
  };

  const name = text('name', limits.maxNameChars);
  if (name === '' && errors.length === 0) fail('name', 'required');
  const title = text('title', limits.maxLineChars);
  const company = text('company', limits.maxLineChars);
  const extra = text('extra', limits.maxLineChars);

  const phoneNumber = (key, labelKey) => {
    const value = text(key, limits.maxPhoneChars);
    if (value === '') return null;
    const href = telHref(value, limits);
    if (!href) notes.push({ field: key, code: 'phone-not-linked' });
    return { label: text(labelKey, limits.maxLabelChars), text: value, href };
  };
  const phone = phoneNumber('phone', 'phone_label');
  const mobile = phoneNumber('mobile', 'mobile_label');
  // A fax number is shown as typed and never linked.
  const faxText = text('fax', limits.maxPhoneChars);
  const fax = faxText ? { label: '', text: faxText, href: null } : null;

  let email = null;
  const emailTyped = cleanText(raw('email'));
  if (emailTyped !== '') {
    if (codePoints(emailTyped) > limits.maxEmailChars) fail('email', 'too-long');
    else email = emailAddress(emailTyped, limits) || fail('email', 'bad-email');
  }

  const websiteHref = address('website');
  const website = websiteHref ? { href: websiteHref, label: websiteLabel(websiteHref) } : null;
  const bookingHref = address('booking');
  const booking = bookingHref ? { href: bookingHref, label: websiteLabel(bookingHref) } : null;

  const addressLines = text('address', limits.maxAddressChars, true).split('\n').filter((line) => line !== '');
  if (addressLines.length > limits.maxAddressLines) {
    const keep = Math.max(1, limits.maxAddressLines) - 1;
    addressLines.splice(keep, addressLines.length - keep, joinParts(addressLines.slice(keep)));
  }
  const street = addressLines.join('\n');
  const mapHref = address('map_url');

  // The WhatsApp box takes a wa.me link or a number; `whatsapp_show` says whether it goes to the social links, to a
  // contact line, or to both (the number is typed once).
  const whatsappShow = oneOf(raw('whatsapp_show'), WHATSAPP_SHOW, 'social');
  let whatsapp = null;
  const social = [];
  for (const item of SOCIAL_NETWORKS) {
    const key = 'social_' + item.id;
    const value = cleanText(raw(key));
    let href = null;
    if (item.id === 'whatsapp' && value !== '' && (NUMBER_LIKE.test(value) || NUMBER_START.test(value))) {
      if (codePoints(value) > limits.maxPhoneChars) fail(key, 'too-long');
      else href = whatsappHref(value, limits) || fail(key, 'bad-whatsapp');
      if (href && whatsappShow !== 'social') whatsapp = { text: value, href };
    } else if (item.id === 'telegram' && value !== '' && telegramTyped(value)) {
      href = telegramHref(value) || fail(key, 'bad-telegram');
    } else {
      href = address(key);
      if (href && !socialHostOk(item.id, href)) href = fail(key, 'wrong-network');
      if (href && item.id === 'telegram' && !telegramProfileOk(href)) href = fail(key, 'bad-telegram');
      // wa.me takes the number as digits only: https://wa.me/+15550101 becomes https://wa.me/15550101.
      if (href && item.id === 'whatsapp') href = href.replace(/^(https:\/\/wa\.me\/)\+(\d+\/?(?:[?#]|$))/i, '$1$2');
      if (href && item.id === 'whatsapp' && whatsappShow !== 'social') {
        const number = waNumber(href, limits);
        if (number) whatsapp = { text: number, href };
        else notes.push({ field: key, code: 'whatsapp-no-number' });
      }
    }
    // With "a contact line", a WhatsApp link that holds no number stays with the social links (W-I62 says so).
    if (!href || (item.id === 'whatsapp' && whatsappShow === 'line' && whatsapp)) continue;
    social.push({ id: item.id, name: item.name, href });
  }
  if (raw('social_website') === 'on' && website) social.push({ id: 'website', name: CONTACT_WORDS.website, href: website.href });
  const customLabel = text('social_custom_label', limits.maxCustomLabelChars);
  const customHref = address('social_custom_url');
  if (customLabel && customHref) social.push({ id: 'custom', name: customLabel, href: customHref });
  else if (typed('social_custom_label') !== typed('social_custom_url')) fail(typed('social_custom_label') ? 'social_custom_url' : 'social_custom_label', 'needs-both');

  let cta = null;
  const ctaText = text('cta_text', limits.maxCtaChars);
  const ctaHref = address('cta_url');
  if (ctaText && ctaHref) cta = { text: ctaText, href: ctaHref, style: raw('cta_style') === 'button' ? 'button' : 'link' };
  else if (typed('cta_text') !== typed('cta_url')) fail(typed('cta_text') ? 'cta_url' : 'cta_text', 'needs-both');

  const disclaimer = text('disclaimer', limits.maxDisclaimerChars, true);

  const colour = (key, fallback) => {
    const value = raw(key).trim();
    if (value === '') return fallback;
    if (HEX.test(value)) return value.toLowerCase();
    fail(key, 'bad-colour');
    return fallback;
  };
  const accent = colour('accent', DEFAULT_OPTIONS.accent);
  const textColour = colour('text_colour', DEFAULT_OPTIONS.text);
  const mutedColour = colour('muted_colour', DEFAULT_OPTIONS.muted);
  const iconColour = oneOf(raw('icon_colour'), ICON_COLOURS, DEFAULT_OPTIONS.iconColour);
  // "Your own" colour is checked only when it is the chosen one (the box is hidden otherwise).
  const iconHex = iconColour === 'custom' ? colour('icon_hex', accent) : accent;
  const marks = {};
  for (const line of CONTACT_LINES) marks[line] = raw('mark_' + line) !== 'off';
  const options = settings({
    template: raw('template'),
    font: raw('font'),
    nameFont: raw('name_font'),
    nameWeight: raw('name_weight'),
    size: raw('size'),
    accent,
    text: textColour,
    muted: mutedColour,
    socialStyle: raw('social_style'),
    logoPx: raw('social_icon_px'),
    logoDark: Object.fromEntries(LOGO_NETWORKS.map((id) => [id, raw('logo_dark_' + id)])),
    iconContrastMin: limits.iconContrastMin,
    iconColour,
    iconHex,
    contactMarks: raw('contact_marks'),
    marks,
    whatsappShow,
    iconBase: raw('icon_base'),
    // The tick box "made_with" (spec-round6.md 2.14): only 'off' leaves the line out; a form without it keeps the line.
    madeWith: raw('made_with') !== 'off',
  });

  // Flags: one before each phone number only with the `flags` box ticked; one more after the name or before the
  // address. A value that is not a country of the flag list is ignored.
  const country = (key) => {
    const cc = raw(key).trim();
    return flagOf(cc) ? cc : null;
  };
  const flagsOn = raw('flags') === 'on';
  const flagPlace = oneOf(raw('flag_place'), FLAG_PLACES, 'none');
  const flags = {
    phone: flagsOn && phone ? country('flag_phone') : null,
    mobile: flagsOn && mobile ? country('flag_mobile') : null,
    whatsapp: flagsOn && whatsapp ? country('flag_whatsapp') : null,
    fax: flagsOn && fax ? country('flag_fax') : null,
    address: flagPlace === 'address' && street ? country('flag_place_country') : null,
    name: flagPlace === 'name' ? country('flag_place_country') : null,
  };

  let image = null;
  const picture = f.image;
  if (picture && typeof picture === 'object') {
    const choices = deliveryChoices(raw('mail_app'), limits);
    const delivery = choices.offered.indexOf(picture.delivery) === -1 ? choices.fallback : picture.delivery;
    const width = clampInt(picture.width, limits.imageMinWidthPx, limits.imageMaxWidthPx, limits.imageDefaultWidthPx);
    const height = clampInt(picture.height, 1, limits.maxOutputSidePx, width);
    let alt = cleanText(picture.alt);
    if (codePoints(alt) > limits.maxAltChars) {
      fail('image_alt', 'too-long');
      alt = '';
    }
    let src = null;
    if (delivery === 'hosted') {
      const url = cleanText(picture.url);
      if (url === '') fail('image_url', 'required');
      else {
        const href = safeUrl(url, { https: true }, limits);
        if (!href) fail('image_url', safeUrl(url, { https: false }, limits) ? 'needs-https' : 'bad-url');
        else {
          // A Google Drive or Dropbox share link becomes the picture's own address; a link that can never show a picture
          // is refused; any other address is used as it is (spec-round6.md 2.2, 2.3).
          const link = pictureLink(href);
          if (link.kind === 'refused') errors.push({ field: 'image_url', code: `link-${link.reason}`, service: link.service });
          else if (link.direct.length > limits.maxUrlChars) fail('image_url', 'too-long');
          else {
            src = link.direct;
            if (/\.(?:svg|webp|avif)$/i.test(new URL(src).pathname)) notes.push({ field: 'image_url', code: 'image-address-type' });
          }
        }
      }
    } else if (delivery === 'inline' && typeof picture.dataUri === 'string' && INLINE_URI.test(picture.dataUri)) {
      src = picture.dataUri;
    }
    image = { src, width, height, alt, linkHref: website ? website.href : email ? email.href : null };
  }

  return {
    data: {
      name, title, company, extra, phone, mobile, whatsapp, fax, email, website, booking,
      address: street, mapUrl: street ? mapHref : null,
      social: social.slice(0, limits.maxSocialLinks), cta, disclaimer, image, flags,
    },
    options,
    errors,
    notes,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Colours of icons and logos (spec-round2.md 1.4)

/** The colour a choice asks for: the main colour, grey, black, white or the visitor's own. */
function requestedColour(o) {
  if (o.iconColour === 'grey') return ICON_GREY;
  if (o.iconColour === 'black') return '#000000';
  if (o.iconColour === 'white') return '#ffffff';
  if (o.iconColour === 'custom') return o.iconHex;
  return o.accent;
}

/** The id of a glyph's official version in `colour` ('black' or 'white': LinkedIn's own files, spec-round3.md 1.1), or
 * null. */
function versionOf(glyph, colour) {
  if (colour !== 'black' && colour !== 'white') return null;
  const id = glyph.versions ? glyph.versions[colour] : undefined;
  return id && glyphOf(id) ? id : null;
}

/** resolveIconColour on options that settings() has already checked. */
function resolveColour(id, o) {
  const glyph = glyphOf(id);
  if (!glyph || glyph.kind !== 'social') return { hex: requestedColour(o), kept: false };
  const brand = '#' + glyph.brand;
  if (o.iconColour === 'brand') return { hex: brand, kept: false };
  const version = versionOf(glyph, o.iconColour);
  if (version) return { hex: '#' + glyphOf(version).brand, kept: false };
  const wanted = requestedColour(o);
  const variant = o.iconColour === 'black' || o.iconColour === 'white' ? glyph.variants[o.iconColour] : undefined;
  const hex = glyph.anyColour ? wanted : variant ? '#' + variant : brand;
  return { hex, kept: !(glyph.anyColour || variant || brand === wanted) };
}

/** resolveLogo on options that settings() has already checked. */
function logoColour(id, o) {
  const glyph = glyphOf(id);
  const version = glyph && glyph.kind === 'social' && o.iconColour !== 'brand' ? versionOf(glyph, o.iconColour) : null;
  const { hex, kept } = resolveColour(id, o);
  return { glyph: version || id, hex, kept };
}

/**
 * The colour a glyph is drawn in, as '#rrggbb'. Contact icons and our link icon: "Brand colours" is the main colour,
 * any other choice that colour. A network's logo: its brand colour, unless its rules allow the chosen one (any colour,
 * or an official black or white version); `kept` is true when a choice other than "Brand colours" is not honoured.
 */
export function resolveIconColour(glyph, options) {
  return resolveColour(glyph, settings(options));
}

/**
 * The glyph and colour a logo is drawn with for the colour choice (spec-round2.md 1.4, spec-round3.md 1.1): as
 * resolveIconColour, and for a network with official versions (LinkedIn) Black and White draw that version's own file
 * (liblack, liwhite: the [in] square, spec-round4.md 1.1); every other choice keeps the network's own logo.
 * { glyph, hex: '#rrggbb', kept }.
 */
export function resolveLogo(glyph, options) {
  return logoColour(glyph, settings(options));
}

/**
 * A logo's white version as the brand rules allow it (spec-round3.md 1.3): the network's own white file (LinkedIn),
 * its white variant (X, GitHub, TikTok), or white for a logo allowed in any colour (Instagram); null for the others
 * (Facebook, WhatsApp, Telegram, Pinterest, Threads) and for an unknown glyph. { glyph, hex: '#ffffff' }.
 */
export function whiteVersion(glyph) {
  const found = glyphOf(glyph);
  if (!found) return null;
  const version = versionOf(found, 'white');
  if (version) return { glyph: version, hex: '#' + glyphOf(version).brand };
  if (found.variants && found.variants.white) return { glyph, hex: '#' + found.variants.white };
  if (found.anyColour) return { glyph, hex: '#ffffff' };
  return null;
}

/** The social links the signature writes: each with a name. */
const socialOf = (data) => (data && Array.isArray(data.social) ? data.social.filter((item) => item && str(item.name)) : []);
/** Whether the signature has a logo row: a name, the logos style, not compact. */
const rowDrawn = (data, o) => Boolean(data) && str(data.name) !== '' && o.template !== 'compact' && o.socialStyle === 'icons';

/**
 * The logo row (spec-round4.md 1.2, spec-round5.md 1.1): { entries, px, gap }. `entries` are its items in the order of
 * the links: { kind: 'logo' | 'word', item, network, glyph, hex, px, w, dark, white, kept }. The words are decided
 * first: a network without a logo, or one the visitor shows as a word for a dark background (`logoDark` 'word',
 * spec-round3.md 1.3); no logo is a word because of its size (no network has a smallest size since round 5). The one
 * size E (`px`) is the slider's value, for every logo, LinkedIn's and Instagram's included. Every item is drawn at E: a
 * logo is E x E (`px` = `w` = E; glyph and colour from the colour choice, then the dark choice); a word is E high and
 * keeps round 2's width estimate `w`. Then the one gap G (`gap`): the largest clear space at E of the row's own share
 * (logos.clearRatio) and of every logo's network. `dark`: { hex, ratio } when the logo, as the colour choice draws it,
 * has a contrast below iconContrastMin with the dark preview background (null otherwise or without iconContrastMin).
 * `white`: drawn in its white version by the dark choice. `kept`: W-I32 names it.
 */
function logoRow(social, o) {
  const fs = SPACING[o.size].fs;
  const px = o.logoPx;
  const entries = social.map((item) => {
    const network = SOCIAL_NETWORKS.find((n) => n.id === item.id) || null;
    const logo = network ? network.logo : item.id === 'website' || item.id === 'custom' ? 'link' : null;
    const word = { kind: 'word', item, network, glyph: null, hex: null, px, w: Math.ceil(codePoints(str(item.name)) * fs * WORD_EM), dark: null, white: false, kept: false };
    if (!logo) return word;
    const chosen = logoColour(logo, o);
    let drawn = chosen;
    let dark = null;
    let white = false;
    if (network && o.iconContrastMin !== null) {
      const ratio = contrastRatio(chosen.hex, DARK_BACKGROUND);
      if (ratio < o.iconContrastMin) {
        dark = { hex: chosen.hex, ratio };
        const choice = o.logoDark[network.id];
        if (choice === 'word') return { ...word, dark };
        const version = choice === 'white' ? whiteVersion(logo) : null;
        if (version) {
          drawn = { glyph: version.glyph, hex: version.hex, kept: false };
          white = true;
        }
      }
    }
    return { kind: 'logo', item, network, glyph: drawn.glyph, hex: drawn.hex, px, w: px, dark, white, kept: drawn.kept };
  });
  const share = (entry) => (entry.network ? glyphOf(entry.glyph).clearRatio : ICON_DATA.logos.clearRatio);
  const gap = Math.max(Math.ceil(px * ICON_DATA.logos.clearRatio), ...entries.filter((entry) => entry.kind === 'logo').map((entry) => Math.ceil(px * share(entry))));
  return { entries, px, gap };
}

/**
 * The rows of the logo row (spec-round4.md 1.6): at most ICONS_PER_ROW items, each row at most `room` px wide (its
 * items' widths and a gap between each two). With n items the number of rows r starts at ceil(n / ICONS_PER_ROW); the
 * items are split in link order into r rows of floor(n / r), the first (n mod r) rows one more; while a row is wider than
 * the room r grows by one (at r = n every item has its own row). So the counts differ by at most 1 and an earlier row is
 * never shorter. An array of arrays of entries.
 */
function logoRows(entries, gap, room) {
  const n = entries.length;
  if (n === 0) return [];
  const width = (row) => row.reduce((sum, entry) => sum + entry.w, 0) + gap * (row.length - 1);
  for (let r = Math.ceil(n / ICONS_PER_ROW); ; r += 1) {
    const rows = [];
    const size = Math.floor(n / r);
    for (let k = 0, start = 0; k < r; k += 1) {
      const count = size + (k < n % r ? 1 : 0);
      rows.push(entries.slice(start, start + count));
      start += count;
    }
    if (r >= n || rows.every((row) => width(row) <= room)) return rows;
  }
}

/** The names of the networks whose logos stay in their own colours although another colour is chosen (W-I32), in the
 * order of the links; [] when no logo row is written. A network written as a word, or drawn in its white version for a
 * dark background, is not named: it is not shown in its own colours. */
export function officialColourNetworks(data, options) {
  const o = settings(options);
  if (!data || o.template === 'compact' || o.socialStyle !== 'icons' || o.iconColour === 'brand') return [];
  const names = [];
  for (const entry of logoRow(socialOf(data), o).entries) {
    if (entry.kind === 'logo' && entry.network && entry.kept && names.indexOf(entry.network.name) === -1) names.push(entry.network.name);
  }
  return names;
}

/**
 * The network logos the row draws (before the dark choice) that would nearly disappear on the dark preview background
 * (spec-round3.md 1.3): a contrast below iconContrastMin with #121212, in the order of the links: [{ id, name, hex,
 * ratio, white, tile }]. `white`: the network has a white version the rules allow (whiteVersion); `tile`: what its rules
 * say about a tile behind the logo ('forbidden', 'unknown' or 'allowed'). No tile is built (spec-round3.md 2.5; the
 * owner's decision of round 4, spec-round5.md 1.4). [] unless the logo row is drawn, and without iconContrastMin in the
 * options.
 */
export function darkLogos(data, options) {
  const o = settings(options);
  if (!rowDrawn(data, o)) return [];
  return logoRow(socialOf(data), o).entries
    .filter((entry) => entry.dark && entry.network)
    .map((entry) => ({
      id: entry.network.id, name: entry.network.name, hex: entry.dark.hex, ratio: entry.dark.ratio,
      white: whiteVersion(entry.network.logo) !== null, tile: glyphOf(entry.network.logo).tile,
    }));
}

// ---------------------------------------------------------------------------------------------------------------
// The signature (3.2, 3.3, spec-round2.md 2) and its preview (3.7)

const TABLE = '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt">';
const LINKABLE = /^(?:https?:\/\/|mailto:|tel:)/i;
const HTTP = /^https?:\/\//i;
const SIGNATURE_SRC = /^(?:https:\/\/|data:image\/(?:png|jpeg);base64,)/;
const PREVIEW_SRC = /^(?:blob:|data:image\/(?:png|jpeg);base64,)/;

const str = (value) => (typeof value === 'string' ? value : '');
const lines = (list) => list.filter(Boolean).join('<br>');
const multilineHtml = (value) => escapeText(value).replace(/\n/g, '<br>');
const positive = (value) => (typeof value === 'number' && Number.isFinite(value) && value >= 1 ? Math.round(value) : null);

/**
 * The signature or its preview (spec-round4.md 2: every block of a layout column in its own row of the column's table,
 * text only in text cells with the exact line height, every picture in its own cell, one vertical spacing scale).
 * `pictures`, when given, receives { src, bytes, type } for every icon, logo and flag picture in the order they are
 * written (signaturePictures).
 */
function assemble(data, options, preview, pictures) {
  const d = data;
  const o = settings(options);
  const scale = SPACING[o.size];
  const fs = scale.fs;
  const lh = scale.line;
  const V = scale.block;
  const stack = FONTS[o.font];
  const compact = o.template === 'compact';
  const base = preview ? '' : o.iconBase;
  const sizeIndex = ICON_SIZES.indexOf(o.size);

  /** The attributes that open a link: the address and, for http and https, target="_blank" rel="noopener"; the
   * preview: href "#", no target, no rel, tabindex="-1". */
  const opening = (target) => (preview ? '<a href="#" tabindex="-1"' : `<a href="${escapeAttr(target)}"${HTTP.test(target) ? ' target="_blank" rel="noopener"' : ''}`);
  /** LINK of 3.2. An address that is not http, https, mailto or tel is never written: the words stay, without a link. */
  const link = (href, label, colour, underline) => {
    const target = str(href);
    if (!LINKABLE.test(target)) return escapeText(label);
    const style = `color:${colour};text-decoration:${underline ? 'underline' : 'none'}`;
    return `${opening(target)} style="${style}"><span style="${style}">${escapeText(label)}</span></a>`;
  };
  /** WRAP of 2.1: a picture inside a link, or the picture alone when there is no address to link to. */
  const wrap = (href, inner) => {
    const target = str(href);
    return LINKABLE.test(target) ? `${opening(target)} style="text-decoration:none">${inner}</a>` : inner;
  };
  const altStyle = `font-family:${stack};font-size:12px;line-height:14px;color:${o.muted}`;
  /** `dark`: a logo drawn in its white version by the dark choice (spec-round3.md 1.3), which iconColourCheck leaves out. */
  const picture = (src, bytes, type, dark) => {
    if (pictures) pictures.push(dark ? { src, bytes, type, dark: true } : { src, bytes, type });
    return escapeAttr(src);
  };
  /** IMG of spec-round4.md 2.1: width, height and border as attributes and the same in the style, display:block. */
  const imgTag = (src, w, h, alt) => `<img src="${src}" width="${w}" height="${h}" alt="${escapeAttr(alt)}" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:${w}px;height:${h}px;${altStyle}">`;
  /** An icon or logo of ours, `n` x `n` (every glyph is square, spec-round4.md 1.1). */
  const iconImg = (glyph, hex, n, alt, dark = false) => imgTag(picture(iconSrc(base, glyph, hex, n), glyphOf(glyph).bytes[n], 'icon', dark), n, n, alt);
  /** A flag: 16 x 12 before a contact line, 20 x 15 after the name (NAMEFLAGIMG). */
  const flagImg = (cc, large) => {
    const w = large ? FLAG_PX[FLAG_PX.length - 1] : FLAG_PX[0];
    return imgTag(picture(flagSrc(base, cc, w), flagOf(cc).bytes[w], 'flag'), w, (w * 3) / 4, flagOf(cc).name);
  };
  const FS = `font-family:${stack};font-size:${fs}px;line-height:${lh}px;mso-line-height-rule:exactly;color:${o.text}`;
  // A no-break space before the bar and a plain space after it: a line that wraps breaks after the bar, so the next line
  // starts at the column's edge, not one space in (polish 1; a no-break space after the bar moved it a space in).
  const sep = `<span style="color:${o.muted}">&nbsp;| </span>`;
  const muted = (value) => (value ? `<span style="color:${o.muted}">${escapeText(value)}</span>` : '');
  // The building blocks of spec-round4.md 2.1.
  const spacer = (n, h) => `<tr><td${n > 1 ? ` colspan="${n}"` : ''} height="${h}" style="height:${h}px;font-size:1px;line-height:1px">&nbsp;</td></tr>`;
  const hold = (table) => `<tr><td style="padding:0;font-size:1px;line-height:1px">${table}</td></tr>`;
  const textRow = (html) => (html ? `<tr><td style="padding:0;${FS}">${html}</td></tr>` : '');
  // min-width keeps a cell's width when a narrow window (a phone) squeezes the table: browsers shrink a cell with a width
  // down to what it holds, so a mark or flag column lost its 6 px gap to the text (polish 1) and a gap cell its gap (PAG-4).
  // Outlook for Windows ignores min-width and does not squeeze (mail-rules.md F12).
  const picCell = (w, img) => `<td width="${w}" valign="middle" style="width:${w}px;min-width:${w}px;padding:0;vertical-align:middle;font-size:1px;line-height:1px">${img}</td>`;
  const gapCell = (n) => `<td width="${n}" style="width:${n}px;min-width:${n}px;font-size:1px;line-height:1px">&nbsp;</td>`;
  const emptyCell = (w) => `<td width="${w}" style="width:${w}px;min-width:${w}px;padding:0;font-size:1px;line-height:1px">&nbsp;</td>`;
  const boxGap = `<td width="${BOX_ROW_GAP}" style="width:${BOX_ROW_GAP}px;min-width:${BOX_ROW_GAP}px;font-size:1px;line-height:1px">&nbsp;</td>`;
  const flags = d.flags && typeof d.flags === 'object' && !compact ? d.flags : {};
  const flagFor = (key) => (flagOf(flags[key]) ? flags[key] : null);
  /** One column of a layout (COLUMN of 2.1): its blocks in order, each { rows, gap } with `gap` the spacer above it
   * (spec-round4.md 1.6); the first block of a column has none. '' for a column without blocks. */
  const column = (blocks) => {
    const shown = blocks.filter((block) => block.rows);
    return shown.length === 0 ? '' : `${TABLE}${shown.map((block, k) => (k > 0 ? spacer(1, block.gap) : '') + block.rows).join('')}</table>`;
  };

  // The name (NAME of 2.1): its own text cell, in the name's own font when it has one; with the name flag, a nested
  // one-row table of the name cell, a 6 px gap and the flag's picture cell.
  const nameStack = o.nameFont !== 'same' ? FONTS[o.nameFont] : stack;
  const weight = o.nameWeight === 'regular' ? 'normal' : 'bold';
  const nameCell = `<td style="padding:0;font-family:${nameStack};font-size:${scale.nameFs}px;line-height:${scale.nameLine}px;mso-line-height-rule:exactly;font-weight:${weight};color:${o.accent}">${escapeText(d.name)}</td>`;
  const nameFlag = flagFor('name');
  const nameRow = nameFlag ? hold(`${TABLE}<tr>${nameCell}${gapCell(6)}${picCell(20, flagImg(nameFlag, true))}</tr></table>`) : `<tr>${nameCell}</tr>`;

  // The contact lines and what each holds (spec-round2.md 1.7, 2.3).
  const filled = (p) => Boolean(p && str(p.text));
  const street = compact ? '' : str(d.address);
  const company = str(d.company);
  const present = {
    company: company !== '',
    phone: filled(d.phone),
    mobile: filled(d.mobile),
    whatsapp: filled(d.whatsapp),
    fax: filled(d.fax),
    email: Boolean(d.email && str(d.email.text)),
    website: Boolean(d.website && str(d.website.href)),
    booking: !compact && Boolean(d.booking && str(d.booking.href)),
    address: street !== '',
  };
  const hrefOf = {
    company: null, phone: d.phone && d.phone.href, mobile: d.mobile && d.mobile.href, whatsapp: d.whatsapp && d.whatsapp.href,
    fax: null, email: d.email && d.email.href, website: d.website && d.website.href, booking: d.booking && d.booking.href,
    address: street && d.mapUrl ? d.mapUrl : null,
  };
  const label = (value) => `<span style="color:${o.muted}">${escapeText(value)}&nbsp;</span>`;
  const typedLabel = (line) => (line === 'phone' || line === 'mobile') && d[line] ? str(d[line].label) : '';
  const shortLabel = (line) => typedLabel(line) || CONTACT_LABELS[line];
  const mode = compact && o.contactMarks === 'icons' ? 'none' : o.contactMarks;
  /** In labels mode with the line's mark on, the short label (a typed phone label replaces it) comes first; otherwise
   * a typed phone label is written before the number, as in version 1. */
  const labelled = (line) => mode === 'labels' && o.marks[line];
  const body = {
    company: () => muted(company),
    phone: () => link(d.phone.href, d.phone.text, o.text, false),
    mobile: () => link(d.mobile.href, d.mobile.text, o.text, false),
    whatsapp: () => link(d.whatsapp.href, d.whatsapp.text, o.text, false),
    fax: () => escapeText(d.fax.text),
    email: () => link(d.email.href, d.email.text, o.text, false),
    website: () => link(d.website.href, str(d.website.label) || d.website.href, o.accent, true),
    booking: () => link(d.booking.href, str(d.booking.label) || websiteLabel(d.booking.href), o.accent, true),
    address: () => (d.mapUrl ? link(d.mapUrl, joinParts(street.split('\n')), o.text, false) : multilineHtml(street)),
  };
  /** A line written inline (LBL, PHONE' ... of 2.4). */
  const inline = (line) => {
    if (!present[line]) return '';
    if (labelled(line)) return (shortLabel(line) ? label(shortLabel(line)) : '') + body[line]();
    return (typedLabel(line) ? label(typedLabel(line)) : '') + body[line]();
  };

  const contactFlags = ['phone', 'mobile', 'whatsapp', 'fax', 'address'].filter((line) => present[line] && flagFor(line));
  const anyLine = CONTACT_LINES.some((line) => line !== 'company' && present[line]);
  const companyRow = !compact && mode === 'icons' && o.marks.company && present.company;
  // A table only when it has a row: otherwise the lines are one text cell, as in version 1.
  const details = !compact && (mode === 'icons' || contactFlags.length > 0) && (anyLine || companyRow);

  /** The contact block with icons or flags (2.1): one row per line, a mark cell (icons or labels mode), a flag cell (when
   * a row has a flag), the text cell; an address without a map link one row per line, the pictures on its first. */
  let contactBlock = '';
  if (details) {
    const ip = CONTACT_PX[sizeIndex];
    const iconHex = resolveColour(CONTACT_GLYPHS.phone, o).hex;
    const textCell = (span, content) => `<td${span} valign="middle" style="padding:0;vertical-align:middle;${FS}">${content}</td>`;
    let detailRows = '';
    for (const line of CONTACT_LINES) {
      if (!present[line] || (line === 'company' && !companyRow)) continue;
      const iconMark = mode === 'icons' && o.marks[line];
      let mark = '';
      if (iconMark) {
        mark = picCell(ip + 6, wrap(hrefOf[line], iconImg(CONTACT_GLYPHS[line], iconHex, ip, CONTACT_WORDS[line])));
      } else if (labelled(line) && shortLabel(line)) {
        mark = `<td valign="middle" style="padding:0 6px 0 0;vertical-align:middle;font-family:${stack};font-size:${fs}px;line-height:${lh}px;mso-line-height-rule:exactly;color:${o.muted}">${escapeText(shortLabel(line))}</td>`;
      } else if (mode !== 'none') {
        mark = '<td style="padding:0;font-size:1px;line-height:1px">&nbsp;</td>';
      }
      const cc = line !== 'company' ? flagFor(line) : null;
      const flag = cc ? picCell(22, wrap(hrefOf[line], flagImg(cc, false))) : '';
      const span = contactFlags.length > 0 && !cc ? ' colspan="2"' : '';
      if (line === 'address' && !d.mapUrl && street.indexOf('\n') !== -1) {
        // M9: one row per line of the address, so that the icon and the flag are centred on its first line.
        const later = (iconMark ? emptyCell(ip + 6) : mode !== 'none' ? '<td style="padding:0;font-size:1px;line-height:1px">&nbsp;</td>' : '') + (cc ? emptyCell(22) : '');
        street.split('\n').forEach((part, k) => {
          detailRows += `<tr>${k === 0 ? mark + flag : later}${textCell(span, escapeText(part))}</tr>`;
        });
        continue;
      }
      const content = (labelled(line) || !typedLabel(line) ? '' : label(typedLabel(line))) + body[line]();
      detailRows += `<tr>${mark}${flag}${textCell(span, content)}</tr>`;
    }
    contactBlock = hold(`${TABLE}${detailRows}</table>`);
  }

  const title = str(d.title);
  const role = muted(joinParts([title, companyRow ? '' : company]));
  const extra = compact ? '' : muted(str(d.extra));
  const social = Array.isArray(d.social) ? d.social.filter((s) => s && str(s.name)) : [];
  const style = compact ? 'text' : o.socialStyle;
  const socialText = style === 'text' ? social.map((s) => link(s.href, s.name, o.accent, false)).join(sep) : '';
  const cta = !compact && d.cta && str(d.cta.text) ? d.cta : null;
  const ctaLink = cta && cta.style !== 'button' ? `<span style="font-weight:bold">${link(cta.href, cta.text, o.accent, true)}</span>` : '';

  let img = '';
  if (d.image && !compact) {
    const width = positive(d.image.width);
    const height = positive(d.image.height);
    const src = str(d.image.src);
    if (width && height && (preview ? PREVIEW_SRC : SIGNATURE_SRC).test(src)) {
      img = wrap(d.image.linkHref, imgTag(escapeAttr(src), width, height, str(d.image.alt)));
    } else {
      // No exact rule here: the marker sits in a picture cell (Word's engine can clip a picture on an exact line).
      img = `<span style="font-family:${stack};font-size:11px;line-height:15px;color:${o.muted}">${escapeText(PICTURE_MARKER)}</span>`;
    }
  }

  // The blocks after the contact block (2.1, 1.6): the links line, the button, the rows of boxes, the logo rows. `text`:
  // a block of text lines (the contact block, the links line), which divider aligns with its left column.
  const after = [{ rows: textRow(lines([socialText, ctaLink])), gap: V, text: true }];
  if (cta && cta.style === 'button') {
    after.push({ rows: hold(`${TABLE}<tr><td bgcolor="${o.accent}" style="background-color:${o.accent};padding:6px 12px;font-family:${stack};font-size:${fs}px;line-height:${lh}px;mso-line-height-rule:exactly;font-weight:bold">${link(cta.href, cta.text, '#ffffff', false)}</td></tr></table>`), gap: V });
  }
  if (style === 'boxes') {
    const boxes = social.map((s) => `<td style="border:1px solid ${o.accent};padding:2px 8px;font-family:${stack};font-size:${fs - 1}px;line-height:${lh}px;mso-line-height-rule:exactly">${link(s.href, s.name, o.accent, false)}</td>`);
    for (let i = 0; i < boxes.length; i += BOXES_PER_ROW) {
      after.push({ rows: hold(`${TABLE}<tr>${boxes.slice(i, i + BOXES_PER_ROW).join(boxGap)}</tr></table>`), gap: i === 0 ? V : BOX_ROW_GAP });
    }
  }
  let logoRowDrawn = false;
  let logoGap = 0;
  if (style === 'icons') {
    // The logo row (spec-round4.md 1.2, 1.6, 2.1): every logo E x E, every word E high, one gap G between every two
    // items, no lead or trail cell, balanced rows that fit a phone (LOGO_ROW_MAX_PX) with the column beside them: the
    // picture's in side, bar and divider, the bar itself, the paddings and border of those layouts, and divider's name
    // column at its narrowest (its longest word; LEAD-1, PAG-4).
    const row = logoRow(social, o);
    const E = row.px;
    const G = row.gap;
    const cell = (entry) => {
      const item = entry.item;
      if (entry.kind === 'logo') {
        return `<td width="${E}" height="${E}" valign="middle" style="width:${E}px;height:${E}px;padding:0;vertical-align:middle;font-size:1px;line-height:1px">${wrap(item.href, iconImg(entry.glyph, entry.hex, E, item.name, entry.white))}</td>`;
      }
      return `<td height="${E}" valign="middle" style="height:${E}px;padding:0;vertical-align:middle;font-family:${stack};font-size:${fs}px;line-height:${E}px;mso-line-height-rule:exactly;color:${o.text}">${link(item.href, item.name, o.accent, false)}</td>`;
    };
    const pictureWidth = d.image && !compact ? positive(d.image.width) || 0 : 0;
    const longestWord = (text, size) => Math.max(0, ...str(text).split(/\s+/).map((word) => Math.ceil(codePoints(word) * size * WORD_EM)));
    const nameColumn = Math.max(longestWord(d.name, scale.nameFs) + (nameFlag ? 26 : 0), longestWord(d.title, fs), longestWord(d.company, fs), longestWord(d.extra, fs));
    const beside = o.template === 'side' ? (pictureWidth ? pictureWidth + 12 : 0)
      : o.template === 'bar' ? 16 + (pictureWidth ? pictureWidth + 16 : 0)
      : o.template === 'divider' ? nameColumn + 26 + (pictureWidth ? pictureWidth + 12 : 0) : 0;
    logoRows(row.entries, G, LOGO_ROW_MAX_PX - beside).forEach((items, k) => {
      after.push({ rows: hold(`${TABLE}<tr>${items.map(cell).join(gapCell(G))}</tr></table>`), gap: k === 0 ? Math.max(V, G) : G });
    });
    logoRowDrawn = row.entries.length > 0;
    logoGap = G;
  }

  const phone = inline('phone');
  const mobile = inline('mobile');
  const whatsapp = inline('whatsapp');
  const fax = inline('fax');
  const email = inline('email');
  const web = inline('website');
  const book = inline('booking');
  const addr = inline('address');
  const contact = [phone, mobile, whatsapp, fax, email].filter(Boolean).join(sep);
  const nameBlock = { rows: nameRow + textRow(role) + textRow(extra), gap: 0 };
  /** The contact block of side, stacked and bar: the table, or the text lines of round 2 in one text cell. */
  const contactOf = (text) => ({ rows: details ? contactBlock : textRow(text), gap: V });
  // The layout frames of 2.1; `cols` is the outer table's number of columns.
  const pictureCell = (padding) => (img ? `<td valign="top" style="padding:${padding};vertical-align:top;font-size:1px;line-height:1px">${img}</td>` : '');
  const holder = (padding) => `<td valign="top" style="padding:${padding};vertical-align:top;font-size:1px;line-height:1px">`;
  let rows = '';
  let cols = 1;
  if (o.template === 'side') {
    cols = img ? 2 : 1;
    rows = `<tr>${pictureCell('0 12px 0 0')}${holder('0')}${column([nameBlock, contactOf(lines([contact, web, book, addr])), ...after])}</td></tr>`;
  } else if (o.template === 'stacked') {
    const top = img ? `<tr><td style="padding:0;font-size:1px;line-height:1px">${img}</td></tr>${spacer(1, V)}` : '';
    rows = `${top}<tr><td style="padding:0;font-size:1px;line-height:1px">${column([nameBlock, contactOf(lines([contact, web, book, addr])), ...after])}</td></tr>`;
  } else if (o.template === 'divider') {
    cols = img ? 3 : 2;
    const left = column([{ rows: nameRow + textRow(muted(title)) + textRow(companyRow ? '' : muted(company)) + textRow(extra), gap: 0 }]);
    // The name line is L + 1 (1.6), so each line of the left column sat 1 px below the line beside it on the right. When
    // the right column starts with text lines (the contact block or the links line), that block's own cell gets the
    // difference as top padding (it is alone in its row, so Outlook pads no other cell, mail-rules.md F11): the lines on
    // both sides of the divider share their baselines (polish 2). A button, boxes or logos first stay at the top.
    const rightBlocks = [{ rows: details ? contactBlock : textRow(lines([phone, mobile, whatsapp, fax, email, web, book, addr])), gap: V, text: true }, ...after].filter((block) => block.rows);
    if (rightBlocks.length > 0 && rightBlocks[0].text) {
      rightBlocks[0] = { ...rightBlocks[0], rows: rightBlocks[0].rows.replace('<tr><td style="padding:0;', `<tr><td style="padding:${scale.nameLine - lh}px 0 0 0;`) };
    }
    const right = column(rightBlocks);
    rows = `<tr>${pictureCell('0 12px 0 0')}${holder('0 12px 0 0')}${left}</td><td valign="top" style="padding:0 0 0 12px;vertical-align:top;border-left:2px solid ${o.accent};font-size:1px;line-height:1px">${right}</td></tr>`;
  } else if (o.template === 'bar') {
    cols = img ? 3 : 2;
    // min-width: a narrow window (a phone) squeezed the bar to nothing (polish 1).
    rows = `<tr><td width="4" bgcolor="${o.accent}" style="width:4px;min-width:4px;background-color:${o.accent};font-size:1px;line-height:1px">&nbsp;</td>${holder('0 0 0 12px')}${column([nameBlock, contactOf(lines([contact, web, book, addr])), ...after])}</td>${pictureCell('0 0 0 16px')}</tr>`;
  } else {
    // Compact keeps name and title on one line (its design): the name span's line height keeps that line box exactly L.
    const nameFamily = o.nameFont !== 'same' && o.nameFont !== o.font ? `font-family:${FONTS[o.nameFont]};` : '';
    const name = `<span style="${nameFamily}font-size:${scale.nameFs}px;line-height:${scale.compactNameLine}px;font-weight:${weight};color:${o.accent}">${escapeText(d.name)}</span>`;
    const first = [name, role].filter(Boolean).join(sep);
    const second = [phone, mobile, whatsapp, fax, email, web].filter(Boolean).join(sep);
    // The name's ascent reaches 1 px above a line it shares with smaller text (its accents above the cell): the first line
    // is its own cell with 1 px of top padding, L + 1 = L1 tall like the name line of every layout (polish 1). The cell is
    // alone in its row, so Outlook pads no other cell (mail-rules.md F11).
    const rest = lines([second, socialText]);
    rows = `<tr><td style="padding:1px 0 0 0;${FS}">${first}</td></tr>${rest ? `<tr><td style="padding:0;${FS}">${rest}</td></tr>` : ''}`;
  }
  // The rows below the layout, each after its spacer: the disclaimer, then the "Made with Link To Card" line (spec-round6.md
  // 2.14), the signature's last row. Both are in the disclaimer's small print (11 px on a 15 px line); the line in its own
  // grey, set on the cell and on the link and its span (LINK of 3.2), so that mail apps do not draw it as a blue link.
  const disclaimer = str(d.disclaimer);
  const firstGap = logoRowDrawn ? Math.max(V, logoGap) : V;
  let below = '';
  if (disclaimer) {
    below += spacer(1, firstGap)
      + `<tr><td style="padding:0;font-family:${stack};font-size:11px;line-height:15px;mso-line-height-rule:exactly;color:${o.muted}">${multilineHtml(disclaimer)}</td></tr>`;
  }
  if (o.madeWith) {
    below += spacer(1, disclaimer ? V : firstGap)
      + `<tr><td style="padding:0;font-family:${stack};font-size:11px;line-height:15px;mso-line-height-rule:exactly;color:${MADE_WITH.colour}">${link(MADE_WITH.href, MADE_WITH.text, MADE_WITH.colour, false)}</td></tr>`;
  }
  if (below) {
    // A layout of several columns (the picture, divider's two columns, the bar) is the first row of a one-column wrapper
    // and the disclaimer a row below it (polish 3). As a row of the layout's own table spanning its columns, a disclaimer
    // wider than the signature (legal text usually is) widened those columns: the text moved away from the picture, the
    // divider line away from the name, bar's picture to the right. In the wrapper the layout keeps its own width. The
    // "Made with" line goes in the same wrapper, below the disclaimer.
    if (cols > 1) return `${TABLE}${hold(`${TABLE}${rows}</table>`)}${below}</table>`;
    rows += below;
  }
  return `${TABLE}${rows}</table>`;
}

/** The HTML fragment of 3.3, on one line; '' without a name. The picture is written only with an https or a PNG or
 * JPEG data: source; otherwise the marker stands in its place. */
export function buildSignature(data, options) {
  return data && str(data.name) ? assemble(data, options, false, null) : '';
}

/** The preview of 3.7: the same fragment with every href "#", no target and tabindex="-1" on every link, the
 * picture from `previewSrc` (a blob: URL or a PNG or JPEG data: URI; otherwise the marker), and the icons, logos and
 * flags from this site's own paths (root-relative: no request to another origin). '' without a name. */
export function buildPreview(data, options, previewSrc) {
  if (!data || !str(data.name)) return '';
  const usable = typeof previewSrc === 'string' && PREVIEW_SRC.test(previewSrc);
  const image = data.image ? { ...data.image, src: usable ? previewSrc : null } : null;
  return assemble({ ...data, image }, options, true, null);
}

/**
 * The icon, logo and flag pictures of the signature, each different address once, in the order buildSignature writes
 * them, with the exact bytes of its file (the same for every colour): what the meter counts (spec-round2.md 1.15).
 */
export function signaturePictures(data, options) {
  if (!data || !str(data.name)) return [];
  const found = [];
  assemble(data, options, false, found);
  const seen = new Set();
  return found.filter((item) => {
    if (seen.has(item.src)) return false;
    seen.add(item.src);
    return true;
  });
}

/**
 * The plain-text version (spec-round2.md 1.12, replacing 3.10): one line per part, each contact line after its word
 * ("Phone: ..."), then one "Name: address" line per social link (the website entry is left out: its line is already
 * there), no "-- " line, no picture, flag or symbol. '' without a name. With the options of the signature, the parts its
 * layout leaves out (compact: the extra line, the booking link, the address, the call to action) are left out too. The
 * disclaimer follows after a blank line, and last, after another, "Made with Link To Card: https://linktocard.com/" unless
 * the options' `madeWith` is false (spec-round6.md 2.14; options left out have the line, as the form's default does).
 */
export function buildPlainText(data, options) {
  if (!data || !str(data.name)) return '';
  const compact = Boolean(options) && settings(options).template === 'compact';
  const word = (line, value) => (value ? `${CONTACT_WORDS[line]}: ${value}` : '');
  const field = (part, key) => (part && typeof part === 'object' ? str(part[key]) : '');
  const out = [
    data.name,
    joinParts([str(data.title), str(data.company)]),
    compact ? '' : str(data.extra),
    word('phone', field(data.phone, 'text')),
    word('mobile', field(data.mobile, 'text')),
    word('whatsapp', field(data.whatsapp, 'text')),
    word('fax', field(data.fax, 'text')),
    word('email', field(data.email, 'text')),
    word('website', field(data.website, 'href')),
    compact ? '' : word('booking', field(data.booking, 'href')),
    compact ? '' : word('address', joinParts(str(data.address).split('\n'))),
  ];
  for (const s of Array.isArray(data.social) ? data.social : []) if (s && s.id !== 'website' && str(s.name) && str(s.href)) out.push(`${s.name}: ${s.href}`);
  if (!compact && data.cta && str(data.cta.text) && str(data.cta.href)) out.push(`${data.cta.text}: ${data.cta.href}`);
  const text = out.filter(Boolean).join('\n');
  const disclaimer = str(data.disclaimer);
  // The "Made with Link To Card" line (spec-round6.md 2.14) as a link line ("Name: address", like the social links), the
  // last line, after a blank line like the disclaimer's.
  const madeWith = settings(options).madeWith ? `\n\n${MADE_WITH.text}: ${MADE_WITH.href}` : '';
  return (disclaimer ? `${text}\n\n${disclaimer}` : text) + madeWith;
}

/** The .htm file (rule A24): the fragment in a minimal UTF-8 document. */
export function htmDocument(fragment) {
  return `<!DOCTYPE html><html><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"><title>Email signature</title></head><body>${fragment == null ? '' : String(fragment)}</body></html>`;
}

// ---------------------------------------------------------------------------------------------------------------
// Colours (3.4, spec-round2.md 1.4 and 1.10)

function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const channel = (value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

/** The WCAG contrast ratio of two #rrggbb colours (1 to 21); NaN when either is not #rrggbb. */
export function contrastRatio(hexA, hexB) {
  if (typeof hexA !== 'string' || typeof hexB !== 'string' || !HEX.test(hexA) || !HEX.test(hexB)) return NaN;
  const a = luminance(hexA);
  const b = luminance(hexB);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/**
 * Our check of the three text colours: on the light (#ffffff) and on the dark (#121212) preview background, against
 * contrastLightMin and contrastDarkMin (both 4.5 since round 2; no text colour reaches 4.5 on both).
 */
export function colourChecks(options, limits) {
  const o = settings(options);
  return ['text', 'muted', 'accent'].map((role) => {
    const hex = o[role];
    const onLight = contrastRatio(hex, LIGHT_BACKGROUND);
    const onDark = contrastRatio(hex, DARK_BACKGROUND);
    return { role, hex, onLight, onDark, ok: onLight >= limits.contrastLightMin && onDark >= limits.contrastDarkMin };
  });
}

/**
 * Our check of the colour the visitor chose for icons and logos (non-text contrast, WCAG 1.4.11) on the two preview
 * backgrounds, against iconContrastMin. Without `pictures`: the colour our contact icons and our link icon are drawn in.
 * With `pictures` (signaturePictures' list): every picture drawn in a colour the visitor chose, that is our own icons
 * and each logo drawn in another colour than its brand colour (Instagram in any colour; X, TikTok and GitHub in White;
 * Pinterest in Black; LinkedIn's black or white file); onLight and onDark are the lowest of them, `hex` the colour with
 * the lowest, and `shown` says whether there is one. Logos in their brand colours are not checked: their colour is not
 * the visitor's to change. Nor is a white logo chosen for a dark background (`dark: true`, spec-round3.md 1.3).
 */
export function iconColourCheck(options, limits, pictures) {
  const o = settings(options);
  let hexes = [resolveColour('link', o).hex];
  let shown = true;
  if (Array.isArray(pictures)) {
    hexes = [];
    for (const item of pictures) {
      // A white logo chosen for a dark background (spec-round3.md 1.3) is not the Look colour: it is not checked here.
      if (!item || item.dark) continue;
      const found = item.type === 'icon' ? ICON_PATH.exec(String(item.src).replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, '')) : null;
      const glyph = found ? glyphOf(found[2]) : null;
      // A logo in its network's own colour is not checked; LinkedIn's black and white files are the colour chosen (its
      // own colour is that of its network's logo, `li`, spec-round4.md 1.1).
      const network = glyph && glyph.network ? SOCIAL_NETWORKS.find((n) => n.id === glyph.network) : null;
      const own = network && network.logo ? glyphOf(network.logo) || glyph : glyph;
      if (!glyph || (glyph.kind === 'social' && found[3] === own.brand)) continue;
      if (hexes.indexOf('#' + found[3]) === -1) hexes.push('#' + found[3]);
    }
    shown = hexes.length > 0;
    if (!shown) hexes = [resolveColour('link', o).hex];
  }
  const checks = hexes.map((hex) => ({ hex, onLight: contrastRatio(hex, LIGHT_BACKGROUND), onDark: contrastRatio(hex, DARK_BACKGROUND) }));
  const onLight = Math.min(...checks.map((c) => c.onLight));
  const onDark = Math.min(...checks.map((c) => c.onDark));
  const worst = checks.reduce((a, b) => (Math.min(b.onLight, b.onDark) < Math.min(a.onLight, a.onDark) ? b : a));
  return { hex: worst.hex, onLight, onDark, ok: onLight >= limits.iconContrastMin && onDark >= limits.iconContrastMin, shown };
}
