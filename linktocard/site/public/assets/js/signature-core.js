// /tools/email-signature-generator: the pure core of the tool (clean and check what was typed, build the
// signature's HTML, its preview and its plain text, check the colours). No DOM, no network, no storage.
//
// Build spec sections 3 and 7.2 (reports/email-signature-tool/spec.md). Every limit comes from the `limits`
// argument, the SIGNATURE object of src/config.ts that the page receives through the signature.raw.config token;
// no limit is written here. The output has no line, link or picture of Link To Card (owner decision of
// 2026-12-16): what the visitor typed is all it holds.
//
// What the builder writes is fixed by this file: tag names, attribute names and style values come from the
// fragments below, colours are checked against #rrggbb, fonts and sizes are chosen by id from fixed tables, and
// picture sizes are positive integers. Visitor text goes through escapeText, visitor values in attributes
// through escapeAttr, and every link address has passed safeUrl, emailAddress or telHref first.

export const TEMPLATES = Object.freeze(['side', 'stacked', 'divider', 'bar', 'compact']);
export const MAIL_APPS = Object.freeze(['any', 'gmail', 'outlook-classic', 'outlook-new', 'outlook-mac', 'apple-mail', 'iphone', 'thunderbird']);

/** The six web-safe font stacks (3.4), by the id the form sends. */
export const FONTS = Object.freeze({
  arial: 'Arial,Helvetica,sans-serif',
  verdana: 'Verdana,Geneva,sans-serif',
  tahoma: 'Tahoma,Geneva,sans-serif',
  trebuchet: "'Trebuchet MS',Arial,sans-serif",
  georgia: "Georgia,'Times New Roman',serif",
  courier: "'Courier New',Courier,monospace",
});

/** font-size and line-height in pixels (3.4). */
export const SIZES = Object.freeze({ small: Object.freeze([12, 16]), medium: Object.freeze([13, 18]), large: Object.freeze([14, 20]) });

export const ACCENTS = Object.freeze([
  Object.freeze({ id: 'blue', hex: '#2563eb' }),
  Object.freeze({ id: 'teal', hex: '#0f766e' }),
  Object.freeze({ id: 'green', hex: '#15803d' }),
  Object.freeze({ id: 'amber', hex: '#b45309' }),
  Object.freeze({ id: 'orange', hex: '#c2410c' }),
  Object.freeze({ id: 'violet', hex: '#7c3aed' }),
]);

/** The networks of the form, in the order their links are written (3.1); the "other" link comes after them. */
export const SOCIAL_NETWORKS = Object.freeze([
  Object.freeze({ id: 'linkedin', name: 'LinkedIn', hosts: Object.freeze(['linkedin.com']) }),
  Object.freeze({ id: 'x', name: 'X', hosts: Object.freeze(['x.com', 'twitter.com']) }),
  Object.freeze({ id: 'facebook', name: 'Facebook', hosts: Object.freeze(['facebook.com', 'fb.com']) }),
  Object.freeze({ id: 'instagram', name: 'Instagram', hosts: Object.freeze(['instagram.com']) }),
  Object.freeze({ id: 'youtube', name: 'YouTube', hosts: Object.freeze(['youtube.com', 'youtu.be']) }),
  Object.freeze({ id: 'github', name: 'GitHub', hosts: Object.freeze(['github.com']) }),
  Object.freeze({ id: 'tiktok', name: 'TikTok', hosts: Object.freeze(['tiktok.com']) }),
  Object.freeze({ id: 'whatsapp', name: 'WhatsApp', hosts: Object.freeze(['wa.me', 'whatsapp.com']) }),
]);

export const BOXES_PER_ROW = 3;

/** The words the signature holds where the visitor adds the picture in the mail app (wording W-B41). */
export const PICTURE_MARKER = '[Put your picture here]';

export const DEFAULT_OPTIONS = Object.freeze({ template: 'side', font: 'arial', size: 'medium', accent: '#2563eb', text: '#666666', muted: '#767676', socialStyle: 'text' });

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
const SOCIAL_STYLES = ['text', 'boxes'];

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
  return {
    template: oneOf(o.template, TEMPLATES, DEFAULT_OPTIONS.template),
    font: has(FONTS, o.font) ? o.font : DEFAULT_OPTIONS.font,
    size: has(SIZES, o.size) ? o.size : DEFAULT_OPTIONS.size,
    accent: hexOr(o.accent, DEFAULT_OPTIONS.accent),
    text: hexOr(o.text, DEFAULT_OPTIONS.text),
    muted: hexOr(o.muted, DEFAULT_OPTIONS.muted),
    socialStyle: oneOf(o.socialStyle, SOCIAL_STYLES, DEFAULT_OPTIONS.socialStyle),
  };
}

/** A whole number between min and max; `fallback` when the value is not a number (numeric strings are read). */
function clampInt(value, min, max, fallback) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

const INLINE_URI = /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;

/**
 * The form's raw strings (keyed by the name attributes of 3.1) and the picture made by the page, checked and
 * cleaned: { data, options, errors, notes } (7.2). A field that fails is left out and gets an error; the rest is
 * still used. Only `name` is required.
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

  let email = null;
  const emailTyped = cleanText(raw('email'));
  if (emailTyped !== '') {
    if (codePoints(emailTyped) > limits.maxEmailChars) fail('email', 'too-long');
    else email = emailAddress(emailTyped, limits) || fail('email', 'bad-email');
  }

  const websiteHref = address('website');
  const website = websiteHref ? { href: websiteHref, label: websiteLabel(websiteHref) } : null;

  const addressLines = text('address', limits.maxAddressChars, true).split('\n').filter((line) => line !== '');
  if (addressLines.length > limits.maxAddressLines) {
    const keep = Math.max(1, limits.maxAddressLines) - 1;
    addressLines.splice(keep, addressLines.length - keep, addressLines.slice(keep).join(', '));
  }
  const street = addressLines.join('\n');
  const mapHref = address('map_url');

  const social = [];
  for (const network of SOCIAL_NETWORKS) {
    const key = 'social_' + network.id;
    const href = address(key);
    if (!href) continue;
    if (socialHostOk(network.id, href)) social.push({ id: network.id, name: network.name, href });
    else fail(key, 'wrong-network');
  }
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
  const options = settings({
    template: raw('template'),
    font: raw('font'),
    size: raw('size'),
    accent: colour('accent', DEFAULT_OPTIONS.accent),
    text: colour('text_colour', DEFAULT_OPTIONS.text),
    muted: colour('muted_colour', DEFAULT_OPTIONS.muted),
    socialStyle: raw('social_style'),
  });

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
        src = safeUrl(url, { https: true }, limits);
        if (!src) fail('image_url', safeUrl(url, { https: false }, limits) ? 'needs-https' : 'bad-url');
        else if (/\.(?:svg|webp|avif)$/i.test(new URL(src).pathname)) notes.push({ field: 'image_url', code: 'image-address-type' });
      }
    } else if (delivery === 'inline' && typeof picture.dataUri === 'string' && INLINE_URI.test(picture.dataUri)) {
      src = picture.dataUri;
    }
    image = { src, width, height, alt, linkHref: website ? website.href : email ? email.href : null };
  }

  return {
    data: {
      name, title, company, extra, phone, mobile, email, website,
      address: street, mapUrl: street ? mapHref : null,
      social: social.slice(0, limits.maxSocialLinks), cta, disclaimer, image,
    },
    options,
    errors,
    notes,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The signature (3.2, 3.3) and its preview (3.7)

const TABLE = '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt">';
const LINKABLE = /^(?:https?:\/\/|mailto:|tel:)/i;
const HTTP = /^https?:\/\//i;
const SIGNATURE_SRC = /^(?:https:\/\/|data:image\/(?:png|jpeg);base64,)/;
const PREVIEW_SRC = /^(?:blob:|data:image\/(?:png|jpeg);base64,)/;

const str = (value) => (typeof value === 'string' ? value : '');
const lines = (list) => list.filter(Boolean).join('<br>');
const multilineHtml = (value) => escapeText(value).replace(/\n/g, '<br>');
const positive = (value) => (typeof value === 'number' && Number.isFinite(value) && value >= 1 ? Math.round(value) : null);

function assemble(data, options, preview) {
  const d = data;
  const o = settings(options);
  const [fs, lh] = SIZES[o.size];
  const stack = FONTS[o.font];
  const compact = o.template === 'compact';

  /** LINK of 3.2. target="_blank" only for http and https; the preview: href "#", no target, tabindex="-1". An
   * address that is not http, https, mailto or tel is never written: the words stay, without a link. */
  const link = (href, label, colour, underline) => {
    const target = str(href);
    if (!LINKABLE.test(target)) return escapeText(label);
    const style = `color:${colour};text-decoration:${underline ? 'underline' : 'none'}`;
    const open = preview ? '<a href="#" tabindex="-1"' : `<a href="${escapeAttr(target)}"${HTTP.test(target) ? ' target="_blank"' : ''}`;
    return `${open} style="${style}"><span style="${style}">${escapeText(label)}</span></a>`;
  };
  const FS = `font-family:${stack};font-size:${fs}px;line-height:${lh}px;mso-line-height-rule:exactly;color:${o.text}`;
  const sep = `<span style="color:${o.muted}">&nbsp;|&nbsp;</span>`;
  const muted = (value) => (value ? `<span style="color:${o.muted}">${escapeText(value)}</span>` : '');
  const spacer = (n, h) => `<tr><td${n > 1 ? ` colspan="${n}"` : ''} height="${h}" style="height:${h}px;font-size:1px;line-height:1px">&nbsp;</td></tr>`;
  const gap = '<td width="6" style="width:6px;font-size:1px;line-height:1px">&nbsp;</td>';

  const name = `<span style="font-size:${fs + 2}px;font-weight:bold;color:${o.accent}">${escapeText(d.name)}</span>`;
  const title = str(d.title);
  const company = str(d.company);
  const role = muted([title, company].filter(Boolean).join(', '));
  const extra = compact ? '' : muted(str(d.extra));
  const number = (p) => {
    if (!p || !str(p.text)) return '';
    const label = str(p.label) ? `<span style="color:${o.muted}">${escapeText(p.label)}&nbsp;</span>` : '';
    return label + link(p.href, p.text, o.text, false);
  };
  const phone = number(d.phone);
  const mobile = number(d.mobile);
  const email = d.email && str(d.email.text) ? link(d.email.href, d.email.text, o.text, false) : '';
  const web = d.website && str(d.website.href) ? link(d.website.href, str(d.website.label) || d.website.href, o.accent, true) : '';
  const street = compact ? '' : str(d.address);
  const addr = street ? (d.mapUrl ? link(d.mapUrl, street.replace(/\n/g, ', '), o.text, false) : multilineHtml(street)) : '';
  const social = Array.isArray(d.social) ? d.social.filter((s) => s && str(s.name)) : [];
  const style = compact ? 'text' : o.socialStyle;
  const socialText = style === 'text' ? social.map((s) => link(s.href, s.name, o.accent, false)).join(sep) : '';
  const cta = !compact && d.cta && str(d.cta.text) ? d.cta : null;
  const ctaLink = cta && cta.style !== 'button' ? `<span style="font-weight:bold">${link(cta.href, cta.text, o.accent, true)}</span>` : '';

  let after = '';
  if (cta && cta.style === 'button') {
    after += `${TABLE}${spacer(1, 8)}<tr><td bgcolor="${o.accent}" style="background-color:${o.accent};padding:6px 12px;font-family:${stack};font-size:${fs}px;line-height:${lh}px;mso-line-height-rule:exactly;font-weight:bold">${link(cta.href, cta.text, '#ffffff', false)}</td></tr></table>`;
  }
  if (style === 'boxes') {
    const boxes = social.map((s) => `<td style="border:1px solid ${o.accent};padding:2px 8px;font-family:${stack};font-size:${fs - 1}px;line-height:${lh}px;mso-line-height-rule:exactly">${link(s.href, s.name, o.accent, false)}</td>`);
    for (let i = 0; i < boxes.length; i += BOXES_PER_ROW) {
      const row = boxes.slice(i, i + BOXES_PER_ROW);
      after += `${TABLE}${spacer(row.length * 2 - 1, i === 0 ? 8 : 6)}<tr>${row.join(gap)}</tr></table>`;
    }
  }

  let img = '';
  if (d.image && !compact) {
    const width = positive(d.image.width);
    const height = positive(d.image.height);
    const src = str(d.image.src);
    if (width && height && (preview ? PREVIEW_SRC : SIGNATURE_SRC).test(src)) {
      const tag = `<img src="${escapeAttr(src)}" width="${width}" height="${height}" alt="${escapeAttr(str(d.image.alt))}" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:${width}px;height:${height}px;font-family:${stack};font-size:12px;line-height:14px;color:${o.muted}">`;
      const target = str(d.image.linkHref);
      if (!LINKABLE.test(target)) img = tag;
      else if (preview) img = `<a href="#" tabindex="-1" style="text-decoration:none">${tag}</a>`;
      else img = `<a href="${escapeAttr(target)}"${HTTP.test(target) ? ' target="_blank"' : ''} style="text-decoration:none">${tag}</a>`;
    } else {
      // No line-height here and none on the cell: Word's engine can clip a picture put on an exact-height line.
      img = `<span style="font-family:${stack};font-size:11px;color:${o.muted}">${escapeText(PICTURE_MARKER)}</span>`;
    }
  }

  const contact = [phone, mobile, email].filter(Boolean).join(sep);
  const main = lines([name, role, extra, contact, web, addr, socialText, ctaLink]) + after;
  const imageCell = (padding) => (img ? `<td valign="top" style="padding:${padding};vertical-align:top">${img}</td>` : '');
  let rows = '';
  let cols = 1;
  if (o.template === 'side') {
    cols = img ? 2 : 1;
    rows = `<tr>${imageCell('0 12px 0 0')}<td valign="top" style="padding:0;vertical-align:top;${FS}">${main}</td></tr>`;
  } else if (o.template === 'stacked') {
    rows = `${img ? `<tr><td style="padding:0 0 8px 0">${img}</td></tr>` : ''}<tr><td style="padding:0;${FS}">${main}</td></tr>`;
  } else if (o.template === 'divider') {
    cols = img ? 3 : 2;
    const left = lines([name, muted(title), muted(company), extra]);
    const right = lines([phone, mobile, email, web, addr, socialText, ctaLink]) + after;
    rows = `<tr>${imageCell('0 12px 0 0')}<td valign="top" style="padding:0 12px 0 0;vertical-align:top;${FS}">${left}</td><td valign="top" style="padding:0 0 0 12px;vertical-align:top;border-left:2px solid ${o.accent};${FS}">${right}</td></tr>`;
  } else if (o.template === 'bar') {
    cols = img ? 3 : 2;
    rows = `<tr><td width="4" bgcolor="${o.accent}" style="width:4px;background-color:${o.accent};font-size:1px;line-height:1px">&nbsp;</td><td valign="top" style="padding:0 0 0 12px;vertical-align:top;${FS}">${main}</td>${imageCell('0 0 0 16px')}</tr>`;
  } else {
    const first = [name, role].filter(Boolean).join(sep);
    const second = [phone, mobile, email, web].filter(Boolean).join(sep);
    rows = `<tr><td style="padding:0;${FS}">${lines([first, second, socialText])}</td></tr>`;
  }
  const disclaimer = str(d.disclaimer);
  if (disclaimer) {
    rows += `<tr><td${cols > 1 ? ` colspan="${cols}"` : ''} style="padding:10px 0 0 0;font-family:${stack};font-size:11px;line-height:15px;mso-line-height-rule:exactly;color:${o.muted}">${multilineHtml(disclaimer)}</td></tr>`;
  }
  return `${TABLE}${rows}</table>`;
}

/** The HTML fragment of 3.3, on one line; '' without a name. The picture is written only with an https or a PNG or
 * JPEG data: source; otherwise the marker stands in its place. */
export function buildSignature(data, options) {
  return data && str(data.name) ? assemble(data, options, false) : '';
}

/** The preview of 3.7: the same fragment with every href "#", no target and tabindex="-1" on every link, and the
 * picture from `previewSrc` (a blob: URL or a PNG or JPEG data: URI; otherwise the marker). '' without a name. */
export function buildPreview(data, options, previewSrc) {
  if (!data || !str(data.name)) return '';
  const usable = typeof previewSrc === 'string' && PREVIEW_SRC.test(previewSrc);
  const image = data.image ? { ...data.image, src: usable ? previewSrc : null } : null;
  return assemble({ ...data, image }, options, true);
}

/**
 * The plain-text version of 3.10: one line per part, no "-- " line, no picture line. '' without a name. With the
 * options of the signature, the parts its layout leaves out (compact: the extra line, the address, the call to
 * action) are left out here too.
 */
export function buildPlainText(data, options) {
  if (!data || !str(data.name)) return '';
  const compact = Boolean(options) && settings(options).template === 'compact';
  const number = (p) => (p && str(p.text) ? (str(p.label) ? `${p.label} ${p.text}` : p.text) : '');
  const out = [
    data.name,
    [str(data.title), str(data.company)].filter(Boolean).join(', '),
    compact ? '' : str(data.extra),
    [number(data.phone), number(data.mobile), data.email ? str(data.email.text) : ''].filter(Boolean).join(' | '),
    data.website ? str(data.website.href) : '',
    compact ? '' : str(data.address).split('\n').filter(Boolean).join(', '),
  ];
  for (const s of Array.isArray(data.social) ? data.social : []) if (s && str(s.name) && str(s.href)) out.push(`${s.name}: ${s.href}`);
  if (!compact && data.cta && str(data.cta.text) && str(data.cta.href)) out.push(`${data.cta.text}: ${data.cta.href}`);
  const text = out.filter(Boolean).join('\n');
  const disclaimer = str(data.disclaimer);
  return disclaimer ? `${text}\n\n${disclaimer}` : text;
}

/** The .htm file (rule A24): the fragment in a minimal UTF-8 document. */
export function htmDocument(fragment) {
  return `<!DOCTYPE html><html><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"><title>Email signature</title></head><body>${fragment == null ? '' : String(fragment)}</body></html>`;
}

// ---------------------------------------------------------------------------------------------------------------
// Colours (3.4)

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

/** Our check of the three colours: on the light and on the dark preview background, against the two thresholds. */
export function colourChecks(options, limits) {
  const o = settings(options);
  return ['text', 'muted', 'accent'].map((role) => {
    const hex = o[role];
    const onLight = contrastRatio(hex, LIGHT_BACKGROUND);
    const onDark = contrastRatio(hex, DARK_BACKGROUND);
    return { role, hex, onLight, onDark, ok: onLight >= limits.contrastLightMin && onDark >= limits.contrastDarkMin };
  });
}
