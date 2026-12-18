// /tools/email-signature-generator: the page script. Wiring only: it connects the form, the preview, the meter, the
// copy buttons and the "Shrink a signature you have" panel to the signature-*.js modules, which do the work.
// Build spec sections 3 to 6 and 7.5 (reports/email-signature-tool/spec.md), the round 2 addendum
// (reports/email-signature-tool/spec-round2.md 3.6: contact icons and labels, flags, logos, fonts, colour notes, plurals)
// and the round 3 addendum (spec-round3.md 3.5: the logo size slider, the choices for a dark background, previews scaled
// down to fit their box). Round 5 (spec-round5.md 1.1): every logo is drawn at the slider's size, so the page has no
// choice or note about a network's smallest size any more.
//
// Nothing the visitor types, pastes or picks leaves the page: there is no request in this file, no storage, and every
// text is set with textContent. The one link the page writes from what was typed is "Open the picture address" under a
// converted Google Drive or Dropbox address (spec-round6.md 2.4); the visitor opens it, in a new tab, with
// rel="noopener noreferrer"; the page itself never loads it. The one thing the page loads because of a choice is the
// icon, logo and flag pictures the visitor adds: the preview frame loads them from this site, at addresses that name
// only the icon, its colour and size, or a country (spec-round2.md 1.16). The forms are method="dialog" and every
// submit is cancelled first thing, so even Enter in a text box sends nothing. Every sentence comes from
// signature-messages.js or signature-guides.js by its wording id, and every limit from the page's data-config (the
// SIGNATURE object of src/config.ts).
//
// What a browser can do and the tests' fake page cannot (frames, canvas, files, the clipboard) is reached through
// `deps`, which start() merges over the defaults below; tests/node/signature-page.test.ts passes fakes. The script
// stays inside the DOM surface of tests/node/helpers/fake-dom.ts: no classList, no removeEventListener, no
// document.body, and each listener is on the element an event is fired on.

import * as core from './signature-core.js';
import * as meter from './signature-meter.js';
import * as lint from './signature-lint.js';
import * as messages from './signature-messages.js';
import * as guides from './signature-guides.js';
import * as clipboard from './signature-clipboard.js';
import * as images from './signature-images.js';
import * as look from './signature-look.js';
import * as shrink from './signature-shrink.js';

/** The preview is drawn this long after the last change (the meter at once). */
const PREVIEW_DELAY_MS = 120;
/** Typing in the SHRINK box is read after this pause. */
const TYPING_PAUSE_MS = 300;
/** The status region announces the meter's headline at most this often. */
const STATUS_GAP_MS = 2000;

/** The form's text boxes (table 3.1, spec-round2.md 3.6), in the order of the form. */
const TEXT_FIELDS = [
  'name', 'title', 'company', 'extra', 'phone', 'phone_label', 'mobile', 'mobile_label', 'fax', 'email', 'website', 'booking', 'address', 'map_url',
  'social_linkedin', 'social_x', 'social_facebook', 'social_instagram', 'social_youtube', 'social_github', 'social_tiktok', 'social_whatsapp',
  'social_telegram', 'social_pinterest', 'social_snapchat', 'social_threads', 'social_discord',
  'social_custom_label', 'social_custom_url', 'cta_text', 'cta_url', 'disclaimer',
];
/** The lists and colour boxes the builder reads (by value). */
const VALUE_FIELDS = [
  'mail_app', 'font', 'name_font', 'accent', 'text_colour', 'muted_colour', 'icon_hex', 'social_icon_px',
  'flag_phone', 'flag_mobile', 'flag_whatsapp', 'flag_fax', 'flag_place_country',
];
/** The choices the builder reads (by the checked radio). */
const RADIO_FIELDS = ['template', 'size', 'name_weight', 'social_style', 'icon_colour', 'cta_style', 'contact_marks', 'whatsapp_show', 'flag_place'];
/** The tick boxes the builder reads, sent as 'on' or 'off' (a missing mark, or a missing made_with, the "Made with Link To
 * Card" line of spec-round6.md 2.14, counts as on in the builder). */
const CHECK_FIELDS = [
  'social_website', 'flags', 'made_with',
  'mark_company', 'mark_phone', 'mark_mobile', 'mark_whatsapp', 'mark_fax', 'mark_email', 'mark_website', 'mark_booking', 'mark_address',
];
/** Fields that can show an error or a note next to them. */
const MESSAGE_FIELDS = TEXT_FIELDS.concat(['accent', 'text_colour', 'muted_colour', 'icon_hex', 'image_url', 'image_alt']);
/** The limit of each field, for "This is longer than {max} characters" (W-B15). */
const MAX_KEY = {
  name: 'maxNameChars', title: 'maxLineChars', company: 'maxLineChars', extra: 'maxLineChars', phone_label: 'maxLabelChars',
  mobile_label: 'maxLabelChars', phone: 'maxPhoneChars', mobile: 'maxPhoneChars', fax: 'maxPhoneChars', email: 'maxEmailChars', address: 'maxAddressChars',
  social_custom_label: 'maxCustomLabelChars', cta_text: 'maxCtaChars', disclaimer: 'maxDisclaimerChars', image_alt: 'maxAltChars',
};
/** A WhatsApp box that holds a number (not a link) is limited like a phone number. */
const NUMBER_LIKE = /^[+\d\s()./-]+$/;
const COLOUR_FIELD = { accent: 'accent', text: 'text_colour', muted: 'muted_colour' };
const HEX = /^#[0-9a-f]{6}$/i;
/** The dark preview paper, the background the dark-mode checks use (spec-round2.md 1.10; signature-look.js DARK). */
const DARK_PAPER = '#121212';
/**
 * Count words (spec-round2.md 1.11): the wording ids of the form for 1 and of the form for any other number. Every count
 * the page writes goes through messages.counted() with one of these, or with a sentence's own singular id.
 */
const COUNT = {
  chars: ['W-N1', 'W-N2'], links: ['W-N3', 'W-N4'], emails: ['W-N5', 'W-N6'], days: ['W-N7', 'W-N8'], rules: ['W-N9', 'W-N10'],
  px: ['W-N11', 'W-N12'], parts: ['W-N13', 'W-N14'], pictures: ['W-N15', 'W-N16'],
};
/** The numbers a flag can stand before (select flag_<line>), and the note under each select. */
const FLAG_LINES = ['phone', 'mobile', 'whatsapp', 'fax'];
const COUNTRY_SELECTS = ['flag_phone', 'flag_mobile', 'flag_whatsapp', 'flag_fax', 'flag_place_country'];
/** A note under a font list for the fonts that need one (spec-round2.md 1.9). */
const FONT_NOTE = { helvetica: 'W-I43', segoe: 'W-I44', system: 'W-I45' };
/** A contrast ratio below a minimum, with one decimal; rounded down when rounding would make it read as the minimum
 * (4.488 is "4.4", not "4.5", under a minimum of 4.5; 3.25 stays "3.3"). */
const ratioBelow = (ratio, min) => (Number(ratio.toFixed(1)) >= min ? (Math.floor(ratio * 10) / 10).toFixed(1) : ratio.toFixed(1));

const DELIVERY_WORD = { hosted: 0, mailapp: 1, inline: 2 };
/** The service names of W-B96, by the service pictureLink names (spec-round6.md 2.4). */
const SERVICE_WORD = { drive: 0, dropbox: 1, onedrive: 2, sharepoint: 3, photos: 4, icloud: 5, box: 6 };
/** The warnings under a converted picture link, in order: sharing, (Drive) not documented, deleting, the small picture. */
const LINK_WARNINGS = { drive: ['W-B86', 'W-B88', 'W-B89', 'W-B90'], dropbox: ['W-B87', 'W-B89', 'W-B90'] };
const BAND_INDEX = { good: 0, warn: 1, heavy: 2 };
const BAND_CLASS = { good: 'cl-pass', warn: 'cl-warn', heavy: 'cl-fail' };
const BAND_BADGE = { good: 'badge badge-ok', warn: 'badge badge-warn', heavy: 'badge badge-danger' };
const BAND_ICON = { good: '✓', warn: '!', heavy: '✕' };
const STEP_IDS = ['editor-css', 'copy-residue', 'colours', 'whitespace', 'spans', 'classes', 'images'];
const WEIGHT_ORDER = ['office', 'comments', 'style-blocks', 'inline-styles', 'data-images', 'attributes', 'removed-elements', 'whitespace', 'text', 'markup'];
const PICTURE_ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,image/bmp';

function defaultDeps() {
  return {
    core, meter, lint, messages, guides, clipboard, images, look, shrink,
    readFile: (file) => file.arrayBuffer().then((buffer) => new Uint8Array(buffer)),
    objectUrl: (bytes, mime) => URL.createObjectURL(new Blob([bytes], { type: mime })),
    revokeUrl: (url) => URL.revokeObjectURL(url),
    later: (fn, ms) => setTimeout(fn, ms),
    cancel: (id) => clearTimeout(id),
    // The page's own origin: the signature's icon and flag addresses point at it (spec-round2.md 1.1).
    origin: typeof location !== 'undefined' && location && typeof location.origin === 'string' ? location.origin : '',
  };
}

/** Wires both panels of the page. `deps` replaces any of the defaults (the tests pass fakes). */
export function start(deps = {}) {
  const d = { ...defaultDeps(), ...deps };
  const root = document.getElementById('sig-app');
  if (!root) return null;
  const $ = (id) => document.getElementById(id);
  const buildForm = $('sig-form');
  const shrinkForm = $('sig-shrink-form');
  // First of all: neither form can be sent anywhere, whatever is pressed (6.1).
  for (const form of [buildForm, shrinkForm]) if (form) form.addEventListener('submit', (event) => event.preventDefault());

  let limits;
  try {
    limits = JSON.parse(root.dataset.config || '');
  } catch {
    return null;
  }
  const { message, part, CODE_IDS, counted, bytesPart } = d.messages;
  const count = (n) => d.meter.formatCount(n);
  /** A count with its word in the right form ("1 link", "2 links"): `words` is one entry of COUNT. */
  const many = (n, words) => counted(n, words[0], words[1]);
  const size = (n) => d.meter.formatBytes(n);
  const kb = (bytes) => count(Math.round(bytes / 1024));
  /** A picture link's service by its name in W-B96 (spec-round6.md 2.4). */
  const serviceName = (service) => part('W-B96', SERVICE_WORD[service]);
  const status = $('sig-status');

  /* ------------------------------------------------------------------ small DOM helpers */

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }
  const para = (text, className) => el('p', className || '', text);
  const tag = (text) => el('span', 'badge', text);
  function controlOf(form, name) {
    const control = form.elements[name];
    return control && typeof control.getAttribute === 'function' ? control : null;
  }
  function value(form, name) {
    const control = controlOf(form, name);
    return control ? String(control.value) : '';
  }
  function setValue(form, name, text) {
    const control = controlOf(form, name);
    if (control) control.value = text;
  }
  function checked(form, name) {
    const control = controlOf(form, name);
    return Boolean(control && control.checked);
  }
  function radios(form, name) {
    return Array.from(form.querySelectorAll(`input[name="${name}"]`));
  }
  function radio(form, name) {
    for (const input of radios(form, name)) if (input.checked) return input.value;
    return '';
  }
  function setRadio(form, name, wanted) {
    for (const input of radios(form, name)) input.checked = input.value === wanted;
  }
  function number(form, name) {
    const text = value(form, name).trim();
    if (text === '') return null;
    const n = Number(text);
    return Number.isFinite(n) ? n : null;
  }
  function describe(control, id) {
    const ids = (control.getAttribute('aria-describedby') || '').split(' ').filter(Boolean);
    if (ids.indexOf(id) === -1) ids.push(id);
    control.setAttribute('aria-describedby', ids.join(' '));
  }
  function selectContents(node) {
    try {
      const details = node.closest('details');
      if (details) details.open = true;
      const range = document.createRange();
      range.selectNodeContents(node);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    } catch {
      // Nothing more to do: the message says where the code is.
    }
  }
  function showAlert(box, text) {
    box.textContent = text;
    box.hidden = false;
    box.focus();
  }

  /* ------------------------------------------------------------------ the status region (6.4) */

  const announcer = { key: '', at: 0, timer: null };
  function announce(text) {
    if (announcer.timer !== null) {
      d.cancel(announcer.timer);
      announcer.timer = null;
    }
    announcer.at = Date.now();
    if (status) status.textContent = text;
  }
  /** The meter's headline, at most once every STATUS_GAP_MS and only when the band or the rounded KB changed. */
  function announceHeadline(text, key) {
    if (key === announcer.key) return;
    announcer.key = key;
    const wait = STATUS_GAP_MS - (Date.now() - announcer.at);
    if (announcer.timer !== null) d.cancel(announcer.timer);
    announcer.timer = null;
    const go = () => {
      announcer.timer = null;
      announcer.at = Date.now();
      if (status) status.textContent = text;
    };
    if (wait <= 0) go();
    else announcer.timer = d.later(go, wait);
  }

  /* ------------------------------------------------------------------ tabs (ARIA tabs pattern) */

  const tabs = [$('sig-tab-build'), $('sig-tab-shrink')];
  const panels = [$('sig-panel-build'), $('sig-panel-shrink')];
  function selectTab(index, focus) {
    tabs.forEach((tab, i) => {
      const on = i === index;
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.setAttribute('tabindex', on ? '0' : '-1');
      panels[i].hidden = !on;
    });
    if (focus) tabs[index].focus();
    // A preview that loaded while its panel was hidden had no box to fit: the shown ones are fitted again.
    refitFrames();
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectTab(index, false));
    tab.addEventListener('keydown', (event) => {
      const key = event.key;
      let next = null;
      if (key === 'ArrowRight' || key === 'ArrowDown') next = (index + 1) % tabs.length;
      else if (key === 'ArrowLeft' || key === 'ArrowUp') next = (index + tabs.length - 1) % tabs.length;
      else if (key === 'Home') next = 0;
      else if (key === 'End') next = tabs.length - 1;
      if (next === null) return;
      if (typeof event.preventDefault === 'function') event.preventDefault();
      selectTab(next, true);
    });
  });

  /* ------------------------------------------------------------------ the size meter (section 4), shared by both panels */

  function headlineText(m, pictures) {
    const base = { chars: many(m.chars, COUNT.chars), htmlBytes: size(m.htmlBytes) };
    if (pictures === 0) return message('W-M2', base);
    if (m.unmeasuredImages > 0) return message('W-M1b', { ...base, n: count(m.unmeasuredImages) });
    return message('W-M1', { ...base, imageBytes: size(m.imageBytes) });
  }
  function renderBar(bar, m) {
    const heavy = limits.htmlHeavyChars;
    const band = d.meter.band(m.chars, limits.htmlGoodChars, heavy);
    bar.setAttribute('max', String(heavy));
    bar.setAttribute('value', String(Math.min(m.chars, heavy)));
    bar.className = band === 'warn' ? 'meter meter-warn' : band === 'heavy' ? 'meter meter-danger' : 'meter';
    return band;
  }
  /** One row of a <dl class="facts">: the label, then each line as a paragraph; `estimate` adds the tag (W-M9). */
  function fact(label, lines, estimate) {
    const dd = el('dd');
    lines.forEach((line, index) => {
      const p = para(line);
      if (estimate && index === 0) p.append(' ', tag(message('W-M9')));
      dd.append(p);
    });
    return [el('dt', '', label), dd];
  }
  function yearLines(m, perDay, days, gb) {
    const low = d.meter.perYear(m.minPerEmail, perDay, days, limits);
    const high = d.meter.perYear(m.maxPerEmail, perDay, days, limits);
    const out = [];
    if (low !== null && high !== null) {
      const one = low === high;
      out.push(one
        ? message('W-M20', { emails: many(perDay, COUNT.emails), days: many(days, COUNT.days), total: size(low) })
        : message('W-M21', { emails: many(perDay, COUNT.emails), days: many(days, COUNT.days), totalLinked: size(low), totalEmbedded: size(high) }));
      const shareLow = d.meter.shareOfMailbox(low, gb, limits);
      const shareHigh = d.meter.shareOfMailbox(high, gb, limits);
      if (shareLow !== null && shareHigh !== null) {
        out.push(one
          ? message('W-M22', { percent: d.meter.formatPercent(shareLow), gb: count(gb) })
          : message('W-M22b', { percentLinked: d.meter.formatPercent(shareLow), percentEmbedded: d.meter.formatPercent(shareHigh), gb: count(gb) }));
      }
    }
    return out;
  }
  /** True when a number for the year is typed but outside its range, or emails per day are given without days. */
  function yearOutOfRange(perDay, days, gb) {
    const outside = (n, max) => n !== null && !(n >= 1 && n <= max);
    return outside(perDay, limits.maxEmailsPerDay) || outside(days, limits.maxDaysPerYear) || outside(gb, limits.maxMailboxGb) || (perDay !== null && days === null);
  }
  function renderYear(box, m, perDay, days, gb) {
    const lines = yearLines(m, perDay, days, gb).map((line) => {
      const p = para(line);
      p.append(' ', tag(message('W-M9')));
      return p;
    });
    // A number outside its range gives no year line: the page says why instead of leaving the line out silently.
    if (yearOutOfRange(perDay, days, gb)) {
      lines.unshift(para(message('W-M43', { maxEmails: count(limits.maxEmailsPerDay), maxDays: count(limits.maxDaysPerYear), maxGb: count(limits.maxMailboxGb) }), 'hint'));
    }
    box.replaceChildren(
      ...lines,
      para(message('W-M23'), 'hint'),
      para(message('W-M25'), 'hint'),
      para(message('W-M26', { headerBytes: count(limits.mimeHeaderBytes) }), 'hint'),
    );
  }
  /** A <li class="cl-item"> of a checklist: its icon (hidden from screen readers) and a body with its title. */
  function checkItem(className, iconText, title) {
    const li = el('li', `cl-item ${className}`.trim());
    const icon = el('span', 'cl-icon', iconText);
    icon.setAttribute('aria-hidden', 'true');
    const body = el('div', 'cl-body');
    body.append(para(title, 'cl-title'));
    li.append(icon, body);
    return { li, body };
  }
  function budgetItem(text, band, detail) {
    const { li, body } = checkItem(band ? BAND_CLASS[band] : '', band ? BAND_ICON[band] : '·', text);
    if (band) {
      const word = para('', 'cl-detail');
      word.append(el('span', BAND_BADGE[band], part('W-M3', BAND_INDEX[band])));
      body.append(word);
    }
    if (detail) body.append(para(detail, 'cl-detail'));
    return li;
  }
  /** The size guide (4.3): only the rows that apply; a picture without bytes reads "not measured" and has no band. */
  function renderBudget(list, m, extra, kinds) {
    const rows = d.meter.budget(m, extra, limits);
    const items = [];
    for (const row of rows) {
      if (row.id === 'html') {
        items.push(budgetItem(message('W-M31', { chars: many(row.value, COUNT.chars), htmlGoodChars: count(limits.htmlGoodChars), htmlHeavyChars: count(limits.htmlHeavyChars) }), row.band));
      } else if (row.id === 'image') {
        const linked = kinds[row.index] !== 'embedded' ? message('W-M36') : '';
        items.push(row.value === null
          ? budgetItem(message('W-M32b'), null, linked)
          : budgetItem(message('W-M32', { bytes: size(row.value), imageGoodKb: kb(limits.imageGoodBytes), imageHeavyKb: kb(limits.imageHeavyBytes) }), row.band, linked));
      } else if (row.id === 'images' && row.value !== null) {
        items.push(budgetItem(message('W-M33', { bytes: size(row.value), imagesGoodKb: kb(limits.imagesGoodBytes), imagesHeavyKb: kb(limits.imagesHeavyBytes) }), row.band));
      } else if (row.id === 'per-email' && row.value !== null) {
        items.push(budgetItem(message('W-M34', { bytes: size(row.value), perEmailGoodKb: kb(limits.perEmailGoodBytes), perEmailHeavyKb: kb(limits.perEmailHeavyBytes) }), row.band));
      } else if (row.id === 'width' && row.value !== null) {
        // W-M35b when a paragraph (a disclaimer) is held to the rest's width (spec-round6.md 1.2, 1.3).
        items.push(budgetItem(message(extra.widthHeld ? 'W-M35b' : 'W-M35', { px: many(Math.round(row.value), COUNT.px), maxWidthPx: count(limits.maxWidthPx) }), row.band));
      }
    }
    list.replaceChildren(...items);
  }
  function renderLimits(box, m) {
    box.replaceChildren(
      para(message('W-M40', { gmailChars: count(limits.gmailSignatureChars), chars: count(m.chars) })),
      para(message('W-M41', { exchangeChars: count(limits.exchangeDisclaimerChars), chars: count(m.chars) })),
    );
  }

  /* ================================================================== BUILD */

  const form = buildForm;
  const ui = {
    example: $('sig-example'), clear: $('sig-clear'),
    imageInput: $('sig-image-input'), imageDrop: $('sig-image-drop'), imageResult: $('sig-image-result'), imageError: $('sig-image-error'),
    imageName: $('sig-image-name'), imageDetail: $('sig-image-detail'), imageSettings: $('sig-image-settings'),
    imageDownload: $('sig-image-download'), imageRemove: $('sig-image-remove'),
    delivery: $('sig-delivery'), deliveryNote: $('sig-delivery-note'), scale2: $('sig-scale2'), iphoneNote: $('sig-iphone-note'),
    socialTotal: $('sig-social-total'), colourNote: $('sig-colour-note'), imageLink: $('sig-image-link'),
    marksLines: $('sig-marks-lines'), flagsPickers: $('sig-flags-pickers'), flagPlaceCountry: $('sig-flag-place-country'),
    flagNotes: { phone: $('sig-flag-note-phone'), mobile: $('sig-flag-note-mobile'), whatsapp: $('sig-flag-note-whatsapp'), fax: $('sig-flag-note-fax') },
    logoOptions: $('sig-logo-options'), iconHexRow: $('sig-icon-hex-row'), iconColourNote: $('sig-icon-colour-note'), iconKeptNote: $('sig-icon-kept-note'),
    logoPx: $('sig-logo-px'), logoDark: $('sig-logo-dark'), logoDarkNote: $('sig-logo-dark-note'),
    logoWhiteNote: $('sig-logo-white-note'), logoTileNote: $('sig-logo-tile-note'), previewFitNote: $('sig-preview-fit-note'),
    fontNote: $('sig-font-note'), nameFontNote: $('sig-name-font-note'), whatsappHint: $('sig-h-social_whatsapp'),
    preview: $('sig-preview'), previewEmpty: $('sig-preview-empty'), previewNote: $('sig-preview-note'),
    meter: $('sig-meter'), meterMore: $('sig-meter-more'), bar: $('sig-meter-bar'), headline: $('sig-meter-headline'), gmail: $('sig-meter-gmail'), facts: $('sig-meter-facts'),
    year: $('sig-meter-year'), budget: $('sig-meter-budget'), limits: $('sig-meter-limits'),
    steps: $('sig-steps'), stepsDownload: $('sig-steps-download'),
    copyRendered: $('sig-copy-rendered'), copyHtml: $('sig-copy-html'), copyText: $('sig-copy-text'), downloadHtm: $('sig-download-htm'),
    actionNote: $('sig-action-note'), error: $('sig-error'),
    guideTitle: $('sig-guide-title'), guideSteps: $('sig-guide-steps'), guideNotes: $('sig-guide-notes'),
    source: $('sig-source-code'), plain: $('sig-plain-code'),
  };
  const limitsBody = el('div', 'stack');
  ui.limits.append(limitsBody);

  const state = {
    norm: null, html: '', text: '', mailApp: null, delivery: null, widthPx: null, widthHeld: false, previewTimer: null,
    touched: new Set(), shown: new Set(), slots: {}, statusText: '', statusFor: null, pictureShown: false,
    // Our icon, logo and flag pictures in the signature (core.signaturePictures): what the meter counts.
    pictures: [],
    // The service and address the picture link note was built for (spec-round6.md 2.4); '' while it is hidden.
    linkNote: '',
  };
  // The country lists (spec-round2.md 1.8): an <option> per country, kept per list so a list can be re-ordered (the
  // countries of a shared calling code first) without making them again; the lists the visitor changed by hand.
  const countries = { names: new Map(), lists: {}, order: {}, touched: new Set() };
  ui.whatsappHint.textContent = message('W-I10');
  const picture = { original: null, result: null, previewUrl: '', dataUri: '', run: 0, autoAlt: '', altTouched: false, remakeTimer: null, thumb: null };

  /* ---------------- field messages (6.4: errors on blur and on change, not on every key) */

  function slot(field, kind) {
    const key = `${kind}:${field}`;
    if (state.slots[key]) return state.slots[key];
    const control = controlOf(form, field);
    if (!control) return null;
    const host = control.closest('.field') || control.parentElement;
    const node = el('p', kind === 'error' ? 'field-error' : 'hint');
    const id = `sig-${kind}-${field}`;
    node.setAttribute('id', id);
    node.hidden = true;
    host.append(node);
    describe(control, id);
    state.slots[key] = node;
    return node;
  }
  function setSlot(field, kind, text) {
    const existing = state.slots[`${kind}:${field}`];
    if (!text && !existing) return;
    const node = existing || slot(field, kind);
    if (!node) return;
    node.textContent = text;
    node.hidden = !text;
    if (kind === 'error') {
      const control = controlOf(form, field);
      if (control) {
        if (text) control.setAttribute('aria-invalid', 'true');
        else control.removeAttribute('aria-invalid');
      }
    }
  }
  function networkName(field) {
    const id = field.replace(/^social_/, '');
    const network = d.core.SOCIAL_NETWORKS.find((item) => item.id === id);
    return network ? network.name : id;
  }
  function maxKey(field) {
    if (field === 'social_whatsapp' && NUMBER_LIKE.test(value(form, field).trim())) return 'maxPhoneChars';
    return MAX_KEY[field] || 'maxUrlChars';
  }
  function errorText(error) {
    const field = error.field;
    switch (error.code) {
      case 'required': return field === 'image_url' ? message('W-B70') : message('W-B11');
      case 'too-long': return message('W-B15', { max: count(limits[maxKey(field)]) });
      case 'bad-url': return field === 'image_url' ? message('W-B14') : message('W-B13');
      case 'needs-https': return message('W-B14');
      case 'bad-email': return message('W-B12');
      case 'bad-colour': return message('W-B82');
      case 'needs-both': return field.indexOf('cta_') === 0 ? message('W-B24') : message('W-B83');
      case 'wrong-network': return message('W-B29', { network: networkName(field) });
      case 'bad-whatsapp': return message('W-I60');
      case 'bad-telegram': return message('W-I61');
      // A picture link that cannot show a picture (spec-round6.md 2.3, 2.4).
      case 'link-unusable': return message('W-B93', { service: serviceName(error.service) });
      case 'link-folder': return message('W-B94', { service: serviceName(error.service) });
      case 'link-not-file': return message('W-B95');
      case 'link-not-share': return message('W-B97');
      default: return '';
    }
  }
  /** The sentence of a note core gives next to a field (not an error: the signature still builds). */
  function noteText(note) {
    if (note.code === 'phone-not-linked') return message('W-B16');
    if (note.code === 'image-address-type') return message('W-B76');
    if (note.code === 'whatsapp-no-number') return message('W-I62');
    return '';
  }
  function renderFieldMessages(norm, kind) {
    const errors = {};
    for (const error of norm.errors) if (!errors[error.field]) errors[error.field] = error;
    const notes = {};
    for (const note of norm.notes) if (!notes[note.field]) notes[note.field] = note;
    // The text colours (spec-round2.md 1.10): below the minimum on white, W-B26; on the dark paper, W-B27. No colour
    // passes both, so W-B27b says why once; W-B28 says the colours pass on white when none is below that minimum.
    let lightOk = true;
    let darkWarned = false;
    for (const check of d.core.colourChecks(norm.options, limits)) {
      const lines = [];
      if (check.onLight < limits.contrastLightMin) {
        lightOk = false;
        lines.push(message('W-B26', { ratio: ratioBelow(check.onLight, limits.contrastLightMin), min: String(limits.contrastLightMin) }));
      }
      if (check.onDark < limits.contrastDarkMin) {
        darkWarned = true;
        lines.push(message('W-B27', { dark: DARK_PAPER, ratio: ratioBelow(check.onDark, limits.contrastDarkMin), min: String(limits.contrastDarkMin) }));
      }
      if (lines.length > 0) notes[COLOUR_FIELD[check.role]] = { text: lines.join(' ') };
    }
    const colourLines = [];
    if (lightOk) colourLines.push(para(message('W-B28'), 'hint'));
    if (darkWarned) colourLines.push(para(message('W-B27b', { min: String(limits.contrastDarkMin), dark: DARK_PAPER }), 'hint'));
    ui.colourNote.replaceChildren(...colourLines);
    for (const field of MESSAGE_FIELDS) {
      const error = errors[field];
      const visible = Boolean(error) && state.touched.has(field) && (kind !== 'input' || state.shown.has(field));
      if (visible) state.shown.add(field);
      else state.shown.delete(field);
      setSlot(field, 'error', visible ? errorText(error) : '');
      const note = notes[field];
      setSlot(field, 'note', note ? note.text || noteText(note) : '');
    }
  }

  /* ---------------- the mail app and the picture's delivery (3.7) */

  function optionText(select, wanted) {
    const option = select ? select.querySelector(`option[value="${wanted}"]`) : null;
    return option ? option.textContent : wanted;
  }
  function deliveryLabel(delivery) {
    const span = ui.delivery.querySelector(`label[data-delivery="${delivery}"] span`);
    return span ? span.textContent : delivery;
  }
  /**
   * Shows the choices a mail app offers; a choice that is no longer offered is switched to the default (W-B79).
   * Returns the W-B79 sentence when it was said ('' otherwise), for the status line under the buttons too.
   */
  function applyMailApp(app, announceSwitch) {
    const choices = d.core.deliveryChoices(app, limits);
    for (const label of ui.delivery.querySelectorAll('label[data-delivery]')) label.hidden = choices.offered.indexOf(label.getAttribute('data-delivery')) === -1;
    ui.scale2.hidden = !choices.scale2Offered;
    ui.iphoneNote.hidden = app !== 'iphone';
    const current = radio(form, 'image_delivery');
    if (choices.offered.indexOf(current) === -1) {
      setRadio(form, 'image_delivery', choices.fallback);
      if (announceSwitch) {
        const text = message('W-B79', { choice: deliveryLabel(choices.fallback), mailApp: optionText(controlOf(form, 'mail_app'), app) });
        announce(text);
        return text;
      }
    }
    return '';
  }
  function renderDeliveryNote(delivery) {
    for (const block of ui.deliveryNote.querySelectorAll('[data-delivery]')) block.hidden = block.getAttribute('data-delivery') !== delivery;
  }
  function pictureScale() {
    if (radio(form, 'image_delivery') === 'hosted') return 2;
    const choices = d.core.deliveryChoices(value(form, 'mail_app'), limits);
    return choices.scale2Offered && checked(form, 'image_scale2') ? 2 : 1;
  }
  function pictureWidth() {
    const n = number(form, 'image_width');
    if (n === null) return limits.imageDefaultWidthPx;
    return Math.min(limits.imageMaxWidthPx, Math.max(limits.imageMinWidthPx, Math.round(n)));
  }

  /* ---------------- the picture (3.7, 5.4) */

  function imageErrorId(error) {
    const code = error && typeof error.code === 'string' ? error.code : '';
    return CODE_IDS.imageError[code] || 'W-B49';
  }
  function showImageError(id) {
    showAlert(ui.imageError, message(id, { maxImageMb: count(limits.maxImageFileBytes / (1024 * 1024)), maxImageMegapixels: count(limits.maxImagePixels / 1000000) }));
  }
  async function pickPicture(file) {
    if (!file) return;
    ui.imageError.hidden = true;
    if (typeof file.size === 'number' && file.size > limits.maxImageFileBytes) {
      showImageError('W-B48');
      return;
    }
    let bytes;
    let sniffed;
    try {
      bytes = await d.readFile(file);
      sniffed = d.images.sniffImage(bytes);
    } catch {
      showImageError('W-B49');
      return;
    }
    if (!sniffed) {
      showImageError('W-B47');
      return;
    }
    if (sniffed.width * sniffed.height > limits.maxImagePixels) {
      showImageError('W-B48');
      return;
    }
    if (picture.previewUrl) d.revokeUrl(picture.previewUrl);
    picture.original = { bytes, sniffed, name: typeof file.name === 'string' && file.name ? file.name : 'picture' };
    ui.imageSettings.hidden = false;
    picture.result = null;
    picture.previewUrl = '';
    picture.dataUri = '';
    await remakePicture();
  }
  /** Makes the small copy again for the current width, delivery and tick boxes; a slower older run never wins. */
  async function remakePicture() {
    if (!picture.original) return;
    const run = (picture.run += 1);
    const options = {
      displayWidth: pictureWidth(), displayHeight: null, scale: pictureScale(), fewColours: false,
      flatten: checked(form, 'image_flatten'), firstFrameOnly: true, keepMime: false,
    };
    let result;
    try {
      result = await d.images.optimiseImage(picture.original.bytes, options, limits);
    } catch (error) {
      if (run !== picture.run) return;
      showImageError(imageErrorId(error));
      update('picture');
      return;
    }
    if (run !== picture.run || !picture.original) return;
    ui.imageError.hidden = true;
    if (picture.previewUrl) d.revokeUrl(picture.previewUrl);
    picture.result = result;
    picture.previewUrl = d.objectUrl(result.bytes, result.mime);
    try {
      picture.dataUri = d.images.bytesToDataUri(result.bytes, result.mime);
    } catch {
      picture.dataUri = '';
    }
    renderPictureResult();
    update('picture');
  }
  function scheduleRemake() {
    if (!picture.original) return;
    if (picture.remakeTimer !== null) d.cancel(picture.remakeTimer);
    picture.remakeTimer = d.later(() => {
      picture.remakeTimer = null;
      remakePicture();
    }, TYPING_PAUSE_MS);
  }
  function renderPictureResult() {
    const result = picture.result;
    const original = picture.original;
    ui.imageResult.hidden = !result;
    ui.imageSettings.hidden = !original;
    if (!result) return;
    if (!picture.thumb) {
      picture.thumb = el('img', 'file-thumb');
      picture.thumb.setAttribute('alt', '');
      ui.imageResult.replaceChildren(picture.thumb, ...ui.imageResult.children);
    }
    picture.thumb.setAttribute('src', picture.previewUrl);
    ui.imageName.textContent = original.name;
    const s = original.sniffed;
    const turned = s.orientation >= 5 && s.orientation <= 8;
    const lines = [result.kept === 'original'
      ? message('W-B40', { before: size(result.originalBytes) })
      : message('W-B39', {
        before: size(typeof result.originalBytes === 'number' ? result.originalBytes : original.bytes.length),
        w0: count(turned ? s.height : s.width), h0: count(turned ? s.width : s.height),
        after: size(result.bytes.length), w1: count(result.pixelWidth), h1: count(result.pixelHeight),
        format: result.mime === 'image/jpeg' ? 'JPEG' : 'PNG',
      })];
    const notes = Array.isArray(result.notes) ? result.notes : [];
    for (const code of ['metadata-removed', 'alpha-photo', 'first-frame-only']) if (notes.indexOf(code) !== -1) lines.push(message(CODE_IDS.pictureNote[code]));
    ui.imageDetail.replaceChildren(...lines.map((line) => para(line)));
  }
  function removePicture() {
    if (picture.previewUrl) d.revokeUrl(picture.previewUrl);
    picture.run += 1;
    picture.original = null;
    picture.result = null;
    picture.previewUrl = '';
    picture.dataUri = '';
    picture.autoAlt = '';
    picture.altTouched = false;
    ui.imageInput.value = '';
    ui.imageError.hidden = true;
    renderPictureResult();
  }
  function downloadPicture() {
    const result = picture.result;
    if (!result) return;
    const ext = result.mime === 'image/jpeg' ? 'jpg' : result.mime === 'image/gif' ? 'gif' : 'png';
    const base = (picture.original ? picture.original.name : 'picture').replace(/\.[^.]*$/, '') || 'picture';
    d.clipboard.download(result.bytes, result.mime, `${base}.${ext}`);
  }

  /* ---------------- reading the form and building */

  function collect() {
    const fields = {};
    for (const name of TEXT_FIELDS) fields[name] = value(form, name);
    for (const name of VALUE_FIELDS) fields[name] = value(form, name);
    for (const name of RADIO_FIELDS) fields[name] = radio(form, name);
    for (const name of CHECK_FIELDS) fields[name] = checked(form, name) ? 'on' : 'off';
    // The choice per network for a dark background (spec-round3.md 1.3): '' for a network the page has no group for,
    // which the core reads as the default.
    for (const network of d.core.SOCIAL_NETWORKS) {
      fields[`logo_dark_${network.id}`] = radio(form, `logo_dark_${network.id}`);
    }
    // Where the signature's icons and flags point: this page's own origin (core.iconBase checks it).
    fields.icon_base = d.origin;
    const result = picture.result;
    fields.image = result
      ? { delivery: radio(form, 'image_delivery'), url: value(form, 'image_url'), dataUri: picture.dataUri, width: result.displayWidth, height: result.displayHeight, alt: value(form, 'image_alt') }
      : null;
    return fields;
  }
  /** The alt text is prefilled with the company, else the name, until the visitor writes their own (6.4). */
  function prefillAlt() {
    if (!picture.original || picture.altTouched) return;
    const wanted = d.core.cleanText(value(form, 'company')) || d.core.cleanText(value(form, 'name'));
    const current = value(form, 'image_alt');
    if (current === '' || current === picture.autoAlt) {
      setValue(form, 'image_alt', wanted.slice(0, limits.maxAltChars));
      picture.autoAlt = wanted.slice(0, limits.maxAltChars);
    }
  }

  /* ---------------- flags (spec-round2.md 1.8) */

  /** Fills the five country lists once, after their "No flag" entry, in the order of core.flagCountries(). */
  function fillCountries() {
    const list = d.core.flagCountries();
    for (const entry of list) countries.names.set(entry.cc, entry.name);
    for (const name of COUNTRY_SELECTS) {
      const select = controlOf(form, name);
      if (!select) continue;
      const none = select.querySelector('option');
      const options = new Map();
      for (const entry of list) {
        const option = el('option', '', entry.name);
        option.setAttribute('value', entry.cc);
        options.set(entry.cc, option);
      }
      countries.lists[name] = { none, options };
      countries.order[name] = '';
      select.replaceChildren(...(none ? [none] : []), ...options.values());
    }
  }
  /** Puts `first` (the countries of a shared calling code) at the top of a list, the others in their own order. */
  function orderCountries(name, first) {
    const key = first.join(',');
    const list = countries.lists[name];
    if (!list || countries.order[name] === key) return;
    const select = controlOf(form, name);
    const chosen = select.value;
    const head = first.filter((cc) => list.options.has(cc)).map((cc) => list.options.get(cc));
    const rest = [];
    for (const [cc, option] of list.options) if (first.indexOf(cc) === -1) rest.push(option);
    select.replaceChildren(...(list.none ? [list.none] : []), ...head, ...rest);
    select.value = chosen;
    countries.order[name] = key;
  }
  /** The number a flag stands before, as typed; for a wa.me link in the WhatsApp box, + and its digits. */
  function numberOf(line) {
    const typed = value(form, line === 'whatsapp' ? 'social_whatsapp' : line).trim();
    if (line !== 'whatsapp') return typed;
    const link = /^(?:https?:\/\/)?(?:www\.)?wa\.me\/(\d+)/i.exec(typed);
    return link ? `+${link[1]}` : typed;
  }
  /**
   * The flag of each number from its calling code, until the visitor changes that list by hand: one country is
   * chosen (W-I15); a code several countries share chooses none and puts them first (W-I16). Area codes are not used.
   */
  function detectFlags() {
    for (const line of FLAG_LINES) {
      const name = `flag_${line}`;
      const note = ui.flagNotes[line];
      const found = d.core.detectCountry(numberOf(line));
      const shared = Boolean(found) && found.countries.length > 1;
      orderCountries(name, shared ? found.countries : []);
      let text = '';
      if (!countries.touched.has(name)) {
        const only = found && found.countries.length === 1 && countries.names.has(found.countries[0]) ? found.countries[0] : '';
        setValue(form, name, only);
        if (only) text = message('W-I15', { code: found.code, country: countries.names.get(only) });
        else if (shared) text = message('W-I16', { code: found.code });
      }
      note.textContent = text;
      note.hidden = !text;
    }
  }

  /* ---------------- what shows with which choice (spec-round2.md 3.6 step 4) */

  function renderChoices() {
    const marks = radio(form, 'contact_marks');
    ui.marksLines.hidden = marks !== 'labels' && marks !== 'icons';
    ui.flagsPickers.hidden = !checked(form, 'flags');
    const whatsappFlag = controlOf(form, 'flag_whatsapp');
    const whatsappField = whatsappFlag ? whatsappFlag.closest('.field') : null;
    if (whatsappField) whatsappField.hidden = radio(form, 'whatsapp_show') === 'social';
    ui.flagPlaceCountry.hidden = radio(form, 'flag_place') === 'none' || radio(form, 'flag_place') === '';
    ui.logoOptions.hidden = radio(form, 'social_style') !== 'icons';
    ui.iconHexRow.hidden = radio(form, 'icon_colour') !== 'custom';
  }

  /** The notes of the Look group: fonts (W-I43 to W-I45), the icon colour (W-I33, W-I34) and the logos kept (W-I32). */
  function renderLookNotes(norm) {
    const fontNote = (node, id) => {
      node.textContent = id ? message(id) : '';
      node.hidden = !id;
    };
    fontNote(ui.fontNote, FONT_NOTE[value(form, 'font')] || '');
    const nameFont = value(form, 'name_font');
    fontNote(ui.nameFontNote, nameFont !== 'same' ? FONT_NOTE[nameFont] || '' : '');

    // Every picture drawn in the colour the visitor chose (our own icons, and logos drawn in it rather than in their
    // brand colour: Instagram, White X, TikTok and GitHub, Black Pinterest) is checked on both papers (1.4).
    const iconLines = [];
    const check = d.core.iconColourCheck(norm.options, limits, state.pictures);
    if (check.shown) {
      const min = String(limits.iconContrastMin);
      if (check.onLight < limits.iconContrastMin) iconLines.push(para(message('W-I33', { ratio: ratioBelow(check.onLight, limits.iconContrastMin), min }), 'hint'));
      if (check.onDark < limits.iconContrastMin) iconLines.push(para(message('W-I34', { dark: DARK_PAPER, ratio: ratioBelow(check.onDark, limits.iconContrastMin), min }), 'hint'));
    }
    ui.iconColourNote.replaceChildren(...iconLines);
    const kept = state.html ? d.core.officialColourNetworks(norm.data, norm.options) : [];
    ui.iconKeptNote.textContent = kept.length > 0 ? message('W-I32', { names: kept.join(', ') }) : '';
    ui.iconKeptNote.hidden = kept.length === 0;
  }

  /**
   * The logo size and the dark choices (spec-round3.md 1.2, 1.3): the slider's value, which every logo is drawn at
   * (spec-round5.md 1.1: no network has a smallest size, so there is no note or choice about one); one warning naming
   * the logos that would nearly disappear on the dark background (W-I90) and their groups, W-I93 when a shown group has
   * its white logo chosen, and W-I94 / W-I95 / W-I96 on why no light tile is offered. Each group of the page shows only
   * for a network the core lists. A sentence about one network takes its singular form (W-I90s, W-I94s; PAG-2).
   */
  function renderLogoChoices(norm) {
    ui.logoPx.textContent = many(norm.options.logoPx, COUNT.px);
    const showGroups = (prefix, listed) => {
      for (const network of d.core.SOCIAL_NETWORKS) {
        const group = $(`${prefix}${network.id}`);
        if (group) group.hidden = !listed.some((entry) => entry.id === network.id);
      }
    };
    const dark = state.html ? d.core.darkLogos(norm.data, norm.options) : [];
    ui.logoDark.hidden = dark.length === 0;
    ui.logoDarkNote.textContent = dark.length > 0
      ? counted(dark.length, 'W-I90s', 'W-I90', { dark: DARK_PAPER, names: dark.map((entry) => entry.name).join(', '), min: String(limits.iconContrastMin) })
      : '';
    showGroups('sig-logo-dark-', dark);
    ui.logoWhiteNote.hidden = !dark.some((entry) => entry.white && radio(form, `logo_dark_${entry.id}`) === 'white');
    const byTile = (tile) => dark.filter((entry) => entry.tile === tile);
    const names = (list) => list.map((entry) => entry.name).join(', ');
    const forbidden = byTile('forbidden');
    const unknown = byTile('unknown');
    const tile = [
      forbidden.length > 0 ? counted(forbidden.length, 'W-I94s', 'W-I94', { names: names(forbidden) }) : '',
      unknown.length > 0 ? message('W-I95', { names: names(unknown) }) : '',
      // Allowed (Instagram): one sentence per network; no tile is offered (the owner's decision, spec-round5.md 1.4).
      ...byTile('allowed').map((entry) => message('W-I96', { name: entry.name })),
    ].filter(Boolean).join(' ');
    ui.logoTileNote.textContent = tile;
    ui.logoTileNote.hidden = !tile;
  }

  function update(kind) {
    const app = value(form, 'mail_app');
    let switched = '';
    if (app !== state.mailApp) {
      switched = applyMailApp(app, state.mailApp !== null);
      state.mailApp = app;
      state.statusText = '';
    }
    const delivery = radio(form, 'image_delivery');
    renderDeliveryNote(delivery);
    if (state.delivery !== null && delivery !== state.delivery && picture.original) scheduleRemake();
    state.delivery = delivery;
    prefillAlt();
    detectFlags();
    renderChoices();

    const norm = d.core.normalizeFields(collect(), limits);
    state.norm = norm;
    const html = d.core.buildSignature(norm.data, norm.options);
    state.pictures = html ? d.core.signaturePictures(norm.data, norm.options) : [];
    const text = d.core.buildPlainText(norm.data, norm.options);
    if (html !== state.html) {
      state.widthPx = null;
      state.widthHeld = false;
      state.statusText = '';
    }
    // W-B79 is shown under the buttons as well as announced: the visitor sees why the picture choice changed.
    if (switched) state.statusText = switched;
    state.html = html;
    state.text = text;
    state.pictureShown = Boolean(norm.data.image) && (html.indexOf('<img') !== -1 || html.indexOf(d.core.PICTURE_MARKER) !== -1);
    ui.source.textContent = html;
    ui.plain.textContent = text;

    renderFieldMessages(norm, kind);
    renderPictureLink(norm);
    renderLogoChoices(norm);
    renderLookNotes(norm);
    renderSocialTotal(norm);
    renderBuildMeter();
    renderSteps(delivery);
    renderActions();
    renderGuide(app, delivery);
    schedulePreview();
  }

  /**
   * The note under the picture's address (spec-round6.md 2.4): which service was recognised, the address that goes into
   * the signature, short warnings and a link to open that address. Only for a converted Google Drive or Dropbox address,
   * read back from the picture's src (pictureLink is idempotent); built again only when that address changes. The page
   * never loads the address: only the visitor opens it, in a new tab.
   */
  function renderPictureLink(norm) {
    const image = norm.data.image;
    const src = image && radio(form, 'image_delivery') === 'hosted' && typeof image.src === 'string' && /^https:\/\//.test(image.src) ? image.src : '';
    const link = src ? d.core.pictureLink(src) : null;
    const service = link && (link.kind === 'drive' || link.kind === 'dropbox') && link.direct === src ? link.kind : '';
    const key = service ? `${service} ${src}` : '';
    if (key === state.linkNote) return;
    state.linkNote = key;
    if (!service) {
      ui.imageLink.replaceChildren();
      ui.imageLink.hidden = true;
      return;
    }
    const what = para(`${message('W-B85', { service: serviceName(service) })} `, 'hint');
    what.append(el('code', '', src));
    const open = el('a', '', message('W-B91'));
    open.setAttribute('href', src);
    open.setAttribute('target', '_blank');
    open.setAttribute('rel', 'noopener noreferrer');
    const check = el('p', 'hint');
    check.append(open, ` ${message('W-B92')}`);
    ui.imageLink.replaceChildren(what, para(LINK_WARNINGS[service].map((id) => message(id)).join(' '), 'hint'), check);
    ui.imageLink.hidden = false;
  }

  function renderSocialTotal(norm) {
    const links = norm.data.social;
    if (!state.html || links.length === 0) {
      ui.socialTotal.hidden = true;
      return;
    }
    const without = d.core.buildSignature({ ...norm.data, social: [] }, norm.options);
    ui.socialTotal.textContent = message('W-B33b', { links: many(links.length, COUNT.links), chars: many(state.html.length - without.length, COUNT.chars) });
    ui.socialTotal.hidden = false;
  }

  function buildPicture() {
    if (!state.pictureShown || !picture.result) return null;
    const delivery = radio(form, 'image_delivery');
    return { delivery, bytes: picture.result.bytes.length, kind: d.core.pictureKind(delivery, value(form, 'mail_app'), limits) };
  }

  function renderBuildMeter() {
    if (!state.html) {
      ui.meter.hidden = true;
      ui.meterMore.hidden = true;
      return;
    }
    ui.meter.hidden = false;
    ui.meterMore.hidden = false;
    const pic = buildPicture();
    const html = state.html;
    const app = value(form, 'mail_app');
    const inline = pic && pic.delivery === 'inline' && picture.dataUri && html.indexOf(picture.dataUri) !== -1;
    // Our icons, logos and flags are linked pictures from our server, each different file once (spec-round2.md 1.15).
    const icons = state.pictures;
    const iconKind = d.core.pictureKind('hosted', app, limits);
    const iconBytes = icons.reduce((sum, item) => sum + item.bytes, 0);
    const images = (pic ? [{ bytes: pic.bytes, kind: pic.kind }] : []).concat(icons.map((item) => ({ bytes: item.bytes, kind: iconKind })));
    const m = d.meter.measure({ html, text: state.text, dataUris: inline ? [picture.dataUri] : [], hiddenBytes: 0, images }, limits);
    const headline = headlineText(m, images.length);
    ui.headline.textContent = headline;
    const band = renderBar(ui.bar, m);
    announceHeadline(headline, `${band}|${Math.round(m.htmlBytes / 1024)}`);

    ui.gmail.hidden = app !== 'gmail';
    if (app === 'gmail') ui.gmail.textContent = message('W-M40', { gmailChars: count(limits.gmailSignatureChars), chars: count(m.chars) });

    const rows = [
      ...fact(part('W-M4', 0), [message('W-M5', { chars: many(m.chars, COUNT.chars), bytes: size(m.htmlBytes) })], false),
      ...fact(part('W-M4', 1), [message('W-M6', { bytes: size(m.textBytes) })], true),
    ];
    const r = picture.result;
    if (pic) {
      const word = part('W-M8', DELIVERY_WORD[pic.delivery]);
      rows.push(...fact(part('W-M4', 2), [pic.delivery === 'hosted'
        ? message('W-M7b', { w: count(r.displayWidth), h: count(r.displayHeight), bytes: size(pic.bytes) })
        : message('W-M7', { w: count(r.pixelWidth), h: count(r.pixelHeight), bytes: size(pic.bytes), delivery: word })], false));
    }
    if (icons.length > 0) {
      rows.push(...fact(part('W-M4', 4), [counted(icons.length, 'W-I20s', 'W-I20', { pictures: many(icons.length, COUNT.pictures), bytes: size(iconBytes) })], false));
    }
    const linked = size(m.minPerEmail);
    const embedded = size(m.maxPerEmail);
    let perEmail;
    if (icons.length > 0 && pic && pic.delivery === 'inline') {
      // The picture in the signature's code keeps its own sentence; the icons' follows (PAG-8).
      perEmail = [message('W-M15', { embedded, chars: count(m.chars) }), ...(iconKind === 'linked' ? [message('W-I54')] : [message('W-I51', { linked, embedded }), message('W-M11')])];
    } else if (icons.length > 0) {
      // A picture added in the mail app is counted with the icons in W-I51; W-I55 keeps W-M13's explanation of it (PAG-8).
      perEmail = iconKind === 'linked'
        ? [message('W-I52', { linked })]
        : [message('W-I51', { linked, embedded }), ...(pic && pic.delivery === 'mailapp' ? [message('W-I55')] : []), ...(app === 'outlook-classic' ? [message('W-M13b')] : []), message('W-M11')];
    } else if (!pic) perEmail = [message('W-M10', { linked })];
    else if (pic.delivery === 'hosted') perEmail = [pic.kind === 'linked' ? message('W-M12b', { linked }) : message('W-M12', { linked, embedded })];
    else if (pic.delivery === 'inline') perEmail = [message('W-M15', { embedded, chars: count(m.chars) })];
    else {
      const first = message('W-M13', { embedded });
      perEmail = [app === 'outlook-classic' ? `${first} ${message('W-M13b')}` : first, message('W-M14', { linked }), message('W-M11')];
    }
    if (m.unmeasuredImages > 0) perEmail.push(counted(m.unmeasuredImages, 'W-M16s', 'W-M16'));
    rows.push(...fact(part('W-M4', 3), perEmail, true));
    ui.facts.replaceChildren(...rows);

    renderYear(ui.year, m, number(form, 'emails_per_day'), number(form, 'days_per_year'), number(form, 'mailbox_gb'));
    // No row per icon in the size guide: their bytes count in "All pictures" and in "Added to each email" (1.15).
    renderBudget(ui.budget, m, { widthPx: state.widthPx, widthHeld: state.widthHeld, perImageBytes: pic ? [pic.bytes] : [], iconBytes }, pic ? [pic.kind] : []);
    renderLimits(limitsBody, m);
  }

  function renderSteps(delivery) {
    const show = state.pictureShown && delivery === 'mailapp';
    ui.steps.hidden = !show;
    ui.previewNote.hidden = !show;
    ui.previewNote.textContent = show ? message('W-P13') : '';
  }

  function renderActions() {
    const norm = state.norm;
    const built = Boolean(state.html);
    const hostedMissing = built && state.pictureShown && radio(form, 'image_delivery') === 'hosted' && norm.errors.some((error) => error.field === 'image_url');
    const choices = d.core.deliveryChoices(value(form, 'mail_app'), limits);
    const off = !built || hostedMissing;
    ui.copyRendered.disabled = off || !choices.copyRendered;
    ui.copyHtml.disabled = off;
    ui.copyText.disabled = off;
    ui.downloadHtm.disabled = off;
    const lines = [];
    if (!built) lines.push(message('W-A8'));
    else if (hostedMissing) lines.push(message('W-B70'));
    else {
      if (!choices.copyRendered) lines.push(message('W-A12'));
      if (state.statusText) lines.push(state.statusText);
    }
    ui.actionNote.textContent = lines.join(' ');
  }

  function renderGuide(app, delivery) {
    const guide = d.guides.guideFor(app, state.pictureShown ? delivery : '', limits, { w: picture.result ? count(picture.result.displayWidth) : '' });
    ui.guideTitle.textContent = guide.title;
    ui.guideSteps.replaceChildren(...guide.steps.map((step) => el('li', '', step)));
    ui.guideNotes.replaceChildren(...guide.notes.map((note) => para(note)));
  }

  /* ---------------- the preview (3.7, 3.8) */

  function schedulePreview() {
    if (state.previewTimer !== null) d.cancel(state.previewTimer);
    state.previewTimer = d.later(drawPreview, PREVIEW_DELAY_MS);
  }
  /**
   * The mounted preview frames by their box (BUILD's and SHRINK's two), so that a window resize fits them again
   * (spec-round3.md 1.4).
   */
  const mounted = new Map();
  /**
   * Mounts a preview frame in `container`, inside a wrapper that clips it, and fits it once it has loaded. `note` is the
   * W-P14 line under that box; `onSize` receives the signature's natural width and whether a paragraph is held
   * (look.naturalWidth, spec-round6.md 1.2), for the meter; `paragraphsOf` finds the paragraphs (null: none);
   * `keepLinesPx` is naturalWidth's (the lines of a paragraph no wider than this count with the rest; 0: none).
   */
  function mountFrame(container, previewHtml, background, note, onSize, paragraphsOf, keepLinesPx = 0) {
    const page = d.look.previewDocument(previewHtml, background);
    const wrapper = el('div', 'sig-preview-fit');
    container.replaceChildren(wrapper);
    const frame = d.look.mountPreview(wrapper, page, message('W-P3'));
    if (!frame) return;
    frame.className = 'sig-preview-frame';
    frame.setAttribute('tabindex', '-1');
    const entry = { container, wrapper, frame, note, onSize, paragraphsOf, keepLinesPx, loaded: false };
    mounted.set(container, entry);
    // The note of the frame this one replaces stays until this one has loaded and been fitted: no flicker while typing.
    frame.addEventListener('load', () => {
      entry.loaded = true;
      fitFrame(entry);
    });
  }
  function unmount(container, note) {
    container.replaceChildren();
    mounted.delete(container);
    setFitNote(note, '');
  }
  function setFitNote(note, text) {
    if (!note) return;
    note.textContent = text;
    note.hidden = !text;
  }
  /** The frame's height: what it shows, at most maxPreviewHeightPx (look.frameContentSize measures it without the
   * frame's scrollbars, review finding R6-W1). */
  function frameHeight(frame) {
    return Math.min(Math.ceil(d.look.frameContentSize(frame).height), limits.maxPreviewHeightPx);
  }
  /**
   * Fits a loaded frame to its box (spec-round3.md 1.4, spec-round6.md 1.2): the signature's natural width is measured
   * on every fit (no cache). When it and the body's margins fit the box, the frame is drawn as wide as the box;
   * otherwise the frame becomes that wide (the signature laid out as in a window wider than it, its height measured
   * there) and is drawn smaller, with one scale, in its wrapper the width of the box, and W-P14 says so. The sizes and
   * the scale are set through the CSSOM; the signature itself is not changed.
   */
  function fitFrame(entry) {
    const { container, wrapper, frame, note } = entry;
    try {
      frame.style.width = '';
      frame.style.transform = '';
      wrapper.style.width = '';
      wrapper.style.height = '';
      // The natural width (spec-round6.md 1.2): the signature's width when nothing forces it narrower, its paragraphs held.
      const { width, held } = d.look.naturalWidth(frame, entry.paragraphsOf, entry.keepLinesPx);
      const need = width + 2 * d.look.PREVIEW_MARGIN_PX;
      const available = d.look.innerWidth(container);
      const fit = d.look.fitScale(need, available);
      if (fit.scale < 1) {
        frame.style.width = `${need}px`;
        const height = frameHeight(frame);
        frame.setAttribute('height', String(height));
        frame.style.transform = `scale(${fit.scale})`;
        wrapper.style.width = `${available}px`;
        wrapper.style.height = `${Math.ceil(height * fit.scale)}px`;
        setFitNote(note, message('W-P14', { percent: `${fit.percent}%` }));
      } else {
        frame.setAttribute('height', String(frameHeight(frame)));
        setFitNote(note, '');
      }
      entry.onSize(width, held);
    } catch {
      // The frame keeps its own size.
    }
  }
  /** Fits every loaded frame again, without reloading it. */
  function refitFrames() {
    for (const entry of mounted.values()) if (entry.loaded) fitFrame(entry);
  }
  /** A window resize fits the frames again once the resizing pauses. */
  let resizeTimer = null;
  if (typeof window !== 'undefined' && window && typeof window.addEventListener === 'function') {
    window.addEventListener('resize', () => {
      if (resizeTimer !== null) d.cancel(resizeTimer);
      resizeTimer = d.later(() => {
        resizeTimer = null;
        refitFrames();
      }, PREVIEW_DELAY_MS);
    });
  }
  function drawPreview() {
    state.previewTimer = null;
    const norm = state.norm;
    const background = radio(form, 'preview_bg') === 'dark' ? 'dark' : 'light';
    ui.preview.setAttribute('data-bg', background);
    const previewHtml = norm ? d.core.buildPreview(norm.data, norm.options, picture.previewUrl) : '';
    ui.preview.hidden = !previewHtml;
    ui.previewEmpty.hidden = Boolean(previewHtml);
    if (!previewHtml) {
      unmount(ui.preview, ui.previewFitNote);
      return;
    }
    try {
      // The meter's width is the signature's natural width (spec-round6.md 1.2), not the frame's; the disclaimer, when
      // there is one, is the paragraph held to the width of the rest (the last row's only cell, or, with the "Made with
      // Link To Card" line below it, the only cell of the row above the line's spacer: spec-round6.md 2.14).
      const disclaimerCell = norm.options.madeWith ? d.look.cellAboveMadeWith : d.look.lastRowCell;
      mountFrame(ui.preview, previewHtml, background, ui.previewFitNote, (width, held) => {
        if (width !== state.widthPx || held !== state.widthHeld) {
          state.widthPx = width;
          state.widthHeld = held;
          renderBuildMeter();
        }
      }, norm.data.disclaimer ? disclaimerCell : null);
    } catch {
      unmount(ui.preview, ui.previewFitNote);
    }
  }

  /* ---------------- copying and downloading (7.5) */

  function setStatus(text) {
    state.statusText = text;
    renderActions();
    announce(text);
  }
  function copyFailed(code) {
    selectContents(code);
    showAlert(ui.error, message('W-A6'));
  }
  async function copyRendered() {
    ui.error.hidden = true;
    const html = state.html;
    const result = await d.clipboard.copyRich({ html, text: state.text });
    if (result === 'failed') return copyFailed(ui.source);
    if (result === 'item') return setStatus(message('W-A5'));
    return setStatus(message(state.pictureShown && radio(form, 'image_delivery') === 'mailapp' ? 'W-A11' : 'W-A3', { chars: many(html.length, COUNT.chars) }));
  }
  async function copyHtml() {
    ui.error.hidden = true;
    const html = state.html;
    const result = await d.clipboard.copyPlain(html);
    if (result === 'failed') return copyFailed(ui.source);
    return setStatus(message(state.pictureShown && radio(form, 'image_delivery') === 'mailapp' ? 'W-A11' : 'W-A3', { chars: many(html.length, COUNT.chars) }));
  }
  async function copyText() {
    ui.error.hidden = true;
    const result = await d.clipboard.copyPlain(state.text);
    if (result === 'failed') return copyFailed(ui.plain);
    return setStatus(message('W-A4'));
  }
  function downloadHtm() {
    const file = d.core.htmDocument(state.html);
    d.clipboard.download(file, 'text/html;charset=utf-8', 'email-signature.htm');
    setStatus(message('W-A10', { bytes: size(d.meter.utf8Bytes(file)) }));
  }

  /* ---------------- events */

  function touch(target) {
    if (target && target.name) state.touched.add(target.name);
  }
  function syncSwatch(hex) {
    const wanted = String(hex).toLowerCase();
    const inputs = radios(form, 'accent_swatch');
    const match = inputs.some((input) => input.value === wanted);
    for (const input of inputs) input.checked = match ? input.value === wanted : input.value === 'own';
  }
  function setPicker(field, hex) {
    const picker = form.querySelector(`input[data-colour-for="${field}"]`);
    if (picker) picker.value = hex;
  }
  function changed(event, kind) {
    const target = event && event.target;
    const name = target && typeof target.getAttribute === 'function' ? target.getAttribute('name') || '' : '';
    const colourFor = target && typeof target.getAttribute === 'function' ? target.getAttribute('data-colour-for') : null;
    if (target && target === ui.imageInput) return;
    if (colourFor) {
      setValue(form, colourFor, String(target.value).toLowerCase());
      if (colourFor === 'accent') syncSwatch(target.value);
    } else if (name === 'accent_swatch') {
      if (target.value !== 'own') {
        setValue(form, 'accent', target.value);
        setPicker('accent', target.value);
      }
    } else if (name === 'accent' || name === 'text_colour' || name === 'muted_colour' || name === 'icon_hex') {
      const typed = value(form, name).trim();
      if (HEX.test(typed)) {
        setPicker(name, typed.toLowerCase());
        if (name === 'accent') syncSwatch(typed);
      }
    } else if (name === 'image_alt') {
      picture.altTouched = true;
    } else if (FLAG_LINES.indexOf(name.replace(/^flag_/, '')) !== -1 && name.indexOf('flag_') === 0) {
      // Chosen by hand: the number no longer picks this flag (spec-round2.md 1.8).
      countries.touched.add(name);
    }
    if (kind !== 'input') touch(target);
    if (name === 'image_width') scheduleRemake();
    if (kind !== 'input' && (name === 'image_flatten' || name === 'image_scale2')) scheduleRemake();
    update(kind);
  }
  form.addEventListener('input', (event) => changed(event, 'input'));
  form.addEventListener('change', (event) => changed(event, 'change'));
  form.addEventListener('focusout', (event) => {
    if (event && event.target && event.target.name && TEXT_FIELDS.concat(MESSAGE_FIELDS).indexOf(event.target.name) !== -1) {
      touch(event.target);
      update('change');
    }
  });

  ui.example.addEventListener('click', () => {
    for (const name of TEXT_FIELDS) setValue(form, name, '');
    for (const key of Object.keys(d.core.EXAMPLE_FIELDS)) setValue(form, key, d.core.EXAMPLE_FIELDS[key]);
    state.touched.clear();
    state.shown.clear();
    countries.touched.clear();
    update('example');
  });
  ui.clear.addEventListener('click', () => {
    for (const control of form.elements) {
      const type = (control.getAttribute('type') || '').toLowerCase();
      const name = control.tagName.toLowerCase();
      if (name === 'button') continue;
      if (type === 'file') control.value = '';
      else if (type === 'checkbox' || type === 'radio') control.checked = control.hasAttribute('checked');
      else if (name === 'select') {
        const option = control.querySelector('option[selected]') || control.querySelector('option');
        control.value = option ? option.getAttribute('value') || '' : '';
      } else if (name === 'textarea') control.value = '';
      else control.value = control.getAttribute('value') || '';
    }
    removePicture();
    state.touched.clear();
    state.shown.clear();
    countries.touched.clear();
    update('clear');
  });

  ui.imageInput.addEventListener('change', () => {
    const files = ui.imageInput.files;
    pickPicture(files && files.length > 0 ? files[0] : null);
  });
  ui.imageDrop.addEventListener('dragover', (event) => {
    if (typeof event.preventDefault === 'function') event.preventDefault();
    ui.imageDrop.className = 'drop-zone is-dragging';
  });
  ui.imageDrop.addEventListener('dragleave', () => {
    ui.imageDrop.className = 'drop-zone';
  });
  ui.imageDrop.addEventListener('drop', (event) => {
    if (typeof event.preventDefault === 'function') event.preventDefault();
    ui.imageDrop.className = 'drop-zone';
    const files = event.dataTransfer && event.dataTransfer.files;
    pickPicture(files && files.length > 0 ? files[0] : null);
  });
  ui.imageRemove.addEventListener('click', () => {
    removePicture();
    update('picture');
    // The button is gone with its row: the focus goes to the file input of the drop zone, not to the page.
    ui.imageInput.focus();
  });
  ui.imageDownload.addEventListener('click', downloadPicture);
  ui.stepsDownload.addEventListener('click', downloadPicture);
  ui.copyRendered.addEventListener('click', () => (ui.copyRendered.disabled ? undefined : copyRendered()));
  ui.copyHtml.addEventListener('click', () => (ui.copyHtml.disabled ? undefined : copyHtml()));
  ui.copyText.addEventListener('click', () => (ui.copyText.disabled ? undefined : copyText()));
  ui.downloadHtm.addEventListener('click', () => (ui.downloadHtm.disabled ? undefined : downloadHtm()));

  /* ================================================================== SHRINK (section 5) */

  const sf = shrinkForm;
  const su = {
    input: $('sig-shrink-input'), file: $('sig-shrink-file'), drop: $('sig-shrink-drop'), error: $('sig-shrink-error'), notice: $('sig-shrink-notice'),
    report: $('sig-shrink-report'), weightsHead: $('sig-shrink-weights-head'), weights: $('sig-shrink-weights'), cleanup: $('sig-shrink-cleanup'),
    findings: $('sig-shrink-findings'), images: $('sig-shrink-images'), options: $('sig-shrink-options'), steps: $('sig-shrink-steps'),
    before: $('sig-shrink-before'), after: $('sig-shrink-after'), result: $('sig-shrink-result'), meter: $('sig-shrink-meter'),
    beforeFitNote: $('sig-shrink-before-fit-note'), afterFitNote: $('sig-shrink-after-fit-note'),
    copyRendered: $('sig-shrink-copy-rendered'), copyHtml: $('sig-shrink-copy-html'), copyText: $('sig-shrink-copy-text'),
    downloadHtm: $('sig-shrink-download-htm'), files: $('sig-shrink-files'), note: $('sig-shrink-note'), code: $('sig-shrink-code'),
  };
  // The result's meter: the same parts as BUILD's, made once.
  const sm = {
    headline: el('p'), bar: el('progress', 'meter'), facts: el('dl', 'facts'), year: el('div', 'stack'),
    guide: para(message('W-M30'), 'hint'), budget: el('ul', 'checklist'), limits: el('details'), limitsBody: el('div', 'stack'),
  };
  sm.limits.append(el('summary', '', message('W-M39')), sm.limitsBody);
  // The bar is named by the headline it belongs to (6.4).
  sm.headline.setAttribute('id', 'sig-shrink-meter-headline');
  sm.bar.setAttribute('aria-labelledby', 'sig-shrink-meter-headline');
  su.meter.append(sm.headline, sm.bar, sm.facts, sm.year, sm.guide, sm.budget, sm.limits);

  const ss = { run: 0, stepRun: 0, source: '', analysis: null, result: null, files: {}, removed: {}, timer: null, widthPx: null, widthHeld: false };
  /** The hosts our icons and flags are recognised by in a pasted signature: this page's and linktocard.com (1.15). */
  const iconHosts = (() => {
    const hosts = [];
    try {
      const host = new URL(d.origin).host.toLowerCase();
      if (host) hosts.push(host);
    } catch {
      // No origin (a test page): linktocard.com only.
    }
    if (hosts.indexOf('linktocard.com') === -1) hosts.push('linktocard.com');
    return hosts;
  })();

  function refusal(id) {
    return message(id, {
      maxInputMb: count(limits.maxInputBytes / (1024 * 1024)), depth: count(limits.maxDepth), elements: count(limits.maxElements),
    });
  }
  function failShrink(id) {
    su.report.hidden = true;
    // "Read: N characters" belonged to the input that was refused or replaced: it goes with the report.
    su.notice.hidden = true;
    showAlert(su.error, refusal(id));
  }
  async function engine() {
    return d.shrink.loadEngine();
  }

  async function readPasted(html, plain) {
    let source;
    try {
      const reader = await engine();
      source = html && !reader.looksLikeHtmlSource(plain) ? html : plain || html;
    } catch {
      failShrink('W-S14');
      return;
    }
    su.input.value = source;
    startAnalyse(source);
  }
  async function readShrinkFile(file) {
    if (!file) return;
    su.error.hidden = true;
    if (typeof file.size === 'number' && file.size > limits.maxInputBytes) {
      failShrink(CODE_IDS.refusal['too-large']);
      return;
    }
    let text;
    try {
      const bytes = await d.readFile(file);
      text = (await engine()).decodeHtmlBytes(bytes);
    } catch {
      failShrink('W-S14');
      return;
    }
    if (text === null || text === undefined) {
      failShrink(CODE_IDS.refusal['not-text']);
      return;
    }
    su.input.value = text;
    startAnalyse(text);
  }

  async function startAnalyse(source) {
    const run = (ss.run += 1);
    su.error.hidden = true;
    if (source.trim() === '') {
      su.report.hidden = true;
      su.notice.hidden = true;
      return;
    }
    if (source !== ss.source) {
      ss.files = {};
      ss.removed = {};
    }
    ss.source = source;
    su.notice.textContent = message('W-S9', { chars: many(source.length, COUNT.chars), bytes: size(d.meter.utf8Bytes(source)) });
    su.notice.hidden = false;
    if (d.meter.utf8Bytes(source) > limits.maxInputBytes) {
      failShrink(CODE_IDS.refusal['too-large']);
      return;
    }
    let analysis;
    try {
      analysis = await d.shrink.analyse(source, { engine: await engine(), limits, pictureMarker: message('W-B41'), files: ss.files, iconHosts });
    } catch {
      if (run === ss.run) failShrink('W-S14');
      return;
    }
    if (run !== ss.run) return;
    if (!analysis || analysis.ok !== true) {
      failShrink(CODE_IDS.refusal[analysis && analysis.error] || 'W-S14');
      return;
    }
    ss.analysis = analysis;
    ss.result = null;
    renderReport(analysis);
    await runShrink();
  }

  async function runShrink() {
    const analysis = ss.analysis;
    if (!analysis) return;
    const run = (ss.stepRun += 1);
    const steps = {};
    for (const step of STEP_IDS) steps[step] = checked(sf, `opt_${step}`);
    const choices = { steps, files: ss.files, scale: radio(sf, 'shrink_scale') === '1' ? 1 : 2, fewColours: checked(sf, 'opt_few_colours'), flatten: checked(sf, 'opt_flatten') };
    let result;
    try {
      result = await d.shrink.shrink(analysis, choices, {
        engine: await engine(), limits,
        renderSnapshot: typeof d.look.renderSnapshot === 'function' ? d.look.renderSnapshot : null,
        optimiseImage: typeof d.images.optimiseImage === 'function' ? d.images.optimiseImage : null,
      });
    } catch {
      if (run === ss.stepRun) failShrink('W-S14');
      return;
    }
    if (run !== ss.stepRun || analysis !== ss.analysis) return;
    if (!result || result.ok !== true) {
      failShrink('W-S14');
      return;
    }
    ss.result = result;
    renderResult(analysis, result);
  }

  /* ---------------- the report (5.3) */

  /** The pictures SHRINK's figures count: every picture, but each of our icons and flags once per address, as BUILD
   * counts them (W-I20, W-I53; spec-round2.md 1.15). */
  function meteredImages(model) {
    const seen = new Set();
    return model.images.filter((image) => {
      if (!image.ours) return true;
      if (seen.has(image.src)) return false;
      seen.add(image.src);
      return true;
    });
  }
  function lintMeasurement(analysis) {
    const model = analysis.model;
    return d.meter.measure({
      html: analysis.baselineHtml, text: analysis.baselineText, dataUris: model.dataUris, hiddenBytes: analysis.hiddenBytes,
      images: meteredImages(model).map((image) => ({ bytes: image.bytes, kind: d.meter.meterKind(image.kind) })),
    }, limits);
  }
  function cleanupLines(analysis) {
    const report = analysis.model.report;
    const lines = [];
    if (analysis.hiddenBytes > 0) lines.push(message('W-S32', { bytes: size(analysis.hiddenBytes) }));
    const dropped = report.dropped || {};
    // A style block whose rules were kept is written back as one: it was not removed.
    const styleKept = analysis.model.hasStyleBlock === true;
    const names = Object.keys(dropped).filter((name) => name.indexOf(':') === -1 && name !== 'xml' && name !== 'area' && name !== 'map' && !(name === 'style' && styleKept));
    if (names.length > 0) lines.push(message('W-S33', { list: names.join(', ') }));
    if (report.backgroundsDropped > 0) lines.push(message('W-S31'));
    // Every at-rule (@media, @font-face, ...) is a style rule that could not be kept (5.2 safeCss).
    const atRules = report.atRules || {};
    const rulesLost = (report.rulesDropped || 0) + Object.keys(atRules).reduce((sum, name) => sum + (Number(atRules[name]) || 0), 0);
    if (rulesLost > 0) lines.push(message('W-S34', { rules: many(rulesLost, COUNT.rules) }));
    const lost = Array.isArray(report.lostText) ? report.lostText : [];
    if (lost.length > 0) lines.push(message('W-S36', { text: lost.join(' / ') }));
    const links = Array.isArray(report.linksDropped) ? report.linksDropped : [];
    for (const link of links) lines.push(link.scheme ? message('W-S37', { text: link.text, scheme: link.scheme }) : message('W-S37b', { text: link.text }));
    const areas = dropped.area || 0;
    if (areas > 0) lines.push(counted(areas, 'W-S38s', 'W-S38'));
    const removed = Array.isArray(report.imagesRemoved) ? report.imagesRemoved : [];
    for (const image of removed) lines.push(image.reason === 'file' ? message('W-S24', { name: image.name }) : message('W-S25'));
    if (lost.length === 0 && links.length === 0 && areas === 0 && removed.length === 0) lines.push(message('W-S30b'));
    return lines;
  }
  function findingItem(finding) {
    const status = finding.severity === 'error' ? 'fail' : finding.severity === 'warn' ? 'warn' : '';
    const key = finding.rule === 'L5' && finding.severity === 'warn' ? 'L5-warn' : finding.rule;
    const id = CODE_IDS.rule[key];
    if (!id) return null;
    // A finding that counts has a sentence for 1 of its own (CODE_IDS.ruleOne); the others count characters or list names.
    const values = { chars: many(finding.count, COUNT.chars), list: finding.sample || '', hosts: finding.sample || '' };
    const one = CODE_IDS.ruleOne[key];
    const text = one ? counted(finding.count, one, id, values) : message(id, { ...values, n: count(finding.count) });
    const { li, body } = checkItem(status ? `cl-${status}` : '', status === 'fail' ? '✕' : status === 'warn' ? '!' : 'i', text);
    const fixes = String(finding.fix || '').split(' ').filter((step) => CODE_IDS.step[step]);
    if (fixes.length === 1) body.append(para(message('W-S77', { steps: message(CODE_IDS.step[fixes[0]]) }), 'cl-fix'));
    else if (fixes.length > 1) body.append(para(message('W-S77b', { steps: fixes.map((step) => message(CODE_IDS.step[step])).join(', ') }), 'cl-fix'));
    return li;
  }
  function stepApplies(step, model) {
    const savings = model.savings || {};
    if (step === 'editor-css') return savings.editorCssChars > 0;
    if (step === 'copy-residue') return savings.copyResidueChars > 0;
    if (step === 'colours') return savings.rgbColours > 0;
    if (step === 'whitespace') return savings.whitespaceChars > 0;
    if (step === 'spans') return savings.emptyWrappers > 0;
    if (step === 'classes') return model.elements.some((element) => element.attrs && typeof element.attrs.class === 'string');
    // Our icons and flags have bytes too, but the step never changes them (they are linked from our server).
    return model.images.some((image) => typeof image.bytes === 'number' && !image.ours);
  }
  function renderReport(analysis) {
    const model = analysis.model;
    su.report.hidden = false;
    const total = analysis.input.bytes;
    su.weightsHead.textContent = message('W-S10', { bytes: size(total) });
    const rows = [];
    for (const weight of analysis.weights) {
      const index = WEIGHT_ORDER.indexOf(weight.id);
      if (index === -1 || !(weight.bytes > 0)) continue;
      rows.push(el('dt', '', part('W-S11', index)), el('dd', '', `${size(weight.bytes)} (${d.meter.formatPercent(total > 0 ? weight.bytes / total : 0)}%)`));
    }
    su.weights.replaceChildren(...rows);
    su.cleanup.replaceChildren(...cleanupLines(analysis).map((line) => el('li', '', line)));
    const findings = d.lint.lint(model, lintMeasurement(analysis), limits).map(findingItem).filter(Boolean);
    su.findings.replaceChildren(...(findings.length > 0 ? findings : [checkItem('cl-pass', BAND_ICON.good, message('W-L0')).li]));
    for (const step of STEP_IDS) {
      const block = su.options.querySelector(`[data-step="${step}"]`);
      if (block) block.hidden = !stepApplies(step, model);
    }
    renderPictures(analysis, null);
  }

  /* ---------------- pictures of SHRINK (5.1, 5.3 block 3) */

  /**
   * "Choose the file": a real button (it shows the keyboard focus like every .btn) that opens a file input kept out
   * of sight and out of the tab order. Returns both, for the row's buttons.
   */
  function chooseButton(onFile) {
    const input = el('input', 'visually-hidden');
    input.setAttribute('type', 'file');
    input.setAttribute('accept', PICTURE_ACCEPT);
    input.setAttribute('tabindex', '-1');
    input.setAttribute('aria-hidden', 'true');
    input.addEventListener('change', () => {
      const files = input.files;
      if (files && files.length > 0) onFile(files[0]);
      input.value = '';
    });
    const button = el('button', 'btn btn-secondary btn-sm', message('W-S26'));
    button.setAttribute('type', 'button');
    button.addEventListener('click', () => input.click());
    return [button, input];
  }
  function downloadButton(bytes, mime, name) {
    const button = el('button', 'btn btn-secondary btn-sm', message('W-B42'));
    button.setAttribute('type', 'button');
    button.addEventListener('click', () => d.clipboard.download(bytes, mime, name));
    return button;
  }
  function pictureRow(name, lines, buttons) {
    const li = el('li', 'file-item');
    const meta = el('div', 'file-meta');
    meta.append(para(name, 'file-name'));
    const detail = el('div', 'file-detail');
    detail.append(...lines.map((line) => para(line)));
    meta.append(detail);
    const actions = el('div', 'file-buttons');
    actions.append(...buttons);
    li.append(meta, actions);
    return li;
  }
  function hostOf(src) {
    try {
      return new URL(String(src)).host;
    } catch {
      return '';
    }
  }
  function extensionOf(mime) {
    return mime === 'image/jpeg' ? 'jpg' : mime === 'image/gif' ? 'gif' : mime === 'image/bmp' ? 'bmp' : mime === 'image/webp' ? 'webp' : 'png';
  }
  async function readPictureFile(index, file) {
    try {
      ss.files[index] = { bytes: await d.readFile(file), name: typeof file.name === 'string' ? file.name : 'picture' };
    } catch {
      failShrink('W-S14');
      return;
    }
    startAnalyse(ss.source);
  }
  async function readRemovedFile(index, removed, file) {
    let bytes;
    let result;
    let sniffed;
    try {
      bytes = await d.readFile(file);
      sniffed = d.images.sniffImage(bytes);
      const width = typeof removed.width === 'number' ? removed.width : null;
      result = await d.images.optimiseImage(bytes, {
        displayWidth: width, displayHeight: width !== null && typeof removed.height === 'number' ? removed.height : null,
        scale: radio(sf, 'shrink_scale') === '1' ? 1 : 2, fewColours: checked(sf, 'opt_few_colours'), flatten: checked(sf, 'opt_flatten'),
        firstFrameOnly: false, keepMime: false,
      }, limits);
    } catch (error) {
      ss.removed[index] = { error: imageErrorId(error) };
      if (ss.analysis) renderPictures(ss.analysis, ss.result);
      return;
    }
    const base = (typeof file.name === 'string' ? file.name : 'picture').replace(/\.[^.]*$/, '') || 'picture';
    ss.removed[index] = { result, sniffed, name: `${base}.${extensionOf(result.mime)}`, before: bytes.length };
    if (ss.analysis) renderPictures(ss.analysis, ss.result);
  }
  function renderPictures(analysis, result) {
    const model = analysis.model;
    const entries = result && Array.isArray(result.pictures) ? result.pictures : [];
    const rows = [];
    // Our own icons and flags are one row (W-I53): the same small files for everyone, measured, never made smaller.
    const ours = meteredImages(model).filter((image) => image.ours);
    if (ours.length > 0) {
      const hosts = [];
      for (const image of ours) {
        const host = image.host || hostOf(image.src);
        if (host && hosts.indexOf(host) === -1) hosts.push(host);
      }
      const bytes = ours.reduce((sum, image) => sum + (typeof image.bytes === 'number' ? image.bytes : 0), 0);
      const host = hosts.join(', ');
      rows.push(pictureRow(host, [counted(ours.length, 'W-I53s', 'W-I53', { pictures: many(ours.length, COUNT.pictures), host, bytes: size(bytes) })], []));
    }
    model.images.forEach((image, index) => {
      if (image.ours) return;
      const lines = [];
      if (image.kind === 'data') lines.push(message('W-S20', { bytes: size(image.bytes), w: count(image.pixelWidth), h: count(image.pixelHeight) }));
      else if (image.kind === 'cid') lines.push(message('W-S22'));
      else if (image.kind === 'relative') lines.push(message('W-S22b'));
      else lines.push(message('W-S23', { host: image.host || '' }));
      const buttons = [];
      const entry = entries.find((item) => item.imageIndex === index);
      if (entry) {
        const notes = Array.isArray(entry.notes) ? entry.notes : [];
        for (const code of notes) {
          const id = CODE_IDS.pictureNote[code];
          if (id === 'W-S66' || id === 'W-S69') lines.push(message(id));
          else if (id === 'W-S67') lines.push(message(id, { type: (entry.mime || '').replace(/^image\//, '').toUpperCase() }));
        }
        if (entry.bytes && entry.after < entry.before) {
          lines.push(message('W-S27', { before: size(entry.before), after: size(entry.after), name: entry.name }));
          buttons.push(downloadButton(entry.bytes, entry.mime, entry.name));
        }
      }
      if (image.kind !== 'data' && typeof image.bytes !== 'number') buttons.push(...chooseButton((file) => readPictureFile(index, file)));
      rows.push(pictureRow(image.kind === 'data' ? image.mime || 'data:' : image.src, lines, buttons));
    });
    const removed = Array.isArray(model.report.imagesRemoved) ? model.report.imagesRemoved : [];
    removed.forEach((image, index) => {
      if (image.reason !== 'file') return;
      const made = ss.removed[index];
      const lines = [];
      const buttons = [];
      if (made && made.error) lines.push(message(made.error, { maxImageMb: count(limits.maxImageFileBytes / (1024 * 1024)), maxImageMegapixels: count(limits.maxImagePixels / 1000000) }));
      if (made && made.result) {
        const r = made.result;
        const s = made.sniffed || { width: r.pixelWidth, height: r.pixelHeight };
        lines.push(message('W-B39', {
          before: size(made.before), w0: count(s.width), h0: count(s.height), after: size(r.bytes.length),
          w1: count(r.pixelWidth), h1: count(r.pixelHeight), format: r.mime === 'image/jpeg' ? 'JPEG' : 'PNG',
        }));
        buttons.push(downloadButton(r.bytes, r.mime, made.name));
      }
      buttons.push(...chooseButton((file) => readRemovedFile(index, image, file)));
      rows.push(pictureRow(image.name, lines, buttons));
    });
    su.images.replaceChildren(...rows);
  }

  /* ---------------- the result (5.6) */

  function shrinkKinds(model) {
    return meteredImages(model).map((image) => ({ bytes: typeof image.bytes === 'number' ? image.bytes : null, kind: d.meter.meterKind(image.kind) }));
  }
  function wire(bytes) {
    return d.meter.base64WireBytes(bytes) + limits.mimeHeaderBytes;
  }
  function stepLine(entry) {
    const stepId = CODE_IDS.step[entry.step];
    const step = stepId ? message(stepId) : entry.step;
    if (entry.applied) return message('W-S58', { step, saved: many(entry.savedChars, COUNT.chars) });
    if (entry.reason === 'look') {
      const reasons = (Array.isArray(entry.diffs) ? entry.diffs : []).map(reasonText).filter((text, index, all) => text && all.indexOf(text) === index);
      return message('W-S50', { step, reason: reasons.join(', ') });
    }
    const id = CODE_IDS.reason[entry.reason];
    return id ? message(id, { step }) : '';
  }
  function reasonText(diff) {
    const kind = diff && diff.kind;
    if (kind === 'text') return part('W-S59', 0, { snippet: String(diff.before || diff.snippet || '').trim() });
    if (kind === 'style') return part('W-S59', 1);
    if (kind === 'text-position') return part('W-S59', 2, { px: many(diff.worstPx || diff.px || 0, COUNT.px) });
    if (kind === 'block-box' || kind === 'block-count') return part('W-S59', 3, { parts: many(diff.moved || 1, COUNT.parts), px: many(diff.worstPx || diff.px || 0, COUNT.px) });
    if (kind === 'image-box') return part('W-S59', 4);
    if (kind === 'image-count') return part('W-S59', 5);
    if (kind === 'box' || kind === 'box-count') return part('W-S59', 6);
    if (kind === 'size') return part('W-S59', 7);
    return '';
  }
  function renderResult(analysis, result) {
    const stepLines = [];
    for (const entry of result.steps) {
      const line = stepLine(entry);
      if (line) stepLines.push(line);
      // The Word step cannot take the style block away while its rules still give parts their look (1.14): say so.
      if (entry.step === 'editor-css' && entry.applied && result.model && result.model.hasStyleBlock === true) stepLines.push(message('W-S80'));
    }
    su.steps.replaceChildren(...stepLines.map((line) => el('li', '', line)));
    renderPictures(analysis, result);
    try {
      // A pasted signature does not say which text is a disclaimer: text wider than the guide on one line is held, the
      // other lines of its block count (spec-round6.md 1.2).
      const paragraphsOf = (doc) => d.look.wideTextBlocks(doc, limits.maxWidthPx);
      mountFrame(su.before, analysis.baselinePreview, 'light', su.beforeFitNote, () => undefined, paragraphsOf, limits.maxWidthPx);
      mountFrame(su.after, result.previewHtml, 'light', su.afterFitNote, (width, held) => {
        ss.widthPx = width;
        ss.widthHeld = held;
        renderShrinkMeter();
      }, paragraphsOf, limits.maxWidthPx);
    } catch {
      unmount(su.before, su.beforeFitNote);
      unmount(su.after, su.afterFitNote);
    }
    const before = analysis.input.bytes;
    const after = d.meter.utf8Bytes(result.html);
    const saved = Math.max(0, before - after);
    const lines = [message('W-S61', { before: size(before), after: size(after), saved: size(saved), percent: d.meter.formatPercent(before > 0 ? saved / before : 0) })];
    const kindsBefore = shrinkKinds(analysis.model);
    const mBefore = d.meter.measure({ html: ss.source, text: analysis.baselineText, dataUris: analysis.model.dataUris, hiddenBytes: analysis.hiddenBytes, images: kindsBefore }, limits);
    const mAfter = d.meter.measure({ html: result.html, text: result.text, dataUris: result.model.dataUris, hiddenBytes: 0, images: shrinkKinds(result.model) }, limits);
    if (analysis.hiddenBytes > 0 || mBefore.minPerEmail === null) lines.push(message('W-S62b', { after: size(mAfter.minPerEmail), hidden: bytesPart(analysis.hiddenBytes) }));
    else lines.push(message('W-S62', { before: size(mBefore.minPerEmail), after: size(mAfter.minPerEmail) }));
    let inBefore = 0;
    let inAfter = 0;
    let linkedSmaller = false;
    for (const entry of result.pictures || []) {
      const image = analysis.model.images[entry.imageIndex];
      if (!image || !(entry.after < entry.before)) continue;
      if (d.meter.meterKind(image.kind) === 'embedded') {
        inBefore += wire(entry.before);
        inAfter += wire(entry.after);
      } else linkedSmaller = true;
    }
    if (inBefore > 0) lines.push(message('W-S64', { before: size(inBefore), after: size(inAfter) }));
    if (linkedSmaller) lines.push(message('W-M17'));
    su.result.replaceChildren(...lines.map((line) => para(line)));
    // The result is said to a screen reader too: it comes after a paste or a file without a page change.
    announce(lines[0]);
    su.code.textContent = result.html;

    const separate = result.model.images.some((image) => image.kind === 'cid' || image.kind === 'relative');
    su.copyRendered.hidden = separate;
    su.files.hidden = !separate;
    su.files.textContent = separate ? message('W-S60') : '';
    su.downloadHtm.className = separate ? 'btn btn-primary' : 'btn btn-secondary';
    su.note.textContent = '';
    renderShrinkMeter();
  }
  function renderShrinkMeter() {
    const result = ss.result;
    if (!result) return;
    const kinds = shrinkKinds(result.model);
    const m = d.meter.measure({ html: result.html, text: result.text, dataUris: result.model.dataUris, hiddenBytes: 0, images: kinds }, limits);
    sm.headline.textContent = headlineText(m, kinds.length);
    renderBar(sm.bar, m);
    const rows = [
      ...fact(part('W-M4', 0), [message('W-M5', { chars: many(m.chars, COUNT.chars), bytes: size(m.htmlBytes) })], false),
      ...fact(part('W-M4', 1), [message('W-M6', { bytes: size(m.textBytes) })], true),
    ];
    if (m.unmeasuredImages > 0) rows.push(...fact(part('W-M4', 2), [counted(m.unmeasuredImages, 'W-M16s', 'W-M16')], false));
    sm.facts.replaceChildren(...rows);
    renderYear(sm.year, m, number(sf, 'shrink_emails_per_day'), number(sf, 'shrink_days_per_year'), number(sf, 'shrink_mailbox_gb'));
    // As in BUILD: our icons and flags count in the totals, with no row each (spec-round2.md 1.15).
    const own = meteredImages(result.model).map((image) => Boolean(image.ours));
    const pictures = kinds.filter((item, index) => !own[index]);
    const iconBytes = kinds.reduce((sum, item, index) => sum + (own[index] && typeof item.bytes === 'number' ? item.bytes : 0), 0);
    renderBudget(sm.budget, m, { widthPx: ss.widthPx, widthHeld: ss.widthHeld, perImageBytes: pictures.map((item) => item.bytes), iconBytes }, pictures.map((item) => item.kind));
    renderLimits(sm.limitsBody, m);
  }

  /* ---------------- SHRINK actions and events */

  function shrinkStatus(text) {
    su.note.textContent = text;
    announce(text);
  }
  function shrinkCopyFailed() {
    selectContents(su.code);
    showAlert(su.error, message('W-A6'));
  }
  su.copyRendered.addEventListener('click', async () => {
    const result = ss.result;
    if (!result) return;
    su.error.hidden = true;
    const outcome = await d.clipboard.copyRich({ html: result.html, text: result.text });
    if (outcome === 'failed') shrinkCopyFailed();
    else shrinkStatus(outcome === 'item' ? message('W-A5') : message('W-A3', { chars: many(result.html.length, COUNT.chars) }));
  });
  su.copyHtml.addEventListener('click', async () => {
    const result = ss.result;
    if (!result) return;
    su.error.hidden = true;
    const outcome = await d.clipboard.copyPlain(result.html);
    if (outcome === 'failed') shrinkCopyFailed();
    else shrinkStatus(message('W-A3', { chars: many(result.html.length, COUNT.chars) }));
  });
  su.copyText.addEventListener('click', async () => {
    const result = ss.result;
    if (!result) return;
    su.error.hidden = true;
    const outcome = await d.clipboard.copyPlain(result.text);
    if (outcome === 'failed') shrinkCopyFailed();
    else shrinkStatus(message('W-A4'));
  });
  su.downloadHtm.addEventListener('click', () => {
    const result = ss.result;
    if (!result) return;
    const file = d.core.htmDocument(result.html);
    d.clipboard.download(file, 'text/html;charset=utf-8', 'email-signature.htm');
    shrinkStatus(message('W-A10', { bytes: size(d.meter.utf8Bytes(file)) }));
  });

  su.input.addEventListener('paste', (event) => {
    const data = event && event.clipboardData;
    if (!data || typeof data.getData !== 'function') return;
    const html = data.getData('text/html') || '';
    const plain = data.getData('text/plain') || '';
    if (!html && !plain) return;
    if (typeof event.preventDefault === 'function') event.preventDefault();
    readPasted(html, plain);
  });
  su.input.addEventListener('input', () => {
    if (ss.timer !== null) d.cancel(ss.timer);
    ss.timer = d.later(() => {
      ss.timer = null;
      startAnalyse(String(su.input.value));
    }, TYPING_PAUSE_MS);
  });
  su.file.addEventListener('change', () => {
    const files = su.file.files;
    const file = files && files.length > 0 ? files[0] : null;
    // Emptied once read, so that choosing the same file again (after a change to it) reads it again.
    su.file.value = '';
    readShrinkFile(file);
  });
  su.drop.addEventListener('dragover', (event) => {
    if (typeof event.preventDefault === 'function') event.preventDefault();
    su.drop.className = 'drop-zone is-dragging';
  });
  su.drop.addEventListener('dragleave', () => {
    su.drop.className = 'drop-zone';
  });
  su.drop.addEventListener('drop', (event) => {
    if (typeof event.preventDefault === 'function') event.preventDefault();
    su.drop.className = 'drop-zone';
    const files = event.dataTransfer && event.dataTransfer.files;
    readShrinkFile(files && files.length > 0 ? files[0] : null);
  });
  function shrinkChanged(event) {
    const target = event && event.target;
    if (!target || target === su.input || target === su.file) return;
    const name = typeof target.getAttribute === 'function' ? target.getAttribute('name') || '' : '';
    if (name.indexOf('opt_') === 0 || name === 'shrink_scale') runShrink();
    else if (name.indexOf('shrink_') === 0) renderShrinkMeter();
  }
  sf.addEventListener('change', shrinkChanged);
  sf.addEventListener('input', (event) => {
    const target = event && event.target;
    const name = target && typeof target.getAttribute === 'function' ? target.getAttribute('name') || '' : '';
    if (name === 'shrink_emails_per_day' || name === 'shrink_days_per_year' || name === 'shrink_mailbox_gb') renderShrinkMeter();
  });

  /* ---------------- start */

  fillCountries();
  selectTab(0, false);
  update('start');
  return { update, selectTab };
}

if (typeof document !== 'undefined' && document.getElementById('sig-app')) start();
