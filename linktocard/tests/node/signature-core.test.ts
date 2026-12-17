// Email signature tool, lane 1 (build spec 8.2): the pure core of site/public/assets/js/signature-core.js, imported as
// Node imports it. The builder's five layouts equal the stored strings of tests/node/fixtures/signature/core/ (copied byte
// for byte from the spec's measured prototype outputs, made from the fictional data SMALL and FULL below; round 2 added
// rel="noopener" after every target="_blank", and the logo row and contact table of icons.html and details.html); the structure
// rules hold on every layout and option combination; hostile field values never reach the output as markup; and the
// checks of what was typed, the picture choices, the preview, the plain text and the colour checks behave as 3.1 to 3.10
// say. Limits come from SIGNATURE (src/config.ts), or from a limits object the test writes where a list must decide.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { domainToUnicode, fileURLToPath } from 'node:url';
import { type ChildNode, Element, isTag } from 'domhandler';
import { parseDocument } from 'htmlparser2';
import { describe, expect, it, vi } from 'vitest';
import { SIGNATURE } from '../../src/config';
// @ts-expect-error - a plain browser module without types
import * as core from '../../site/public/assets/js/signature-core.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const FIXTURES = join(ROOT, 'tests/node/fixtures/signature/core');

/* eslint-disable @typescript-eslint/no-explicit-any -- plain browser modules without types */
const ICON_DATA_MODULE = '../../site/public/assets/js/signature-icon-data.js';
/**
 * The core as it is with SIGNATURE.linkedinLogo off (spec-round3.md 1.1): the generated ICON_DATA with logos.linkedinLogo
 * false, loaded in a fresh module graph; the core imported above is left as it is.
 */
async function coreWithLinkedinOff(): Promise<any> {
  vi.resetModules();
  vi.doMock(ICON_DATA_MODULE, async (importOriginal) => {
    const real = (await importOriginal()) as { ICON_DATA: { logos: Record<string, unknown> } };
    return { ICON_DATA: Object.freeze({ ...real.ICON_DATA, logos: Object.freeze({ ...real.ICON_DATA.logos, linkedinLogo: false }) }) };
  });
  try {
    return await import('../../site/public/assets/js/signature-core.js' as string);
  } finally {
    vi.doUnmock(ICON_DATA_MODULE);
    vi.resetModules();
  }
}
const fixture = (name: string): string => readFileSync(join(FIXTURES, name), 'utf8');
const limits = SIGNATURE;

// The data and options of the spec's prototype (SIG/scripts/final/proto-core2.mjs), as SigData: all fictional.
const SOC = [
  { id: 'linkedin', name: 'LinkedIn', href: 'https://www.linkedin.com/in/alex-example' },
  { id: 'x', name: 'X', href: 'https://x.com/alexexample' },
  { id: 'github', name: 'GitHub', href: 'https://github.com/alexexample' },
];
const SMALL = {
  name: 'Alex Example', title: 'Sales Manager', company: 'Example Co', extra: '',
  phone: { label: '', text: '+1 555 0100', href: 'tel:+15550100' }, mobile: null, email: { text: 'alex@example.com', href: 'mailto:alex@example.com' },
  website: { href: 'https://example.com/', label: 'example.com' }, address: '', mapUrl: null,
  social: SOC.slice(0, 2), cta: null, disclaimer: '',
  image: { src: 'https://example.com/logo-128.png', width: 64, height: 64, alt: 'Example Co', linkHref: 'https://example.com/' },
};
const FULL = { ...SMALL, address: '1 Example Street, Springfield', social: SOC, cta: { text: 'Book a call', href: 'https://example.com/call', style: 'button' }, disclaimer: 'This email is for the person it is addressed to.' };
const OPTIONS = { template: 'side', font: 'arial', size: 'medium', accent: '#2563eb', text: '#666666', muted: '#767676', socialStyle: 'text' };
const MARKS_ON = { company: true, phone: true, mobile: true, whatsapp: true, fax: true, email: true, website: true, booking: true, address: true };
/** The choices of round 3 at their defaults (spec-round3.md 3.5): per network with a smallest size, and per network with
 * a logo. */
const LOGO_MIN_DEFAULTS = { linkedin: 'min', facebook: 'min', instagram: 'min' };
const LOGO_DARK_DEFAULTS = { linkedin: 'keep', x: 'keep', facebook: 'keep', instagram: 'keep', github: 'keep', tiktok: 'keep', whatsapp: 'keep', telegram: 'keep', pinterest: 'keep', threads: 'keep' };
/** Every option of rounds 2 and 3 at its default (spec-round2.md 3.4, spec-round3.md 3.5). */
const DEFAULTS = {
  ...OPTIONS, nameFont: 'same', nameWeight: 'bold', logoPx: SIGNATURE.logoDefaultPx, logoMin: LOGO_MIN_DEFAULTS, logoDark: LOGO_DARK_DEFAULTS, iconContrastMin: null,
  iconColour: 'brand', iconHex: '#2563eb', contactMarks: 'none', marks: MARKS_ON, whatsappShow: 'social', iconBase: 'https://linktocard.com',
};
/** The options normalizeFields gives with every field at its default: DEFAULTS, with the 3:1 of the dark check from SIGNATURE. */
const NORMALIZED = { ...DEFAULTS, iconContrastMin: SIGNATURE.iconContrastMin };
const NO_FLAGS = { phone: null, mobile: null, whatsapp: null, fax: null, address: null, name: null };
/** Flags before the phone, mobile and fax numbers and before the address (fictional numbers, real countries). */
const FLAG_FIELDS: Record<string, string> = { flags: 'on', flag_phone: 'us', flag_mobile: 'ca', flag_fax: 'us', flag_place: 'address', flag_place_country: 'us' };
const TEMPLATES = ['side', 'stacked', 'divider', 'bar', 'compact'] as const;
const SEP = '<span style="color:#767676">&nbsp;|&nbsp;</span>';
const MARKER = '[Put your picture here]';
const PNG_URI = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

/** Every field of the form filled with fictional values (fourteen social links, so that boxes take five rows). */
const ALL_FIELDS: Record<string, string> = {
  mail_app: 'any', name: 'Alex Example', title: 'Sales Manager', company: 'Example Co', extra: 'Mon to Fri, 9 to 5',
  phone_label: 'T', phone: '+1 555 0100', mobile_label: 'M', mobile: '+1 555 0101', email: 'alex@example.com', website: 'example.com',
  address: '1 Example Street\nSpringfield', map_url: 'maps.example.com/?q=1', social_linkedin: 'linkedin.com/in/alex-example', social_x: 'x.com/alexexample',
  social_facebook: 'facebook.com/alexexample', social_instagram: 'instagram.com/alexexample', social_youtube: 'youtube.com/@alexexample',
  social_github: 'github.com/alexexample', social_tiktok: 'tiktok.com/@alexexample', social_whatsapp: 'wa.me/15550100',
  social_telegram: 't.me/alexexample', social_pinterest: 'pinterest.com/alexexample', social_snapchat: 'snapchat.com/add/alexexample',
  social_threads: 'threads.net/@alexexample', social_discord: 'discord.gg/example', fax: '+1 555 0199', booking: 'cal.example.com/alex',
  social_custom_label: 'Blog', social_custom_url: 'blog.example.com', cta_text: 'Book a call', cta_url: 'example.com/call', cta_style: 'link',
  disclaimer: 'This email is for the person it is addressed to.\nExample Co, registered in Springfield.', social_style: 'text', template: 'side',
};

/** icons.html: the logo row in brand colours, medium, beside a 64 px picture (three rows of 4: each fits 343 px less
 * the picture's column): every logo, the words, the website and other link. */
const LOGO_ROW = [
  { id: 'linkedin', name: 'LinkedIn', href: 'https://www.linkedin.com/in/alex-example' }, { id: 'x', name: 'X', href: 'https://x.com/alexexample' },
  { id: 'facebook', name: 'Facebook', href: 'https://facebook.com/alexexample' }, { id: 'instagram', name: 'Instagram', href: 'https://instagram.com/alexexample' },
  { id: 'youtube', name: 'YouTube', href: 'https://youtube.com/@alexexample' }, { id: 'github', name: 'GitHub', href: 'https://github.com/alexexample' },
  { id: 'tiktok', name: 'TikTok', href: 'https://tiktok.com/@alexexample' }, { id: 'whatsapp', name: 'WhatsApp', href: 'https://wa.me/15550100' },
  { id: 'telegram', name: 'Telegram', href: 'https://t.me/alexexample' }, { id: 'pinterest', name: 'Pinterest', href: 'https://pinterest.com/alexexample' },
  { id: 'threads', name: 'Threads', href: 'https://threads.net/@alexexample' }, { id: 'website', name: 'Website', href: 'https://example.com/' },
];
const ICON_DATA_SET = { ...SMALL, social: LOGO_ROW };
const ICON_OPTIONS = { ...OPTIONS, socialStyle: 'icons' };
/** details.html: the contact table in icons mode with flags, a name font, a colour of their own and the logo row. */
const DETAIL_DATA = {
  ...FULL, image: null, cta: null, extra: 'Mon to Fri, 9 to 5',
  phone: { label: 'Office', text: '+961 1 234 567', href: 'tel:+9611234567' }, mobile: { label: '', text: '+1 555 0101', href: 'tel:+15550101' },
  whatsapp: { text: '+961 3 123 456', href: 'https://wa.me/9613123456' }, fax: { label: '', text: '+961 1 234 568', href: null },
  booking: { href: 'https://cal.example.com/alex', label: 'cal.example.com/alex' }, address: '1 Example Street\nSpringfield', mapUrl: 'https://maps.example.com/?q=1',
  social: [LOGO_ROW[0], LOGO_ROW[1], LOGO_ROW[3], LOGO_ROW[5]],
  flags: { phone: 'lb', mobile: null, whatsapp: 'lb', fax: null, address: 'lb', name: 'lb' },
};
const DETAIL_OPTIONS = {
  ...OPTIONS, font: 'verdana', nameFont: 'georgia', nameWeight: 'regular', accent: '#0f766e', socialStyle: 'icons', iconColour: 'custom', iconHex: '#0f766e',
  contactMarks: 'icons', marks: { ...MARKS_ON, fax: false },
};

type Picture = null | { delivery: 'hosted' | 'mailapp' | 'inline'; url: string; dataUri: string; width: number; height: number; alt: string };
const PICTURES: Record<string, Picture> = {
  none: null,
  mailapp: { delivery: 'mailapp', url: '', dataUri: '', width: 64, height: 32, alt: 'Example Co' },
  hosted: { delivery: 'hosted', url: 'https://example.com/logo-128.png', dataUri: '', width: 64, height: 32, alt: 'Example Co' },
  inline: { delivery: 'inline', url: '', dataUri: PNG_URI, width: 64, height: 32, alt: 'Example Co' },
};

const TAGS = new Set(['table', 'tr', 'td', 'a', 'img', 'span', 'br']);
const ATTRS = new Set(['role', 'cellpadding', 'cellspacing', 'border', 'style', 'valign', 'width', 'height', 'bgcolor', 'colspan', 'href', 'target', 'rel', 'src', 'alt']);
/** Our icon, logo and flag pictures: absolute on linktocard.com in a signature, root-relative in the preview. */
const OUR_PICTURE = /^(?:https:\/\/linktocard\.com)?\/(?:i\/s1\/[a-z][a-z0-9]{0,15}-[0-9a-f]{6}-\d{2}|assets\/signature-flags\/v1\/[a-z]{2}(?:-[a-z]{2})?-\d{2})\.png$/;

function allElements(nodes: ChildNode[], out: Element[] = [], others: string[] = []): { elements: Element[]; others: string[] } {
  for (const node of nodes) {
    if (isTag(node)) {
      out.push(node);
      allElements(node.children, out, others);
    } else if (node.type !== 'text') others.push(node.type);
  }
  return { elements: out, others };
}
const declarations = (style: string): Array<[string, string]> =>
  style === '' ? [] : style.split(';').map((part) => [part.slice(0, part.indexOf(':')), part.slice(part.indexOf(':') + 1)] as [string, string]);
const styleOf = (element: Element): Record<string, string> => Object.fromEntries(declarations(element.attribs.style ?? ''));
const textOf = (node: ChildNode): string => (node.type === 'text' ? (node as unknown as { data: string }).data : isTag(node) ? node.children.map(textOf).join('') : '');

/** Every structure rule of 8.2 that `html` breaks, as readable lines ([] when it obeys all of them). */
function structureProblems(html: string, preview = false): string[] {
  const problems: string[] = [];
  if (!/^<table [^]*<\/table>$/.test(html)) problems.push('not one table');
  if (/>\s+</.test(html)) problems.push('white space between tags');
  const { elements, others } = allElements(parseDocument(html).children);
  if (others.length) problems.push(`nodes that are not tags or text: ${others.join(', ')}`);
  for (const element of elements) {
    const where = `<${element.name}>`;
    if (!TAGS.has(element.name)) problems.push(`tag ${element.name}`);
    for (const name of Object.keys(element.attribs)) if (!ATTRS.has(name) && !(preview && name === 'tabindex')) problems.push(`attribute ${name} on ${where}`);
    if ((element.attribs.style ?? '').endsWith(';')) problems.push(`a style with a final semicolon on ${where}`);
    const style = styleOf(element);
    for (const [property, value] of Object.entries(style)) {
      for (const colour of value.match(/#\w*/g) ?? []) if (!/^#[0-9a-f]{6}$/.test(colour)) problems.push(`colour ${colour}`);
      if ((property === 'color' || property === 'background-color') && !/^#[0-9a-f]{6}$/.test(value)) problems.push(`${property}:${value}`);
    }
    if (element.attribs.bgcolor !== undefined && !/^#[0-9a-f]{6}$/.test(element.attribs.bgcolor)) problems.push(`bgcolor ${element.attribs.bgcolor}`);
    if (element.name === 'td' && style['line-height'] && parseFloat(style['line-height']) > 1 && style['mso-line-height-rule'] !== 'exactly') problems.push(`a text cell without mso-line-height-rule: ${element.attribs.style}`);
    if (element.name === 'img') {
      const { width, height } = element.attribs;
      if (!/^[1-9]\d*$/.test(width ?? '') || !/^[1-9]\d*$/.test(height ?? '')) problems.push(`img sizes ${width} x ${height}`);
      if (element.attribs.alt === undefined) problems.push('img without alt');
      if (element.attribs.border !== '0') problems.push('img without border="0"');
      if (style.width !== `${width}px` || style.height !== `${height}px`) problems.push('img style sizes differ');
      const src = element.attribs.src ?? '';
      const ours = OUR_PICTURE.test(src) && (preview ? src.startsWith('/') : src.startsWith('https://'));
      if (!ours && (preview ? !/^(?:blob:|data:image\/(?:png|jpeg);base64,)/.test(src) : !/^(?:https:\/\/|data:image\/(?:png|jpeg);base64,)/.test(src))) problems.push(`img src ${src.slice(0, 40)}`);
    }
    if (element.name === 'a') {
      const href = element.attribs.href ?? '';
      if (preview) {
        if (href !== '#') problems.push(`preview href ${href}`);
        if (element.attribs.tabindex !== '-1') problems.push('preview link without tabindex="-1"');
        if (element.attribs.target !== undefined) problems.push('preview link with a target');
        if (element.attribs.rel !== undefined) problems.push('preview link with a rel');
      } else {
        if (!/^(?:https?:|mailto:|tel:)/.test(href)) problems.push(`href ${href}`);
        if (element.attribs.target !== undefined && (element.attribs.target !== '_blank' || !/^https?:/.test(href))) problems.push(`target on ${href}`);
        if (/^https?:/.test(href) && element.attribs.target !== '_blank') problems.push(`no target on ${href}`);
        // spec-round2.md 1.13: every link that opens a new tab has rel="noopener", right after target, and no other.
        if ((element.attribs.target === undefined) !== (element.attribs.rel === undefined) || (element.attribs.rel !== undefined && element.attribs.rel !== 'noopener')) problems.push(`rel on ${href}`);
        const names = Object.keys(element.attribs);
        if (element.attribs.rel !== undefined && names.indexOf('rel') !== names.indexOf('target') + 1) problems.push(`rel not after target on ${href}`);
      }
      const kids = element.children.filter(isTag);
      if (kids.length === 1 && kids[0]!.name === 'img') {
        if (style['text-decoration'] !== 'none') problems.push('a picture link without text-decoration:none');
      } else {
        if (!style.color || !style['text-decoration']) problems.push('a text link without color and text-decoration');
        if (kids.length !== 1 || kids[0]!.name !== 'span' || kids[0]!.attribs.style !== element.attribs.style) problems.push(`a text link without its inner span: ${textOf(element)}`);
      }
    }
    if (element.name === 'span' && textOf(element) === MARKER) {
      const cell = element.parent as Element;
      if (styleOf(element)['line-height'] || styleOf(cell)['line-height'] || (element.attribs.style ?? '').includes('mso-line-height-rule')) problems.push('a marker with a line-height');
    }
    if (element.name === 'tr') {
      const boxes = element.children.filter((child) => isTag(child) && (child.attribs.style ?? '').startsWith('border:1px solid'));
      if (boxes.length > 3) problems.push(`a row of ${boxes.length} boxes`);
    }
  }
  return problems;
}

/** The output with attribute values and text taken out: what is left is tag and attribute names. */
const markupOnly = (html: string): string => html.replace(/"[^"]*"/g, '""').replace(/>[^<]*</g, '><');

describe('signature-core: the constants (7.2)', () => {
  it('lists the layouts, mail apps, fonts, sizes, accents and networks of the spec', async () => {
    expect([...core.TEMPLATES]).toEqual([...TEMPLATES]);
    expect([...core.MAIL_APPS]).toEqual(['any', 'gmail', 'outlook-classic', 'outlook-new', 'outlook-mac', 'apple-mail', 'iphone', 'thunderbird']);
    // Every mail app of the form is in exactly one of the config's two picture lists.
    expect([...SIGNATURE.mailAppPictureApps, ...SIGNATURE.inlinePictureApps].sort()).toEqual([...core.MAIL_APPS].sort());
    // spec-round2.md 1.9: the ten stacks, exactly, in the order of the form.
    expect(Object.entries(core.FONTS)).toEqual([
      ['arial', 'Arial,Helvetica,sans-serif'], ['helvetica', 'Helvetica,Arial,sans-serif'], ['verdana', 'Verdana,Geneva,sans-serif'],
      ['tahoma', 'Tahoma,Geneva,sans-serif'], ['trebuchet', "'Trebuchet MS',Arial,sans-serif"], ['georgia', "Georgia,'Times New Roman',serif"],
      ['times', "'Times New Roman',Times,serif"], ['courier', "'Courier New',Courier,monospace"], ['segoe', "'Segoe UI',Arial,sans-serif"],
      ['system', "'Segoe UI',system-ui,-apple-system,Roboto,Arial,sans-serif"],
    ]);
    // Every stack but Helvetica's starts with a font Windows has (Outlook classic must not fall back to Times New Roman).
    const windows = new Set(['Arial', 'Verdana', 'Tahoma', "'Trebuchet MS'", 'Georgia', "'Times New Roman'", "'Courier New'", "'Segoe UI'"]);
    for (const [id, stack] of Object.entries(core.FONTS) as Array<[string, string]>) {
      if (id !== 'helvetica') expect(windows.has(stack.split(',')[0]!), id).toBe(true);
      expect(stack, id).toMatch(/,(?:sans-serif|serif|monospace)$/);
    }
    expect(core.SIZES).toEqual({ small: [12, 16], medium: [13, 18], large: [14, 20] });
    expect(core.ACCENTS).toEqual([
      { id: 'blue', hex: '#2563eb' }, { id: 'teal', hex: '#0f766e' }, { id: 'green', hex: '#15803d' },
      { id: 'amber', hex: '#b45309' }, { id: 'orange', hex: '#c2410c' }, { id: 'violet', hex: '#7c3aed' },
    ]);
    // spec-round2.md 1.3: version 1's eight, then the five new ones; `logo` is the glyph, null for a word in the logo row.
    // LinkedIn is a logo while SIGNATURE.linkedinLogo is on (spec-round3.md 1.1).
    expect(SIGNATURE.linkedinLogo).toBe(true);
    expect(core.SOCIAL_NETWORKS.map((n: { id: string; name: string; hosts: string[]; logo: string | null }) => [n.id, n.name, [...n.hosts], n.logo])).toEqual([
      ['linkedin', 'LinkedIn', ['linkedin.com'], 'linkedin'], ['x', 'X', ['x.com', 'twitter.com'], 'x'], ['facebook', 'Facebook', ['facebook.com', 'fb.com'], 'facebook'],
      ['instagram', 'Instagram', ['instagram.com'], 'instagram'], ['youtube', 'YouTube', ['youtube.com', 'youtu.be'], null], ['github', 'GitHub', ['github.com'], 'github'],
      ['tiktok', 'TikTok', ['tiktok.com'], 'tiktok'], ['whatsapp', 'WhatsApp', ['wa.me', 'whatsapp.com'], 'whatsapp'],
      ['telegram', 'Telegram', ['t.me', 'telegram.me'], 'telegram'],
      ['pinterest', 'Pinterest', ['pinterest.com', 'pin.it', 'pinterest.ca', 'pinterest.co.uk', 'pinterest.com.au', 'pinterest.de', 'pinterest.fr', 'pinterest.es', 'pinterest.it', 'pinterest.jp', 'pinterest.com.mx'], 'pinterest'],
      ['snapchat', 'Snapchat', ['snapchat.com'], null], ['threads', 'Threads', ['threads.com', 'threads.net'], 'threads'], ['discord', 'Discord', ['discord.com', 'discord.gg'], null],
    ]);
    // Thirteen networks, the website entry and the one "other" link: no filled box is ever dropped.
    expect(core.SOCIAL_NETWORKS.length + 2).toBe(SIGNATURE.maxSocialLinks);
    expect(core.BOXES_PER_ROW).toBe(3);
    expect(core.ICONS_PER_ROW).toBe(7);
    expect(core.ICON_GREY).toBe('#767676');
    expect(core.DEFAULT_ICON_BASE).toBe('https://linktocard.com');
    expect([...core.CONTACT_LINES]).toEqual(['company', 'phone', 'mobile', 'whatsapp', 'fax', 'email', 'website', 'booking', 'address']);
    expect(core.CONTACT_GLYPHS).toEqual({ company: 'office', phone: 'phone', mobile: 'mobile', whatsapp: 'chat', fax: 'fax', email: 'email', website: 'web', booking: 'calendar', address: 'pin' });
    expect(core.CONTACT_WORDS).toEqual({ company: 'Company', phone: 'Phone', mobile: 'Mobile', whatsapp: 'WhatsApp', fax: 'Fax', email: 'Email', website: 'Website', booking: 'Booking', address: 'Address' });
    expect(core.CONTACT_LABELS).toEqual({ company: '', phone: 'T:', mobile: 'M:', whatsapp: 'WA:', fax: 'F:', email: 'E:', website: 'W:', booking: 'B:', address: 'A:' });
    // No letter is used for two lines.
    const labels = Object.values(core.CONTACT_LABELS as Record<string, string>).filter(Boolean);
    expect(new Set(labels).size).toBe(labels.length);
    expect([...core.CONTACT_MARKS]).toEqual(['none', 'labels', 'icons']);
    expect([...core.ICON_COLOURS]).toEqual(['brand', 'accent', 'grey', 'black', 'white', 'custom']);
    expect([...core.ICON_SIZES]).toEqual(['small', 'medium', 'large']);
    // Every glyph the builder names is in the generated data module, with its sizes from SIGNATURE.
    const glyphs = (await import('../../site/public/assets/js/signature-icon-data.js' as string)).ICON_DATA.glyphs as Record<string, { kind: string; bytes: Record<number, number> }>;
    for (const glyph of Object.values(core.CONTACT_GLYPHS as Record<string, string>)) expect(Object.keys(glyphs[glyph]!.bytes).map(Number), glyph).toEqual([...SIGNATURE.contactIconPx]);
    // spec-round3.md 1.2: every logo at every slider size from its network's smallest, and round 2's three sizes.
    const slider = Array.from({ length: SIGNATURE.logoMaxPx - SIGNATURE.logoMinPx + 1 }, (_, i) => SIGNATURE.logoMinPx + i);
    for (const n of core.SOCIAL_NETWORKS as Array<{ id: string; logo: string | null }>) {
      if (!n.logo) continue;
      const min = (SIGNATURE.logoNetworkMinPx as Record<string, number>)[n.id] ?? 0;
      const sizes = [...new Set([...slider, ...SIGNATURE.socialIconPx])].filter((px) => px >= min).sort((a, b) => a - b);
      expect(Object.keys(glyphs[n.logo]!.bytes).map(Number), n.logo).toEqual(sizes);
    }
    expect(core.PICTURE_MARKER).toBe(MARKER);
    expect(core.DEFAULT_OPTIONS).toEqual(DEFAULTS);
    expect(core.EXAMPLE_FIELDS).toEqual({ name: 'Alex Example', title: 'Sales Manager', company: 'Example Co', phone: '+1 555 0100', email: 'alex@example.com', website: 'example.com' });
    expect(Object.isFrozen(core.TEMPLATES) && Object.isFrozen(core.DEFAULT_OPTIONS) && Object.isFrozen(core.SOCIAL_NETWORKS[0].hosts) && Object.isFrozen(core.DEFAULT_OPTIONS.marks)).toBe(true);
  });
});

describe('signature-core: the builder (3.2, 3.3)', () => {
  it('writes each layout exactly as the stored strings, byte for byte', async () => {
    for (const template of TEMPLATES) {
      expect(core.buildSignature(SMALL, { ...OPTIONS, template }), `${template}.small.html`).toBe(fixture(`${template}.small.html`));
      expect(core.buildSignature(FULL, { ...OPTIONS, template, socialStyle: 'boxes' }), `${template}.boxes.html`).toBe(fixture(`${template}.boxes.html`));
      // spec-round2.md 2.4: with the defaults of every new option, the output is version 1's (plus rel).
      expect(core.buildSignature(SMALL, { ...DEFAULTS, template }), template).toBe(fixture(`${template}.small.html`));
    }
    // Round 2's two logo fixtures hold LinkedIn as a word: with the LinkedIn switch off they are unchanged, byte for
    // byte, at the default size 36 and with the dark check on (spec-round3.md 1.1, 2.2).
    const off = await coreWithLinkedinOff();
    for (const extra of [{}, { logoPx: 36, iconContrastMin: SIGNATURE.iconContrastMin }]) {
      expect(off.buildSignature(ICON_DATA_SET, { ...ICON_OPTIONS, ...extra }), 'icons.html').toBe(fixture('icons.html'));
      expect(off.buildSignature(DETAIL_DATA, { ...DETAIL_OPTIONS, ...extra }), 'details.html').toBe(fixture('details.html'));
    }
    // With the switch on, the same rows with LinkedIn's logo (spec-round3.md 2.2): icons-linkedin.html and details-linkedin.html.
    expect(core.buildSignature(ICON_DATA_SET, ICON_OPTIONS), 'icons-linkedin.html').toBe(fixture('icons-linkedin.html'));
    expect(core.buildSignature(DETAIL_DATA, DETAIL_OPTIONS), 'details-linkedin.html').toBe(fixture('details-linkedin.html'));
    // Without LinkedIn the switch changes nothing: round 2's HTML at 30 and 36 with only square logos.
    const noLinkedin = { ...ICON_DATA_SET, social: LOGO_ROW.slice(1) };
    for (const logoPx of [30, 36]) expect(core.buildSignature(noLinkedin, { ...ICON_OPTIONS, logoPx }), String(logoPx)).toBe(off.buildSignature(noLinkedin, { ...ICON_OPTIONS, logoPx }));
  });

  it('splits the logo row so that each row, with what stands beside it, fits a phone\'s 343 px (LEAD-1, PAG-4)', () => {
    const all = core.normalizeFields({
      name: 'Alex Example', website: 'example.com', social_website: 'on', social_custom_label: 'Portfolio', social_custom_url: 'portfolio.example.com',
      ...Object.fromEntries(core.SOCIAL_NETWORKS.map((n: { id: string; hosts: string[] }) => [`social_${n.id}`, n.id === 'whatsapp' ? '+1 555 0100' : n.id === 'telegram' ? '@alexexample' : `${n.hosts[0]}/alexexample`])),
    }, limits);
    expect(all.errors).toEqual([]);
    expect(all.data.social).toHaveLength(SIGNATURE.maxSocialLinks);
    /** Each logo row's width: logos and gaps by their width attributes, words at 0.65 of their font size per character. */
    const rows = (html: string): number[] => {
      const out: number[] = [];
      for (const table of html.split('<table').slice(1)) {
        const row = table.split('</tr>')[1] ?? '';
        if (!/\/i\/s1\/|<td height=/.test(row)) continue;
        let width = 0;
        for (const cell of row.split('<td').slice(1)) {
          const fixed = /^ width="(\d+)"/.exec(cell);
          const word = /font-size:(\d+)px.*<span[^>]*>([^<]*)<\/span>/.exec(cell);
          width += fixed ? Number(fixed[1]) : word ? Math.ceil([...word[2]!].length * Number(word[1]) * 0.65) : 0;
        }
        out.push(width);
      }
      return out;
    };
    // Logos only, nothing beside: 7 to a row at 30 (300 px), 6 at 36 (306 px) and at 40 (340 px), 7 at 16.
    const expected: Record<number, number> = { 16: 7, 30: 7, 36: 6, 40: 6 };
    for (const logoPx of [16, 22, 30, 36, 40]) {
      for (const size of ['small', 'medium', 'large']) {
        const logos = { ...all.data, social: all.data.social.filter((item: { id: string }) => !['linkedin', 'instagram', 'youtube', 'snapchat', 'discord', 'custom'].includes(item.id)) };
        const plain = core.buildSignature(logos, { ...all.options, template: 'stacked', socialStyle: 'icons', logoPx, size }) as string;
        if (expected[logoPx]) expect(plain.split('<table').slice(1).filter((t: string) => /\/i\/s1\//.test(t)).map((t: string) => (t.match(/\/i\/s1\//g) ?? []).length)[0], String(logoPx)).toBe(Math.min(expected[logoPx]!, logos.social.length));
        // Divider: its name column at its narrowest is the longest word, "Example" at the name size (text size + 2).
        const nameColumn = Math.ceil(7 * ({ small: 12, medium: 13, large: 14 }[size]! + 2) * 0.65);
        for (const [template, image, beside] of [['stacked', null, 0], ['side', null, 0], ['side', 80, 92], ['side', 240, 252], ['bar', 80, 112], ['divider', 80, 118 + nameColumn], ['divider', null, 26 + nameColumn]] as const) {
          const data = { ...all.data, image: image ? { src: 'https://example.com/me.png', width: image, height: image, alt: 'Alex', linkHref: null } : null };
          // Every logo, LinkedIn's (wider than tall, with its clear space and LEAD) and Instagram at its minimum included.
          const html = core.buildSignature(data, { ...all.options, template, socialStyle: 'icons', logoPx, size, font: 'verdana' });
          const widths = rows(html);
          expect(widths.length, `${template} ${logoPx}`).toBeGreaterThan(1);
          for (const width of widths) {
            // A single logo or word wider than the room is alone in its row.
            if (width > 343 - beside) expect(width, `${template} ${image} ${logoPx} ${size}`).toBeLessThanOrEqual(Math.ceil('Portfolio'.length * 14 * 0.65));
            else expect(width).toBeLessThanOrEqual(343 - beside);
          }
        }
      }
    }
  });

  it('has the measured sizes of 3.3', () => {
    const sizes = Object.fromEntries(TEMPLATES.map((template) => [template, [core.buildSignature(SMALL, { ...OPTIONS, template }).length, core.buildSignature(FULL, { ...OPTIONS, template, socialStyle: 'boxes' }).length]]));
    // Version 1's measurements, plus 15 characters (` rel="noopener"`) for each link that opens a new tab (spec-round2.md 1.13).
    const REL = 15;
    expect(sizes).toEqual({
      side: [1798 + 4 * REL, 3647 + 6 * REL], stacked: [1742 + 4 * REL, 3579 + 6 * REL], divider: [2008 + 4 * REL, 3857 + 6 * REL],
      bar: [1923 + 4 * REL, 3772 + 6 * REL], compact: [1438 + 3 * REL, 1859 + 4 * REL],
    });
    const labelled = { ...SMALL, phone: { ...SMALL.phone, label: 'T' }, mobile: { label: 'M', text: '+1 555 0101', href: 'tel:+15550101' }, extra: 'Mon to Fri, 9 to 5' };
    expect(core.buildSignature(labelled, OPTIONS)).toHaveLength(2125 + 4 * REL);
    expect(core.buildSignature({ ...SMALL, image: { ...SMALL.image, src: null } }, OPTIONS)).toHaveLength(1562 + 3 * REL);
    expect(core.buildSignature({ ...SMALL, social: [] }, OPTIONS)).toHaveLength(1412 + 2 * REL);
  });

  it('writes nothing without a name, and no line, link or picture of Link To Card (owner decision of 2026-12-16)', () => {
    expect(core.buildSignature({ ...SMALL, name: '' }, OPTIONS)).toBe('');
    expect(core.buildSignature(null, OPTIONS)).toBe('');
    for (const template of TEMPLATES) {
      for (const html of [core.buildSignature(FULL, { ...OPTIONS, template }), core.buildPreview(FULL, { ...OPTIONS, template }, 'blob:https://x.example/1'), core.buildPlainText(FULL)]) {
        expect(html).not.toMatch(/link ?to ?card|made with|linktocard/i);
      }
    }
  });

  it('leaves no trace of an empty field: no empty span, no doubled <br>, no separator at the edge of a line', () => {
    // A field and its partner (the other link's words and address, the call to action's words and address) go together.
    const PARTNER: Record<string, string> = { social_custom_label: 'social_custom_url', cta_text: 'cta_url' };
    const keys = Object.keys(ALL_FIELDS).filter((key) => !['mail_app', 'name', 'template', 'social_style', 'cta_style', 'disclaimer', 'social_custom_url', 'cta_url'].includes(key));
    expect(keys.length).toBeLessThan(31);
    const masks = new Set<number>([0, (1 << keys.length) - 1, ...keys.map((_, i) => 1 << i), ...keys.map((_, i) => ((1 << keys.length) - 1) ^ (1 << i))]);
    for (let seed = 7, n = 0; n < 150; n += 1) {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      masks.add(seed % (1 << keys.length));
    }
    let built = 0;
    for (const mask of masks) {
      const fields: Record<string, unknown> = { name: 'Alex Example' };
      keys.forEach((key, i) => {
        if (!(mask & (1 << i))) return;
        fields[key] = ALL_FIELDS[key];
        if (PARTNER[key]) fields[PARTNER[key]!] = ALL_FIELDS[PARTNER[key]!];
      });
      for (const template of TEMPLATES) {
        for (const [socialStyle, marks] of [['text', 'none'], ['boxes', 'labels'], ['icons', 'icons'], ['icons', 'none'], ['text', 'labels']]) {
          for (const cta of ['link', 'button']) {
            for (const picture of [PICTURES.none, PICTURES.mailapp]) {
              const { data, options, errors } = core.normalizeFields({ ...fields, template, social_style: socialStyle, contact_marks: marks, cta_style: cta, image: picture }, limits);
              expect(errors).toEqual([]);
              const html = core.buildSignature(data, options);
              const where = `${template} ${socialStyle} ${marks} ${cta} ${Object.keys(fields).join(',')}`;
              expect(html, where).toMatch(/^<table [^]*<\/table>$/);
              expect(html, where).not.toMatch(/<span[^>]*><\/span>|<br><br>|<td[^>]*><br>|<br><\/td>|<br><table/);
              for (const edge of [`${SEP}<br>`, `<br>${SEP}`, `${SEP}</td>`, `${SEP}<table`, `${SEP}${SEP}`]) expect(html.includes(edge), `${where}: ${edge}`).toBe(false);
              expect(html, where).not.toMatch(new RegExp(`<td[^>]*>${SEP.replace(/[|]/g, '\\|')}`));
              expect(html, where).not.toMatch(/>\s+<|;"| class=| id=|<!--/);
              built += 1;
            }
          }
        }
      }
    }
    expect(built).toBeGreaterThan(10000);
  });

  it('obeys the structure rules on every layout, social style, call to action, picture delivery, contact marks and flags, and so does the preview', () => {
    for (const template of TEMPLATES) {
      for (const socialStyle of ['text', 'boxes', 'icons']) {
        for (const cta of ['link', 'button']) {
          for (const [delivery, picture] of Object.entries(PICTURES)) {
            for (const marks of ['none', 'labels', 'icons']) {
            const mailApp = delivery === 'inline' ? 'thunderbird' : 'any';
            const flags = marks === 'labels' ? FLAG_FIELDS : {};
            const { data, options, errors } = core.normalizeFields({ ...ALL_FIELDS, ...flags, mail_app: mailApp, template, social_style: socialStyle, contact_marks: marks, cta_style: cta, image: picture }, limits);
            expect(errors).toEqual([]);
            const where = `${template} ${socialStyle} ${cta} ${delivery} ${marks}`;
            const html = core.buildSignature(data, options);
            expect(structureProblems(html), where).toEqual([]);
            const preview = core.buildPreview(data, options, 'blob:https://x.example/1');
            expect(structureProblems(preview, true), `preview ${where}`).toEqual([]);
            if (template !== 'compact') {
              // The picture is written as it was delivered: the marker, the https address, the data: URI.
              if (delivery === 'mailapp') expect(html).toContain(`>${MARKER}</span>`);
              if (delivery === 'hosted') expect(html).toContain('src="https://example.com/logo-128.png"');
              if (delivery === 'inline') expect(html).toContain(`src="${PNG_URI}"`);
            }
            }
          }
        }
      }
    }
  });

  it('puts three names in boxes to a row: fourteen links take five rows', () => {
    const { data, options } = core.normalizeFields({ ...ALL_FIELDS, social_style: 'boxes' }, limits);
    expect(data.social).toHaveLength(14);
    const html = core.buildSignature(data, options);
    expect(html.match(/border:1px solid #2563eb/g)).toHaveLength(14);
    expect(html.match(/<tr><td colspan="5" height="8"/g)).toHaveLength(1);
    expect(html.match(/<tr><td colspan="5" height="6"/g)).toHaveLength(3);
    expect(html.match(/<tr><td colspan="3" height="6"/g)).toHaveLength(1);
    // compact always writes the links as words, without picture, address, extra line or call to action.
    const compact = core.buildSignature(data, { ...options, template: 'compact' });
    expect(compact).not.toMatch(/border:1px solid|<img|1 Example Street|Mon to Fri|Book a call/);
    expect(compact).toContain('>Blog</span></a>');
  });

  it('chooses fonts, sizes and colours from its own tables: unknown values fall back to the defaults', () => {
    const html = core.buildSignature(SMALL, {
      template: 'nope', font: 'comic', size: 'huge', accent: 'red', text: 'expression(alert(1))', muted: '#ABCDEF', socialStyle: 'logos', nameFont: '__proto__',
      nameWeight: 'heavy', iconSize: 'huge', iconColour: 'pink', iconHex: 'red', contactMarks: 'emoji', marks: 'all', iconBase: 'javascript:alert(1)',
    });
    expect(html).toBe(core.buildSignature(SMALL, { ...OPTIONS, muted: '#abcdef' }));
    expect(core.buildSignature(SMALL, { ...OPTIONS, font: 'georgia', size: 'large' })).toContain("font-family:Georgia,'Times New Roman',serif;font-size:14px;line-height:20px");
  });

  it('writes the picture only with an https or a PNG or JPEG data: source and whole-number sizes, else the marker', () => {
    // The picture link opens a new tab with rel="noopener" (spec-round2.md 1.13).
    expect(core.buildSignature(SMALL, OPTIONS)).toContain('<a href="https://example.com/" target="_blank" rel="noopener" style="text-decoration:none"><img');
    for (const src of ['http://example.com/a.png', 'blob:https://x.example/1', 'data:image/svg+xml;base64,PHN2Zz4=', 'javascript:alert(1)', '//evil.example/a.png', null]) {
      const html = core.buildSignature({ ...SMALL, image: { ...SMALL.image, src } }, OPTIONS);
      expect(html, String(src)).not.toContain('<img');
      expect(html, String(src)).toContain(`>${MARKER}</span>`);
    }
    expect(core.buildSignature({ ...SMALL, image: { ...SMALL.image, width: Number.NaN } }, OPTIONS)).not.toContain('<img');
    expect(core.buildSignature({ ...SMALL, image: { ...SMALL.image, width: 63.6 } }, OPTIONS)).toContain('width="64" height="64"');
    // The picture links to the website, else the email address (no target on mailto), else to nothing.
    expect(core.buildSignature({ ...SMALL, image: { ...SMALL.image, linkHref: 'mailto:alex@example.com' } }, OPTIONS)).toContain('<a href="mailto:alex@example.com" style="text-decoration:none"><img');
    expect(core.buildSignature({ ...SMALL, image: { ...SMALL.image, linkHref: null } }, OPTIONS)).toContain('vertical-align:top"><img src=');
  });
});

describe('signature-core: hostile field values (3.9, 8.2)', () => {
  const HOSTILE = [
    '<script>alert(1)</script>', '"><img src=x onerror=alert(1)>', "' onmouseover='alert(1)", 'javascript:alert(1)', 'JaVaScRiPt:alert(1)',
    'java\tscript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'vbscript:msgbox(1)', 'https://user:pass@example.com/', '//evil.example/x',
    'http://ok.example\\@evil.example/', 'https://example.com/"onclick="alert(1)', 'x'.repeat(10_000),
    'a\u202Eb\u2066c\u200Bd\uFEFFe\u202Af', String.fromCharCode(0xd800), '</td></tr></table><script>', '&#x3C;script&#x3E;',
    'alex@example.com\nbcc@evil.example', '+1 555 CALL NOW',
  ];
  const TEXT_FIELDS = ['name', 'title', 'company', 'extra', 'phone_label', 'phone', 'mobile_label', 'mobile', 'fax', 'email', 'address', 'social_custom_label', 'cta_text', 'disclaimer'];
  const URL_FIELDS = ['website', 'booking', 'map_url', 'social_linkedin', 'social_x', 'social_facebook', 'social_instagram', 'social_youtube', 'social_github', 'social_tiktok',
    'social_whatsapp', 'social_telegram', 'social_pinterest', 'social_snapchat', 'social_threads', 'social_discord', 'social_custom_url', 'cta_url'];
  // Option and flag fields that pick from a list: a hostile value falls back to the default or is ignored.
  const CHOICE_FIELDS = ['font', 'name_font', 'name_weight', 'social_icon_size', 'icon_colour', 'icon_hex', 'contact_marks', 'flag_phone', 'flag_place', 'flag_place_country', 'icon_base', 'whatsapp_show'];

  function check(html: string, where: string, preview = false): void {
    expect(html, where).not.toMatch(/<script/i);
    expect(markupOnly(html), where).not.toMatch(/\son\w+=/i);
    expect(html.includes('\u202E'), where).toBe(false);
    const { elements } = allElements(parseDocument(html).children);
    for (const element of elements) {
      for (const name of Object.keys(element.attribs)) expect(name, where).not.toMatch(/^on/i);
      if (element.attribs.href !== undefined) expect(element.attribs.href, where).toMatch(preview ? /^#$/ : /^(?:https?:|mailto:|tel:)/);
      if (element.attribs.src !== undefined && !OUR_PICTURE.test(element.attribs.src)) expect(element.attribs.src, where).toMatch(preview ? /^blob:|^data:image\/(?:png|jpeg);base64,/ : /^https:|^data:image\/(?:png|jpeg);base64,/);
    }
    if (html) expect(structureProblems(html, preview), where).toEqual([]);
  }

  it('never puts a script, an event handler, another scheme or a direction override into the output, and nothing throws', () => {
    for (const value of HOSTILE) {
      const cases: Array<Record<string, unknown>> = [];
      for (const key of [...TEXT_FIELDS, ...URL_FIELDS]) cases.push({ ...ALL_FIELDS, [key]: value });
      for (const key of CHOICE_FIELDS) cases.push({ ...ALL_FIELDS, ...FLAG_FIELDS, contact_marks: 'icons', icon_colour: 'custom', flag_place: 'name', [key]: value });
      cases.push(Object.fromEntries(Object.keys(ALL_FIELDS).map((key) => [key, value])));
      cases.push({ ...ALL_FIELDS, image: { delivery: 'hosted', url: value, dataUri: value, width: value, height: value, alt: value } });
      cases.push({ ...ALL_FIELDS, mail_app: 'thunderbird', image: { delivery: 'inline', url: value, dataUri: value, width: 64, height: 64, alt: value } });
      for (const fields of cases) {
        for (const template of TEMPLATES) {
          for (const socialStyle of ['text', 'boxes', 'icons']) {
            const { data, options } = core.normalizeFields({ contact_marks: 'icons', ...fields, template, social_style: socialStyle }, limits);
            const where = `${template} ${socialStyle} ${JSON.stringify(value).slice(0, 40)}`;
            check(core.buildSignature(data, options), where);
            check(core.buildPreview(data, options, value), `preview ${where}`, true);
            expect(core.buildPlainText(data).includes('\u202E')).toBe(false);
          }
        }
      }
    }
  });

  it('builds safely from a hand-written SigData whose addresses never passed the checks', () => {
    const data = {
      ...FULL,
      website: { href: 'javascript:alert(1)', label: '<b>x</b>' },
      email: { text: 'a@b.co', href: 'data:text/html,x' },
      social: [{ id: 'x', name: '"><script>', href: 'vbscript:msgbox(1)' }, { id: 'website', name: '"><b>', href: 'javascript:x' }, { id: '__proto__', name: 'P', href: 'https://example.com/' }],
      image: { src: 'javascript:alert(1)', width: 64, height: 64, alt: '"onload="x', linkHref: 'javascript:alert(1)' },
      booking: { href: 'javascript:alert(1)', label: '<i>' }, fax: { label: '', text: '<script>', href: null }, whatsapp: { text: '"><', href: 'data:x' },
      flags: { phone: '__proto__', mobile: 'constructor', whatsapp: 'xx', fax: '../a', address: '"><', name: 'toString' },
    };
    for (const template of TEMPLATES) {
      for (const socialStyle of ['text', 'boxes', 'icons']) {
        for (const contactMarks of ['none', 'labels', 'icons']) {
          const html = core.buildSignature(data, { ...OPTIONS, template, socialStyle, contactMarks });
          check(html, `${template} ${socialStyle} ${contactMarks}`);
          expect(html).not.toMatch(/signature-flags/);
        }
      }
    }
  });
});

describe('signature-core: the checks of what was typed (3.9)', () => {
  it('cleanText keeps joiners and marks, removes invisible and override characters, and never splits a pair', () => {
    const persian = '\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645';
    const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}';
    expect(core.cleanText(persian, 80)).toBe(persian);
    expect(core.cleanText(family, 80)).toBe(family);
    expect(core.cleanText('a\u200Eb\u200Fc', 80)).toBe('a\u200Eb\u200Fc');
    expect(core.cleanText('A\u202ElexB\u2066\u200Bx\uFEFFy\u0000\u007F', 80)).toBe('AlexBxy');
    expect(core.cleanText('one\u2028two', 80, true)).toBe('one\ntwo');
    expect(core.cleanText('one\u2028two', 80)).toBe('one two');
    expect(core.cleanText(`a${String.fromCharCode(0xd800)}b${String.fromCharCode(0xdc00)}`, 80)).toBe('a\uFFFDb\uFFFD');
    expect(core.cleanText(`ab\u{1F600}cd`, 3)).toBe('ab\u{1F600}');
    expect(core.cleanText(`ab\u{1F600}cd`, 2)).toBe('ab');
    expect(core.cleanText('  a \t\r\n b  ', 80)).toBe('a b');
    expect(core.cleanText('Line 1  \r\n\r\n\r\n\r\n  Line\t\t2 \rLine 3', 80, true)).toBe('Line 1\n\nLine 2\nLine 3');
    expect(core.cleanText('abc def', 4)).toBe('abc');
    expect(core.cleanText(null, 80)).toBe('');
    expect(core.cleanText(undefined, 80)).toBe('');
    expect(core.cleanText(42, 80)).toBe('42');
  });

  it('escapeText and escapeAttr escape what HTML needs, and a no-break space as &nbsp;', () => {
    expect(core.escapeText('a & <b> "c" \u00A0')).toBe('a &amp; &lt;b&gt; "c" &nbsp;');
    expect(core.escapeAttr('a & <b> "c"')).toBe('a &amp; &lt;b&gt; &quot;c&quot;');
  });

  it('withScheme adds https:// only to an address typed without a scheme', () => {
    const table: Array<[string, string]> = [
      ['example.com', 'https://example.com'], ['linkedin.com/in/alex-example', 'https://linkedin.com/in/alex-example'],
      ['example.com:8080/x', 'https://example.com:8080/x'], ['http://x.example', 'http://x.example'], ['https://x.example', 'https://x.example'],
      ['HTTPS://X.example', 'HTTPS://X.example'], ['mailto:a@b.co', 'mailto:a@b.co'], ['javascript:alert(1)', 'javascript:alert(1)'],
      ['/path', '/path'], ['a\\b', 'a\\b'], ['', ''], ['  example.com  ', 'https://example.com'],
    ];
    for (const [typed, expected] of table) expect(core.withScheme(typed), typed).toBe(expected);
    for (const refused of ['mailto:a@b.co', 'javascript:alert(1)', '/path', 'a\\b']) expect(core.safeUrl(core.withScheme(refused), { https: false }, limits), refused).toBeNull();
  });

  it('safeUrl returns url.href, and refuses backslashes, credentials, an empty host, another scheme and too long an address', () => {
    expect(core.safeUrl('https://Example.com', { https: false }, limits)).toBe('https://example.com/');
    expect(core.safeUrl('http://example.com/a b"<>', { https: false }, limits)).toBe('http://example.com/a%20b%22%3C%3E');
    expect(core.safeUrl('https://b\u00FCcher.example/', { https: false }, limits)).toBe('https://xn--bcher-kva.example/');
    expect(core.safeUrl(' https://exa\tmple.com/x ', { https: false }, limits)).toBe('https://example.com/x');
    expect(core.safeUrl('http://example.com/', { https: true }, limits)).toBeNull();
    expect(core.safeUrl('https://example.com/', { https: true }, limits)).toBe('https://example.com/');
    for (const refused of ['', 'javascript:alert(1)', 'data:text/html,x', 'vbscript:x', 'file:///etc/passwd', 'blob:https://x.example/1', '//evil.example/x',
      'https://user:pass@example.com/', 'https://user@example.com/', 'http://ok.example\\@evil.example/', 'https://', 'http://', 'ftp://example.com/', 'example.com',
      `https://example.com/${'a'.repeat(SIGNATURE.maxUrlChars)}`]) {
      expect(core.safeUrl(refused, { https: false }, limits), refused.slice(0, 60)).toBeNull();
    }
    expect(core.safeUrl(`https://example.com/${'a'.repeat(SIGNATURE.maxUrlChars - 'https://example.com/'.length)}`, { https: false }, limits)).not.toBeNull();
  });

  it('emailAddress refuses anything that is not a plain address and encodes the parts of the mailto: link', () => {
    expect(core.emailAddress('a+tag@example.com', limits)).toEqual({ text: 'a+tag@example.com', href: 'mailto:a%2Btag@example.com' });
    expect(core.emailAddress(' alex@example.com ', limits)).toEqual({ text: 'alex@example.com', href: 'mailto:alex@example.com' });
    for (const refused of ['a@b.co?subject=x&body=y', 'a b@c.de', 'a@b', '<a@b.co>', 'a@b@c.co', 'a@b.co\nbcc@evil.example', '', `${'a'.repeat(250)}@b.co`]) {
      expect(core.emailAddress(refused, limits), refused).toBeNull();
    }
  });

  it('telHref links a plain number only, with a leading + when typed', () => {
    expect(core.telHref('+1 555 0100', limits)).toBe('tel:+15550100');
    expect(core.telHref('(555) 010-0100', limits)).toBe('tel:5550100100');
    expect(core.telHref('020.7946.0000', limits)).toBe('tel:02079460000');
    for (const refused of ['+1 555 0100 ext 22', '+44 (0)20 7946 0000', '1234', '1234567890123456', '+1 555 CALL', '', '++1 555 0100']) {
      expect(core.telHref(refused, limits), refused).toBeNull();
    }
  });

  it('websiteLabel is the host and path, without the scheme and a final slash', () => {
    expect(core.websiteLabel('https://example.com/')).toBe('example.com');
    expect(core.websiteLabel('https://www.example.com/team/')).toBe('www.example.com/team');
    expect(core.websiteLabel('http://example.com:8080/x')).toBe('example.com:8080/x');
    expect(core.websiteLabel('https://example.com/page?ref=1#top')).toBe('example.com/page');
    expect(core.websiteLabel('https://Example.com/A%20B')).toBe('example.com/A%20B');
    // An international host and path in their own letters; the link keeps the encoded address.
    for (const host of ['xn--e1afmkfd.xn--p1ai', 'www.xn--mnchen-3ya.de', 'xn--fsqu00a.xn--0zwm56d', 'xn--bcher-kva.example', 'xn--i-7iq.ws']) {
      expect(core.websiteLabel(`https://${host}/`), host).toBe(domainToUnicode(host));
    }
    expect(core.websiteLabel('https://example.com/%C3%BCber-uns/')).toBe('example.com/über-uns');
    expect(core.websiteLabel('https://xn--zz.example/%E0%A4%A')).toBe('xn--zz.example/%E0%A4%A');
    expect(core.websiteLabel('http://xn--mnchen-3ya.de:8080/x')).toBe('münchen.de:8080/x');
  });

  it('socialHostOk accepts the network\'s hosts and their subdomains only', () => {
    expect(core.socialHostOk('linkedin', 'https://www.linkedin.com/in/x')).toBe(true);
    expect(core.socialHostOk('linkedin', 'https://uk.linkedin.com/in/x')).toBe(true);
    expect(core.socialHostOk('linkedin', 'https://linkedin.com/in/x')).toBe(true);
    for (const wrong of ['https://linkedin.com.evil.example/', 'https://evil-linkedin.com/', 'https://example.com/linkedin.com', 'not a url']) {
      expect(core.socialHostOk('linkedin', wrong), wrong).toBe(false);
    }
    expect(core.socialHostOk('youtube', 'https://youtu.be/x')).toBe(true);
    expect(core.socialHostOk('whatsapp', 'https://wa.me/15550100')).toBe(true);
    expect(core.socialHostOk('x', 'https://twitter.com/alex')).toBe(true);
    expect(core.socialHostOk('x', 'https://www.linkedin.com/in/x')).toBe(false);
    expect(core.socialHostOk('myspace', 'https://myspace.com/x')).toBe(false);
  });
});

describe('signature-core: normalizeFields (3.1, 7.2)', () => {
  it('requires a name only, and builds the example without an error or a note', () => {
    expect(core.normalizeFields({}, limits).errors).toEqual([{ field: 'name', code: 'required' }]);
    const example = core.normalizeFields(core.EXAMPLE_FIELDS, limits);
    expect(example.errors).toEqual([]);
    expect(example.notes).toEqual([]);
    expect(example.options).toEqual(NORMALIZED);
    expect(example.data).toEqual({
      name: 'Alex Example', title: 'Sales Manager', company: 'Example Co', extra: '',
      phone: { label: '', text: '+1 555 0100', href: 'tel:+15550100' }, mobile: null, whatsapp: null, fax: null,
      email: { text: 'alex@example.com', href: 'mailto:alex@example.com' }, website: { href: 'https://example.com/', label: 'example.com' }, booking: null,
      address: '', mapUrl: null, social: [], cta: null, disclaimer: '', image: null, flags: NO_FLAGS,
    });
    expect(core.buildSignature(example.data, example.options)).toBe(core.buildSignature({ ...SMALL, social: [], image: null }, OPTIONS));
  });

  it('gives each error code to the field that has it, leaves that field out, and builds from the rest', () => {
    const { data, errors } = core.normalizeFields({
      name: 'Alex Example', title: 'x'.repeat(SIGNATURE.maxLineChars + 1), email: 'a@b', website: 'javascript:alert(1)', accent: 'red',
      social_linkedin: 'https://evil.example/in/alex', social_custom_label: 'Blog', cta_url: 'example.com/call',
      image: { delivery: 'hosted', url: 'http://example.com/logo.png', dataUri: '', width: 64, height: 64, alt: 'Logo' },
    }, limits);
    expect(errors).toEqual([
      { field: 'title', code: 'too-long' }, { field: 'email', code: 'bad-email' }, { field: 'website', code: 'bad-url' },
      { field: 'social_linkedin', code: 'wrong-network' }, { field: 'social_custom_url', code: 'needs-both' }, { field: 'cta_text', code: 'needs-both' },
      { field: 'accent', code: 'bad-colour' }, { field: 'image_url', code: 'needs-https' },
    ]);
    expect(data).toMatchObject({ name: 'Alex Example', title: '', email: null, website: null, social: [], cta: null });
    expect(data.image).toEqual({ src: null, width: 64, height: 64, alt: 'Logo', linkHref: null });
    expect(core.normalizeFields({ name: 'x'.repeat(SIGNATURE.maxNameChars + 1) }, limits).errors).toEqual([{ field: 'name', code: 'too-long' }]);
    expect(core.normalizeFields({ name: 'x'.repeat(SIGNATURE.maxNameChars) }, limits).errors).toEqual([]);
  });

  it('shows a phone number that cannot be dialled as text, with a note, and uses a label only with its number', () => {
    const { data, notes } = core.normalizeFields({ name: 'A', phone: '+44 (0)20 7946 0000', phone_label: 'T', mobile_label: 'M' }, limits);
    expect(notes).toEqual([{ field: 'phone', code: 'phone-not-linked' }]);
    expect(data.phone).toEqual({ label: 'T', text: '+44 (0)20 7946 0000', href: null });
    expect(data.mobile).toBeNull();
    const html = core.buildSignature(data, OPTIONS);
    expect(html).toContain('<span style="color:#767676">T&nbsp;</span>+44 (0)20 7946 0000');
    expect(html).not.toContain('tel:');
  });

  it('writes social links in the order of the form, the "other" link last, each only on its own network', () => {
    const { data, errors } = core.normalizeFields({ ...ALL_FIELDS, social_x: 'https://www.linkedin.com/in/x' }, limits);
    expect(errors).toEqual([{ field: 'social_x', code: 'wrong-network' }]);
    expect(data.social.map((s: { id: string }) => s.id)).toEqual(['linkedin', 'facebook', 'instagram', 'youtube', 'github', 'tiktok', 'whatsapp', 'telegram', 'pinterest', 'snapchat', 'threads', 'discord', 'custom']);
    expect(data.social[12]).toEqual({ id: 'custom', name: 'Blog', href: 'https://blog.example.com/' });
    // The website entry (W-I21) comes before the other link, with the website typed once.
    const withSite = core.normalizeFields({ ...ALL_FIELDS, social_website: 'on' }, limits).data.social.map((s: { id: string; name: string; href: string }) => [s.id, s.name, s.href]);
    expect(withSite.slice(-2)).toEqual([['website', 'Website', 'https://example.com/'], ['custom', 'Blog', 'https://blog.example.com/']]);
    expect(withSite).toHaveLength(SIGNATURE.maxSocialLinks);
    expect(core.normalizeFields({ ...ALL_FIELDS, website: '', social_website: 'on' }, limits).data.social.some((s: { id: string }) => s.id === 'website')).toBe(false);
    expect(core.normalizeFields({ ...ALL_FIELDS, social_website: 'off' }, limits).data.social.some((s: { id: string }) => s.id === 'website')).toBe(false);
    const fewer = core.normalizeFields(ALL_FIELDS, { ...limits, maxSocialLinks: 2 });
    expect(fewer.data.social.map((s: { id: string }) => s.id)).toEqual(['linkedin', 'x']);
  });

  it('keeps at most three address lines, links the address only with a valid map address, and checks the call to action', () => {
    const { data } = core.normalizeFields({ name: 'A', address: 'One\n\nTwo\nThree\nFour', map_url: 'maps.example.com/?q=1', cta_text: 'Book', cta_url: 'example.com/b', cta_style: 'button' }, limits);
    expect(data.address).toBe('One\nTwo\nThree, Four');
    expect(data.mapUrl).toBe('https://maps.example.com/?q=1');
    expect(data.cta).toEqual({ text: 'Book', href: 'https://example.com/b', style: 'button' });
    expect(core.buildSignature(data, OPTIONS)).toContain('>One, Two, Three, Four</span></a>');
    expect(core.normalizeFields({ name: 'A', map_url: 'maps.example.com' }, limits).data.mapUrl).toBeNull();
    expect(core.buildSignature(core.normalizeFields({ name: 'A', address: 'One\nTwo' }, limits).data, OPTIONS)).toContain('One<br>Two');
  });

  it('checks the options: an unknown id falls back to the default, colours are #rrggbb in lower case', () => {
    const { options, errors } = core.normalizeFields({ name: 'A', template: 'bar', font: 'courier', size: 'small', social_style: 'boxes', accent: '#0F766E', text_colour: '', muted_colour: '#12345' }, limits);
    expect(options).toEqual({ ...NORMALIZED, template: 'bar', font: 'courier', size: 'small', accent: '#0f766e', iconHex: '#0f766e', socialStyle: 'boxes' });
    expect(errors).toEqual([{ field: 'muted_colour', code: 'bad-colour' }]);
    expect(core.normalizeFields({ name: 'A', template: 'fancy', font: 'constructor', size: '__proto__' }, limits).options).toEqual(NORMALIZED);
    // Round 2's options (spec-round2.md 3.4), from the form's names.
    const round2 = core.normalizeFields({
      name: 'A', font: 'verdana', name_font: 'georgia', name_weight: 'regular', social_style: 'icons', social_icon_px: '24', icon_colour: 'custom',
      icon_hex: '#0F766E', contact_marks: 'icons', mark_fax: 'off', mark_email: 'on', whatsapp_show: 'both', icon_base: 'https://staging.example.workers.dev',
      logo_min_instagram: 'word', logo_min_linkedin: 'bold', logo_dark_x: 'white', logo_dark_threads: 'white', logo_dark_pinterest: 'word', logo_dark_youtube: 'word',
    }, limits);
    expect(round2.errors).toEqual([]);
    // Round 3 (spec-round3.md 3.5): the slider's size; 'white' for a network without a white version (Threads) and any
    // unknown choice fall back to the default; a network without a logo (YouTube) has no choice.
    expect(round2.options).toEqual({
      ...NORMALIZED, font: 'verdana', nameFont: 'georgia', nameWeight: 'regular', socialStyle: 'icons', logoPx: 24, iconColour: 'custom', iconHex: '#0f766e',
      logoMin: { ...LOGO_MIN_DEFAULTS, instagram: 'word' }, logoDark: { ...LOGO_DARK_DEFAULTS, x: 'white', pinterest: 'word' },
      contactMarks: 'icons', marks: { ...MARKS_ON, fax: false }, whatsappShow: 'both', iconBase: 'https://staging.example.workers.dev',
    });
    // "Your own" colour is checked only when it is chosen.
    expect(core.normalizeFields({ name: 'A', icon_colour: 'custom', icon_hex: 'teal' }, limits).errors).toEqual([{ field: 'icon_hex', code: 'bad-colour' }]);
    expect(core.normalizeFields({ name: 'A', icon_colour: 'grey', icon_hex: 'teal' }, limits).errors).toEqual([]);
    expect(core.normalizeFields({ name: 'A', name_font: 'nope', name_weight: 'light' }, limits).options).toMatchObject({ nameFont: 'same', nameWeight: 'bold' });
  });

  it('turns the picture into SigData.image as its delivery says (3.7)', () => {
    const picture = (fields: Record<string, unknown>, image: Picture) => core.normalizeFields({ name: 'A', website: 'example.com', ...fields, image }, limits);
    // mailapp: the marker, linked to the website.
    expect(picture({}, PICTURES.mailapp).data.image).toEqual({ src: null, width: 64, height: 32, alt: 'Example Co', linkHref: 'https://example.com/' });
    // hosted: the visitor's https address as url.href, without "https://" added; .svg, .webp and .avif get a note.
    expect(picture({}, PICTURES.hosted).data.image.src).toBe('https://example.com/logo-128.png');
    expect(picture({}, { ...PICTURES.hosted!, url: 'example.com/logo.png' }).errors).toEqual([{ field: 'image_url', code: 'bad-url' }]);
    expect(picture({}, { ...PICTURES.hosted!, url: '' }).errors).toEqual([{ field: 'image_url', code: 'required' }]);
    const svg = picture({}, { ...PICTURES.hosted!, url: 'https://example.com/logo.SVG' });
    expect(svg.notes).toEqual([{ field: 'image_url', code: 'image-address-type' }]);
    expect(svg.data.image.src).toBe('https://example.com/logo.SVG');
    // inline: only a PNG or JPEG data: URI, and only where it is offered (Thunderbird).
    expect(picture({ mail_app: 'thunderbird' }, PICTURES.inline).data.image.src).toBe(PNG_URI);
    expect(picture({ mail_app: 'thunderbird' }, { ...PICTURES.inline!, dataUri: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' }).data.image.src).toBeNull();
    expect(picture({ mail_app: 'thunderbird' }, { ...PICTURES.inline!, dataUri: `${PNG_URI}"onload="x` }).data.image.src).toBeNull();
    // A delivery the mail app does not offer becomes its default: inline elsewhere is mailapp; mailapp in Thunderbird is inline.
    expect(picture({ mail_app: 'gmail' }, PICTURES.inline).data.image.src).toBeNull();
    expect(picture({ mail_app: 'thunderbird' }, { ...PICTURES.mailapp!, dataUri: PNG_URI }).data.image.src).toBe(PNG_URI);
    // Sizes: whole numbers clamped to the limits, the default width when there is none; the link: website, else email, else none.
    expect(picture({}, { ...PICTURES.mailapp!, width: 10, height: 5.4 }).data.image).toMatchObject({ width: SIGNATURE.imageMinWidthPx, height: 5 });
    expect(picture({}, { ...PICTURES.mailapp!, width: 1000, height: 0 }).data.image).toMatchObject({ width: SIGNATURE.imageMaxWidthPx, height: 1 });
    expect(picture({}, { ...PICTURES.mailapp!, width: Number.NaN, height: Number.NaN }).data.image).toMatchObject({ width: SIGNATURE.imageDefaultWidthPx, height: SIGNATURE.imageDefaultWidthPx });
    expect(picture({ website: '', email: 'alex@example.com' }, PICTURES.mailapp).data.image.linkHref).toBe('mailto:alex@example.com');
    expect(picture({ website: '' }, PICTURES.mailapp).data.image.linkHref).toBeNull();
    expect(picture({}, { ...PICTURES.mailapp!, alt: 'x'.repeat(SIGNATURE.maxAltChars + 1) }).errors).toEqual([{ field: 'image_alt', code: 'too-long' }]);
  });
});

describe('signature-core: picture choices and how the meter counts them (3.7, 4.1)', () => {
  const LIMITS = {
    mailAppPictureApps: ['any', 'gmail', 'outlook-classic', 'outlook-new', 'outlook-mac', 'apple-mail', 'iphone'],
    inlinePictureApps: ['thunderbird'],
    keepsLinkedPictures: ['thunderbird'],
  };

  it('deliveryChoices: Thunderbird offers inline and hosted, every other mail app mailapp and hosted', () => {
    for (const app of core.MAIL_APPS) {
      const choices = core.deliveryChoices(app, LIMITS);
      if (app === 'thunderbird') expect(choices).toEqual({ offered: ['hosted', 'inline'], fallback: 'inline', scale2Offered: true, copyRendered: false });
      else expect(choices, app).toEqual({ offered: ['mailapp', 'hosted'], fallback: 'mailapp', scale2Offered: app !== 'outlook-classic', copyRendered: true });
    }
    expect(core.deliveryChoices('outlook-classic', LIMITS).scale2Offered).toBe(false);
    expect(core.deliveryChoices('nonsense', LIMITS)).toEqual(core.deliveryChoices('any', LIMITS));
    // The lists decide: an app in neither list offers hosted only.
    expect(core.deliveryChoices('gmail', { ...LIMITS, mailAppPictureApps: ['any'] })).toEqual({ offered: ['hosted'], fallback: 'hosted', scale2Offered: true, copyRendered: true });
    expect(core.deliveryChoices('gmail', { ...LIMITS, inlinePictureApps: ['gmail'] })).toEqual({ offered: ['mailapp', 'hosted', 'inline'], fallback: 'mailapp', scale2Offered: true, copyRendered: false });
    expect(core.deliveryChoices('thunderbird', SIGNATURE)).toEqual(core.deliveryChoices('thunderbird', LIMITS));
  });

  it('pictureKind: hosted is linked for Thunderbird and either for every other mail app; mailapp either; inline embedded', () => {
    for (const app of core.MAIL_APPS) {
      expect(core.pictureKind('hosted', app, LIMITS), app).toBe(app === 'thunderbird' ? 'linked' : 'either');
      expect(core.pictureKind('mailapp', app, LIMITS), app).toBe('either');
      expect(core.pictureKind('inline', app, LIMITS), app).toBe('embedded');
    }
    expect(core.pictureKind('hosted', 'gmail', { ...LIMITS, keepsLinkedPictures: ['thunderbird', 'gmail'] })).toBe('linked');
  });
});

describe('signature-core: the preview (3.7)', () => {
  it('cannot navigate or request a remote picture: hrefs "#", no target, tabindex="-1" on every link', () => {
    const preview = core.buildPreview(FULL, OPTIONS, 'blob:https://x.example/1');
    expect([...new Set([...preview.matchAll(/href="([^"]*)"/g)].map((m) => m[1]))]).toEqual(['#']);
    expect(preview).not.toMatch(/target=|src="http/);
    expect(preview.match(/<a /g)!.length).toBe(preview.match(/tabindex="-1"/g)!.length);
    expect(preview.match(/<a /g)!.length).toBe(8);
    expect(preview).toContain('src="blob:https://x.example/1"');
    expect(core.buildPreview(FULL, OPTIONS, PNG_URI)).toContain(`src="${PNG_URI}"`);
  });

  it('shows the marker for any other picture source, and nothing without a name', () => {
    for (const src of ['https://example.com/a.png', 'http://example.com/a.png', 'data:image/svg+xml;base64,PHN2Zz4=', 'javascript:alert(1)', '', null, undefined]) {
      const preview = core.buildPreview(SMALL, OPTIONS, src);
      expect(preview, String(src)).not.toContain('<img');
      expect(preview, String(src)).toContain(`>${MARKER}</span>`);
    }
    expect(core.buildPreview({ ...SMALL, name: '' }, OPTIONS, 'blob:https://x.example/1')).toBe('');
    expect(core.buildPreview({ ...SMALL, image: null }, OPTIONS, 'blob:https://x.example/1')).not.toMatch(/<img|Put your picture/);
  });
});

describe('signature-core: plain text and the .htm file (3.10)', () => {
  it('writes one line per part, the disclaimer after an empty line, and no picture or "-- " line', () => {
    // spec-round2.md 1.12: each contact line after its word (W-I5), no symbol, no flag.
    expect(core.buildPlainText(SMALL)).toBe(['Alex Example', 'Sales Manager, Example Co', 'Phone: +1 555 0100', 'Email: alex@example.com', 'Website: https://example.com/', 'LinkedIn: https://www.linkedin.com/in/alex-example', 'X: https://x.com/alexexample'].join('\n'));
    expect(core.buildPlainText(FULL)).toBe([
      'Alex Example', 'Sales Manager, Example Co', 'Phone: +1 555 0100', 'Email: alex@example.com', 'Website: https://example.com/', 'Address: 1 Example Street, Springfield',
      'LinkedIn: https://www.linkedin.com/in/alex-example', 'X: https://x.com/alexexample', 'GitHub: https://github.com/alexexample', 'Book a call: https://example.com/call',
      '', 'This email is for the person it is addressed to.',
    ].join('\n'));
    const { data } = core.normalizeFields({ ...ALL_FIELDS, social_website: 'on', whatsapp_show: 'both', flags: 'on', flag_phone: 'us', flag_place: 'name', flag_place_country: 'us' }, limits);
    // Typed phone labels are not used (the words are); the website entry of the social row is left out.
    expect(core.buildPlainText(data)).toBe([
      'Alex Example', 'Sales Manager, Example Co', 'Mon to Fri, 9 to 5', 'Phone: +1 555 0100', 'Mobile: +1 555 0101', 'WhatsApp: +15550100', 'Fax: +1 555 0199',
      'Email: alex@example.com', 'Website: https://example.com/', 'Booking: https://cal.example.com/alex', 'Address: 1 Example Street, Springfield',
      'LinkedIn: https://linkedin.com/in/alex-example', 'X: https://x.com/alexexample', 'Facebook: https://facebook.com/alexexample',
      'Instagram: https://instagram.com/alexexample', 'YouTube: https://youtube.com/@alexexample', 'GitHub: https://github.com/alexexample',
      'TikTok: https://tiktok.com/@alexexample', 'WhatsApp: https://wa.me/15550100', 'Telegram: https://t.me/alexexample', 'Pinterest: https://pinterest.com/alexexample',
      'Snapchat: https://snapchat.com/add/alexexample', 'Threads: https://threads.net/@alexexample', 'Discord: https://discord.gg/example',
      'Blog: https://blog.example.com/', 'Book a call: https://example.com/call',
      '', 'This email is for the person it is addressed to.', 'Example Co, registered in Springfield.',
    ].join('\n'));
    expect(core.buildPlainText(data)).not.toMatch(/United States|flag|T:|M:/);
    // The compact layout leaves out the extra line, the booking link, the address and the call to action: so does its plain text.
    const compactHtml = core.buildSignature(data, { ...OPTIONS, template: 'compact' });
    const compactText = core.buildPlainText(data, { ...OPTIONS, template: 'compact' });
    for (const part of ['Mon to Fri, 9 to 5', '1 Example Street', 'Book a call', 'cal.example.com']) {
      expect(compactHtml, part).not.toContain(part);
      expect(compactText, part).not.toContain(part);
    }
    expect(compactText).toContain('LinkedIn: https://linkedin.com/in/alex-example');
    expect(core.buildPlainText(data, { ...OPTIONS, template: 'side' })).toBe(core.buildPlainText(data));
    expect(core.buildPlainText({ name: 'Alex Example' })).toBe('Alex Example');
    expect(core.buildPlainText({ name: '' })).toBe('');
    expect(core.buildPlainText(SMALL)).not.toMatch(/^-- |logo|Put your picture/m);
  });

  it('wraps the fragment in the minimal UTF-8 document of rule A24', () => {
    expect(core.htmDocument('<table></table>')).toBe('<!DOCTYPE html><html><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"><title>Email signature</title></head><body><table></table></body></html>');
  });
});

describe('signature-core: colours (3.4)', () => {
  const two = (n: number): string => n.toFixed(2);
  it('contrastRatio gives the ratios of 3.4 to two decimals', () => {
    const table: Array<[string, string, string]> = [
      ['#666666', '5.74', '3.26'], ['#767676', '4.54', '4.12'], ['#2563eb', '5.17', '3.62'], ['#0f766e', '5.47', '3.42'],
      ['#15803d', '5.02', '3.74'], ['#b45309', '5.02', '3.73'], ['#c2410c', '5.18', '3.62'], ['#7c3aed', '5.70', '3.29'],
    ];
    for (const [hex, light, dark] of table) {
      expect(two(core.contrastRatio(hex, '#ffffff')), hex).toBe(light);
      expect(two(core.contrastRatio(hex, '#121212')), hex).toBe(dark);
    }
    expect(core.contrastRatio('#000000', '#ffffff')).toBe(21);
    expect(core.contrastRatio('#ffffff', '#000000')).toBe(21);
    expect(core.contrastRatio('red', '#ffffff')).toBeNaN();
  });

  it('colourChecks checks text, muted and accent against our two thresholds: 4.5 on #ffffff and 4.5 on #121212 (spec-round2.md 1.10)', () => {
    expect([limits.contrastLightMin, limits.contrastDarkMin]).toEqual([4.5, 4.5]);
    // The defaults pass on white and therefore warn on dark: no text colour reaches 4.5 on both.
    const checks = core.colourChecks(OPTIONS, limits);
    expect(checks.map((c: { role: string; hex: string; ok: boolean }) => [c.role, c.hex, c.ok])).toEqual([['text', '#666666', false], ['muted', '#767676', false], ['accent', '#2563eb', false]]);
    for (const check of checks) expect(check.onLight, check.role).toBeGreaterThanOrEqual(limits.contrastLightMin);
    // The owner's measurements: about 3.3 and 4.1 on dark warn; 4.5 passes on dark but fails on white.
    const one = (text: string) => core.colourChecks({ ...OPTIONS, text }, limits)[0] as { onLight: number; onDark: number; ok: boolean };
    expect([two(one('#676767').onDark), one('#676767').ok]).toEqual(['3.31', false]);
    expect([two(one('#767676').onDark), one('#767676').ok]).toEqual(['4.12', false]);
    expect([two(one('#7d7d7d').onDark), two(one('#7d7d7d').onLight), one('#7d7d7d').ok]).toEqual(['4.55', '4.12', false]);
    expect(one('#7d7d7d').onDark).toBeGreaterThanOrEqual(limits.contrastDarkMin);
    expect(one('#7d7d7d').onLight).toBeLessThan(limits.contrastLightMin);
    // No grey passes both: white needs relative luminance at most 0.183, #121212 at least 0.202.
    for (let v = 0; v < 256; v += 1) {
      const hex = `#${v.toString(16).padStart(2, '0').repeat(3)}`;
      expect(core.colourChecks({ ...OPTIONS, text: hex }, limits)[0].ok, hex).toBe(false);
    }
    expect(two(checks[0].onLight)).toBe('5.74');
    expect(two(checks[0].onDark)).toBe('3.26');
    expect(core.colourChecks({ ...OPTIONS, text: '#333333' }, { ...limits, contrastDarkMin: 3 })[0].ok).toBe(false);
    const pale = core.colourChecks({ ...OPTIONS, text: '#999999', muted: '#222222', accent: '#ffff00' }, limits);
    expect(pale.map((c: { ok: boolean }) => c.ok)).toEqual([false, false, false]);
    expect(core.colourChecks({ ...OPTIONS, text: '#333333' }, { ...limits, contrastDarkMin: 1 })[0].ok).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Round 2 (reports/email-signature-tool/spec-round2.md)

const TABLE_OPEN = '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt">';
const ARIAL = 'font-family:Arial,Helvetica,sans-serif';
const ALT = `${ARIAL};font-size:12px;line-height:14px;color:#767676`;
const imgTag = (src: string, n: number, alt: string, h = n) => `<img src="${src}" width="${n}" height="${h}" alt="${alt}" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:${n}px;height:${h}px;${ALT}">`;

describe('signature-core round 2: fonts and the name (1.9, 2.4)', () => {
  it('writes the name in version 1\'s span by default, normal weight for "regular", and the name\'s own stack for another font', () => {
    const name = (options: Record<string, unknown>) => /<span style="[^"]*">Alex Example<\/span>/.exec(core.buildSignature(SMALL, { ...OPTIONS, ...options }))![0];
    expect(name({})).toBe('<span style="font-size:15px;font-weight:bold;color:#2563eb">Alex Example</span>');
    expect(name({ nameWeight: 'regular' })).toBe('<span style="font-size:15px;font-weight:normal;color:#2563eb">Alex Example</span>');
    expect(name({ nameFont: 'georgia' })).toBe('<span style="font-family:Georgia,\'Times New Roman\',serif;font-size:15px;font-weight:bold;color:#2563eb">Alex Example</span>');
    expect(name({ nameFont: 'times', nameWeight: 'regular', size: 'large' })).toBe('<span style="font-family:\'Times New Roman\',Times,serif;font-size:16px;font-weight:normal;color:#2563eb">Alex Example</span>');
    // The same font as the text is not written twice.
    expect(name({ nameFont: 'arial' })).toBe(name({}));
  });

  it('writes the chosen stack inline on every text cell, box, word cell and picture, and no web font', () => {
    /** Every visible text and every picture, with the font-family it inherits from the nearest element that sets one. */
    const families = (html: string): Array<[string, string]> => {
      const found: Array<[string, string]> = [];
      const walk = (nodes: ChildNode[], family: string): void => {
        for (const node of nodes) {
          if (node.type === 'text') {
            const text = (node as unknown as { data: string }).data;
            if (text.replace(/[\s\u00a0]/g, '') !== '') found.push([text, family]);
          } else if (isTag(node)) {
            const own = styleOf(node)['font-family'] ?? family;
            if (node.name === 'img') found.push([`<img ${node.attribs.alt}>`, own]);
            walk(node.children, own);
          }
        }
      };
      walk(parseDocument(html).children, '');
      return found;
    };
    for (const font of Object.keys(core.FONTS)) {
      const stack = core.FONTS[font] as string;
      for (const options of <Array<Record<string, unknown>>>[{ ...OPTIONS, font }, { ...DETAIL_OPTIONS, font }, { ...OPTIONS, font, socialStyle: 'boxes', template: 'divider', contactMarks: 'labels' }]) {
        const html = core.buildSignature({ ...DETAIL_DATA, cta: { text: 'Book a call', href: 'https://example.com/call', style: 'button' } }, options) as string;
        for (const [text, family] of families(html)) {
          const expected = text === 'Alex Example' && options.nameFont === 'georgia' && font !== 'georgia' ? core.FONTS.georgia : stack;
          expect(family, `${font}: ${text}`).toBe(expected);
        }
        expect(html).not.toMatch(/@font-face|@import|<link|fonts\.googleapis|mso-font-alt/i);
      }
    }
  });

  it('a font change changes the HTML the meter measures (13 of spec-round2.md 1.15)', async () => {
    const meter = await import('../../site/public/assets/js/signature-meter.js' as string);
    const size = (options: Record<string, unknown>) => meter.measure({ html: core.buildSignature(FULL, options), text: core.buildPlainText(FULL, options), images: [] }, limits);
    const arial = size(OPTIONS);
    const georgia = size({ ...OPTIONS, font: 'georgia' });
    expect(georgia.chars).toBeGreaterThan(arial.chars);
    expect(georgia.htmlBytes).not.toBe(arial.htmlBytes);
    expect(size({ ...OPTIONS, nameFont: 'courier' }).chars - arial.chars).toBe(`font-family:${core.FONTS.courier};`.length);
  });
});

describe('signature-core round 2: networks and what is typed into them (1.3, 1.7)', () => {
  it('socialHostOk takes every new host and its subdomains, and refuses a look-alike of each', () => {
    const good: Array<[string, string]> = [
      ['telegram', 'https://t.me/alex'], ['telegram', 'https://telegram.me/alex'], ['snapchat', 'https://www.snapchat.com/add/alex'],
      ['threads', 'https://www.threads.net/@alex'], ['threads', 'https://threads.com/@alex'], ['discord', 'https://discord.gg/x'], ['discord', 'https://discord.com/invite/x'],
    ];
    for (const host of ['pinterest.com', 'pin.it', 'pinterest.ca', 'pinterest.co.uk', 'pinterest.com.au', 'pinterest.de', 'pinterest.fr', 'pinterest.es', 'pinterest.it', 'pinterest.jp', 'pinterest.com.mx']) {
      good.push(['pinterest', `https://${host}/alex`], ['pinterest', `https://www.${host}/alex`]);
    }
    for (const [id, href] of good) expect(core.socialHostOk(id, href), `${id} ${href}`).toBe(true);
    const bad: Array<[string, string]> = [
      ['telegram', 'https://t.me.evil.com/alex'], ['telegram', 'https://evilt.me/alex'], ['pinterest', 'https://pinterest.com.evil.net/alex'],
      ['pinterest', 'https://pinterest.co/alex'], ['threads', 'https://threads.net.example/@alex'], ['discord', 'https://discord.gg.example/x'],
      ['snapchat', 'https://snapchat.com.example/add/alex'], ['telegram', 'https://x.com/alex'],
    ];
    for (const [id, href] of bad) expect(core.socialHostOk(id, href), `${id} ${href}`).toBe(false);
  });

  it('whatsappHref turns a number with its country code into a wa.me address of digits only', () => {
    expect(core.whatsappHref('+1 555 0101', limits)).toBe('https://wa.me/15550101');
    expect(core.whatsappHref('00961 1 234 567', limits)).toBe('https://wa.me/9611234567');
    expect(core.whatsappHref('+44 20-7946.0000', limits)).toBe('https://wa.me/442079460000');
    expect(core.whatsappHref('+1 (555) 0101', limits)).toBe('https://wa.me/15550101');
    for (const refused of ['555 0101', '15550101', '+44 (0)20 7946 0000', '+1234', '+1234567890123456', '+1 555 CALL', 'wa.me/15550101', '', '++1 555 0101']) {
      expect(core.whatsappHref(refused, limits), refused).toBeNull();
    }
  });

  it('telegramHref turns @name or name into a t.me address, by the owner\'s username rule (spec-round3.md 1.5)', () => {
    expect(core.telegramHref('@alex_example')).toBe('https://t.me/alex_example');
    expect(core.telegramHref('alex_example')).toBe('https://t.me/alex_example');
    expect(core.telegramHref(' @Alex5 ')).toBe('https://t.me/Alex5');
    // Round 3: no "starts with a letter" (unconfirmed, not applied): a digit or "_" first is accepted.
    for (const accepted of ['12345', '1alex', '_alex', `a${'b'.repeat(31)}`]) expect(core.telegramHref(accepted), accepted).toBe(`https://t.me/${accepted}`);
    for (const refused of ['@abc', 'abcd', 'alex_', '@alex_', '@alex-example', 'alex example', 'aléx_x', `a${'b'.repeat(32)}`, '@', '', '@@alexx']) expect(core.telegramHref(refused), refused).toBeNull();
    expect(core.telegramName('alex_example')).toBe(true);
    expect(core.telegramName(`a${'b'.repeat(31)}`)).toBe(true);
    for (const refused of ['abcd', 'alex_', `a${'b'.repeat(32)}`, 'alex-x', 'aléx_x', 'alex x', '@alex_example', 'ａｌｅｘ_x', '']) expect(core.telegramName(refused), refused).toBe(false);
    expect(core.telegramName(null)).toBe(false);
  });

  it('normalizeFields refuses a Telegram username that breaks the rule, typed or in a t.me address, with bad-telegram (B4)', () => {
    const telegram = (value: string) => core.normalizeFields({ name: 'A', social_telegram: value }, limits);
    const accepted: Array<[string, string]> = [
      ['alex_example', 'https://t.me/alex_example'], ['@alex_example', 'https://t.me/alex_example'], ['t.me/alex_example', 'https://t.me/alex_example'],
      ['https://t.me/alex_example/', 'https://t.me/alex_example/'], ['12345', 'https://t.me/12345'], [`a${'b'.repeat(31)}`, `https://t.me/a${'b'.repeat(31)}`],
      ['telegram.me/alex_example', 'https://telegram.me/alex_example'], ['www.t.me/alex_example', 'https://www.t.me/alex_example'],
      // Still accepted as round 2 accepts them: an invite link, a channel's preview, a post.
      ['https://t.me/+AbCdEf', 'https://t.me/+AbCdEf'], ['https://t.me/s/alex_example', 'https://t.me/s/alex_example'],
      ['https://t.me/joinchat/AbCdEf', 'https://t.me/joinchat/AbCdEf'], ['https://t.me/alex_example/12', 'https://t.me/alex_example/12'],
      // Telegram's username subdomain, when the name passes (TEL-2).
      ['alex_example.t.me', 'https://alex_example.t.me/'], ['https://alex_example.telegram.me/', 'https://alex_example.telegram.me/'],
    ];
    for (const [value, href] of accepted) {
      const norm = telegram(value);
      expect(norm.errors, value).toEqual([]);
      expect(norm.data.social, value).toEqual([{ id: 'telegram', name: 'Telegram', href }]);
    }
    for (const value of ['alex_', '@alex_', 't.me/alex_', 'https://t.me/alex_/', 'abcd', `a${'b'.repeat(32)}`, 'alex-x', 'aléx_x', 'alex x', 'https://telegram.me/abc',
      // A dot is an invalid character of a username, not a sign of another network (TEL-1).
      '@alex.smith', 'alex.smith', 'alex.x', '@alex.example.com',
      // The username subdomain and an empty path segment do not skip the rule (TEL-2).
      'alex_.t.me', 'https://alex_.t.me', 'alex-x.t.me', 'a.b.t.me', 'https://alex_.telegram.me/', 't.me//alex_', 'https://t.me//alex_example']) {
      const norm = telegram(value);
      expect(norm.errors, value).toEqual([{ field: 'social_telegram', code: 'bad-telegram' }]);
      expect(norm.data.social, value).toEqual([]);
    }
    // Another host is still the wrong network when it is typed as an address (with "/" or ":").
    expect(telegram('x.com/alex_example').errors).toEqual([{ field: 'social_telegram', code: 'wrong-network' }]);
    expect(telegram('https://x.com').errors).toEqual([{ field: 'social_telegram', code: 'wrong-network' }]);
  });

  it('normalizeFields: a WhatsApp number and a Telegram name become links; what cannot be one gets its own error', () => {
    const typed = core.normalizeFields({ name: 'A', social_whatsapp: '+1 555 0101', social_telegram: '@alex_example' }, limits);
    expect(typed.errors).toEqual([]);
    expect(typed.data.social).toEqual([
      { id: 'whatsapp', name: 'WhatsApp', href: 'https://wa.me/15550101' }, { id: 'telegram', name: 'Telegram', href: 'https://t.me/alex_example' },
    ]);
    expect(typed.data.whatsapp).toBeNull();
    const wrong = core.normalizeFields({ name: 'A', social_whatsapp: '555 0101', social_telegram: '@abc', social_pinterest: 'pinterest.com.evil.net/a' }, limits);
    expect(wrong.errors).toEqual([
      { field: 'social_whatsapp', code: 'bad-whatsapp' }, { field: 'social_telegram', code: 'bad-telegram' }, { field: 'social_pinterest', code: 'wrong-network' },
    ]);
    expect(wrong.data.social).toEqual([]);
    // Links still work as in version 1, with https:// added.
    const linked = core.normalizeFields({ name: 'A', social_whatsapp: 'wa.me/15550101', social_telegram: 't.me/alex_example' }, limits);
    expect(linked.data.social.map((s: { href: string }) => s.href)).toEqual(['https://wa.me/15550101', 'https://t.me/alex_example']);
    expect(core.normalizeFields({ name: 'A', social_whatsapp: `+1 ${'5'.repeat(SIGNATURE.maxPhoneChars)}` }, limits).errors).toEqual([{ field: 'social_whatsapp', code: 'too-long' }]);
  });

  it('whatsapp_show: the social links (default), a contact line, or both; the number is typed once', () => {
    const at = (show: string, value: string) => core.normalizeFields({ name: 'A', social_whatsapp: value, whatsapp_show: show }, limits);
    expect(at('social', '+1 555 0101').data.whatsapp).toBeNull();
    expect(at('line', '+1 555 0101').data).toMatchObject({ whatsapp: { text: '+1 555 0101', href: 'https://wa.me/15550101' }, social: [] });
    expect(at('both', '+1 555 0101').data.social).toEqual([{ id: 'whatsapp', name: 'WhatsApp', href: 'https://wa.me/15550101' }]);
    expect(at('both', '+1 555 0101').data.whatsapp).toEqual({ text: '+1 555 0101', href: 'https://wa.me/15550101' });
    // A wa.me link gives "+" and its digits; another WhatsApp address gives no line and a note.
    expect(at('line', 'https://wa.me/15550101').data.whatsapp).toEqual({ text: '+15550101', href: 'https://wa.me/15550101' });
    const channel = at('both', 'https://whatsapp.com/channel/abc');
    expect(channel.data.whatsapp).toBeNull();
    expect(channel.notes).toEqual([{ field: 'social_whatsapp', code: 'whatsapp-no-number' }]);
    expect(channel.data.social).toHaveLength(1);
    expect(at('social', 'https://whatsapp.com/channel/abc').notes).toEqual([]);
    // With "a contact line", a link that holds no number stays with the social links, as W-I62 says (EMA-2).
    for (const link of ['https://whatsapp.com/channel/abc', 'https://wa.me/message/ABCDEF123', 'https://api.whatsapp.com/send?phone=15550101']) {
      const line = at('line', link);
      expect(line.notes, link).toEqual([{ field: 'social_whatsapp', code: 'whatsapp-no-number' }]);
      expect(line.data.whatsapp, link).toBeNull();
      expect(line.data.social, link).toEqual([{ id: 'whatsapp', name: 'WhatsApp', href: link }]);
      expect(core.buildSignature(line.data, line.options), link).toContain(`href="${link.replace(/&/g, '&amp;')}"`);
    }
    // wa.me takes digits only: a "+" before them is dropped, for the social link and the contact line alike (ICO-7).
    expect(at('both', 'https://wa.me/+15550101').data).toMatchObject({ whatsapp: { text: '+15550101', href: 'https://wa.me/15550101' }, social: [{ href: 'https://wa.me/15550101' }] });
    expect(at('both', 'https://wa.me/+15550101').notes).toEqual([]);
    expect(at('social', 'wa.me/+15550101?text=Hi').data.social[0].href).toBe('https://wa.me/15550101?text=Hi');
    // A value that starts like a number is refused as a number (W-I60's hint), not as an address (ICO-7).
    for (const typed of ['+1 555 0101 ext 2', '+\uff11\uff15\uff15\uff15\uff10\uff11\uff10\uff11', '\uff0b1 555 0101', '00 1 555 0101 x2']) {
      expect(at('social', typed).errors, typed).toEqual([{ field: 'social_whatsapp', code: 'bad-whatsapp' }]);
    }
    expect(at('nonsense', '+1 555 0101').options.whatsappShow).toBe('social');
  });

  it('fax and booking: the fax as typed and never linked, the booking link checked like the website', () => {
    const { data, errors } = core.normalizeFields({ name: 'A', fax: ' +1 555 0199 ', booking: 'cal.example.com/alex' }, limits);
    expect(errors).toEqual([]);
    expect(data.fax).toEqual({ label: '', text: '+1 555 0199', href: null });
    expect(data.booking).toEqual({ href: 'https://cal.example.com/alex', label: 'cal.example.com/alex' });
    expect(core.normalizeFields({ name: 'A', fax: 'x'.repeat(SIGNATURE.maxPhoneChars + 1), booking: 'javascript:alert(1)' }, limits).errors).toEqual([
      { field: 'fax', code: 'too-long' }, { field: 'booking', code: 'bad-url' },
    ]);
    expect(core.normalizeFields({ name: 'A', booking: `example.com/${'a'.repeat(SIGNATURE.maxUrlChars)}` }, limits).errors).toEqual([{ field: 'booking', code: 'too-long' }]);
  });

  it('flags: before each number only with the box ticked, one more after the name or before the address; unknown countries ignored', () => {
    const base = { name: 'A', phone: '+961 1 234 567', mobile: '+1 555 0101', fax: '+1 555 0199', social_whatsapp: '+961 3 123 456', whatsapp_show: 'line', address: '1 Example Street' };
    const all = { ...base, flag_phone: 'lb', flag_mobile: 'us', flag_whatsapp: 'lb', flag_fax: 'sh-ac', flag_place: 'address', flag_place_country: 'lb' };
    expect(core.normalizeFields(all, limits).data.flags).toEqual({ phone: null, mobile: null, whatsapp: null, fax: null, address: 'lb', name: null });
    expect(core.normalizeFields({ ...all, flags: 'on' }, limits).data.flags).toEqual({ phone: 'lb', mobile: 'us', whatsapp: 'lb', fax: 'sh-ac', address: 'lb', name: null });
    expect(core.normalizeFields({ ...all, flags: 'on', flag_place: 'name' }, limits).data.flags.name).toBe('lb');
    for (const bad of ['LB', 'xx', '__proto__', 'constructor', '../lb', '']) {
      expect(core.normalizeFields({ ...all, flags: 'on', flag_phone: bad, flag_place_country: bad }, limits).data.flags, bad).toMatchObject({ phone: null, address: null });
    }
    // A flag for a number that is not there is dropped.
    expect(core.normalizeFields({ name: 'A', flags: 'on', flag_phone: 'lb', flag_place: 'address', flag_place_country: 'lb' }, limits).data.flags).toEqual(NO_FLAGS);
  });

  it('cuts the social links at maxSocialLinks (15: thirteen networks, the website and the other link)', () => {
    expect(SIGNATURE.maxSocialLinks).toBe(15);
    const { data } = core.normalizeFields({ ...ALL_FIELDS, social_website: 'on' }, { ...limits, maxSocialLinks: 3 });
    expect(data.social.map((s: { id: string }) => s.id)).toEqual(['linkedin', 'x', 'facebook']);
  });
});

describe('signature-core round 2: contact lines, markers, flags and the logo row (2.2 to 2.4)', () => {
  it('writes the example of 2.2 exactly: X, LinkedIn as a word (the LinkedIn switch off), the website as our link icon, medium, brand colours', async () => {
    const off = await coreWithLinkedinOff();
    const data = { name: 'Alex', social: [{ id: 'x', name: 'X', href: 'https://x.com/alex' }, { id: 'linkedin', name: 'LinkedIn', href: 'https://www.linkedin.com/in/alex' }, { id: 'website', name: 'Website', href: 'https://example.com/' }] };
    const expected = `${TABLE_OPEN}<tr><td colspan="5" height="8" style="height:8px;font-size:1px;line-height:1px">&nbsp;</td></tr><tr><td width="36" height="36" valign="middle" style="width:36px;height:36px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://x.com/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s1/x-000000-36.png" width="36" height="36" alt="X" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:36px;height:36px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="18" style="width:18px;min-width:18px;font-size:1px;line-height:1px">&nbsp;</td><td height="36" valign="middle" style="height:36px;padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><a href="https://www.linkedin.com/in/alex" target="_blank" rel="noopener" style="color:#2563eb;text-decoration:none"><span style="color:#2563eb;text-decoration:none">LinkedIn</span></a></td><td width="18" style="width:18px;min-width:18px;font-size:1px;line-height:1px">&nbsp;</td><td width="36" height="36" valign="middle" style="width:36px;height:36px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://example.com/" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s1/link-2563eb-36.png" width="36" height="36" alt="Website" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:36px;height:36px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td></tr></table>`;
    const html = off.buildSignature(data, { ...OPTIONS, socialStyle: 'icons' });
    expect(html).toBe(`${TABLE_OPEN}<tr><td valign="top" style="padding:0;vertical-align:top;${ARIAL};font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><span style="font-size:15px;font-weight:bold;color:#2563eb">Alex</span>${expected}</td></tr></table>`);
  });

  it('writes the example row of 2.3 exactly: icons mode, medium, teal, a Lebanese flag before the phone number', () => {
    const data = { name: 'Alex', phone: { label: '', text: '+961 1 234 567', href: 'tel:+9611234567' }, flags: { phone: 'lb' } };
    const row = `<tr><td width="22" valign="middle" style="width:22px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="tel:+9611234567" style="text-decoration:none"><img src="https://linktocard.com/i/s1/phone-0f766e-16.png" width="16" height="16" alt="Phone" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:16px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="22" valign="middle" style="width:22px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="tel:+9611234567" style="text-decoration:none"><img src="https://linktocard.com/assets/signature-flags/v1/lb-16.png" width="16" height="12" alt="Lebanon" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:12px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td valign="middle" style="padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><a href="tel:+9611234567" style="color:#666666;text-decoration:none"><span style="color:#666666;text-decoration:none">+961 1 234 567</span></a></td></tr>`;
    const teal = { ...OPTIONS, accent: '#0f766e', contactMarks: 'icons' };
    expect(core.buildSignature(data, teal)).toBe(`${TABLE_OPEN}<tr><td valign="top" style="padding:0;vertical-align:top;${ARIAL};font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><span style="font-size:15px;font-weight:bold;color:#0f766e">Alex</span>${TABLE_OPEN}${row}</table></td></tr></table>`);
    // "Your own" teal with another main colour gives the same icon.
    expect(core.buildSignature(data, { ...teal, accent: '#2563eb', iconColour: 'custom', iconHex: '#0F766E' })).toContain('phone-0f766e-16.png');
  });

  it('colspan="2" on the text cell of every row without a flag when another row has one; no flag cell at all otherwise', () => {
    const data = { ...SMALL, image: null, social: [], flags: { phone: 'us' } };
    const html = core.buildSignature(data, { ...OPTIONS, contactMarks: 'icons' }) as string;
    const rows = html.split('<tr>').filter((row) => row.includes('alt="Phone"') || row.includes('alt="Email"') || row.includes('alt="Website"'));
    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain('alt="United States of America"');
    expect(rows[0]).not.toContain('colspan');
    expect(rows[1]).toContain('<td colspan="2" valign="middle"');
    expect(rows[2]).toContain('<td colspan="2" valign="middle"');
    const plain = core.buildSignature({ ...data, flags: {} }, { ...OPTIONS, contactMarks: 'icons' }) as string;
    expect(plain).not.toMatch(/colspan="2"|signature-flags/);
  });

  it('the company is a row with the office icon only in icons mode with its mark on; it leaves the role line then', () => {
    const data = { ...SMALL, image: null, social: [] };
    const icons = core.buildSignature(data, { ...OPTIONS, contactMarks: 'icons' }) as string;
    expect(icons).toContain('<span style="color:#767676">Sales Manager</span>');
    expect(icons).toContain('alt="Company"');
    expect(icons).toContain(`office-2563eb-16.png`);
    const off = core.buildSignature(data, { ...OPTIONS, contactMarks: 'icons', marks: { ...MARKS_ON, company: false } }) as string;
    expect(off).toContain('<span style="color:#767676">Sales Manager, Example Co</span>');
    expect(off).not.toContain('alt="Company"');
    const labels = core.buildSignature(data, { ...OPTIONS, contactMarks: 'labels' }) as string;
    expect(labels).toContain('<span style="color:#767676">Sales Manager, Example Co</span>');
    // The divider layout writes the company on the left, unless it is a row.
    const left = (contactMarks: string) => (core.buildSignature(data, { ...OPTIONS, template: 'divider', contactMarks }) as string).split('border-left')[0]!;
    expect(left('icons')).not.toContain('Example Co');
    expect(left('labels')).toContain('<span style="color:#767676">Example Co</span>');
  });

  it('labels mode writes the short labels (a typed phone label replaces T:); icons and none modes write a typed label as version 1 does', () => {
    const data = { ...SMALL, image: null, social: [], phone: { label: 'Office', text: '+1 555 0100', href: 'tel:+15550100' }, mobile: { label: '', text: '+1 555 0101', href: 'tel:+15550101' } };
    const lbl = (text: string) => `<span style="color:#767676">${text}&nbsp;</span>`;
    const labels = core.buildSignature(data, { ...OPTIONS, contactMarks: 'labels' }) as string;
    expect(labels).toContain(`<br>${lbl('Office')}<a href="tel:+15550100"`);
    expect(labels).toContain(`${SEP}${lbl('M:')}<a href="tel:+15550101"`);
    expect(labels).toContain(`${SEP}${lbl('E:')}<a href="mailto:alex@example.com"`);
    expect(labels).toContain(`<br>${lbl('W:')}<a href="https://example.com/"`);
    // A line whose mark is off is written as in version 1 (its typed label stays).
    const off = core.buildSignature(data, { ...OPTIONS, contactMarks: 'labels', marks: { ...MARKS_ON, phone: false, email: false } }) as string;
    expect(off).toContain(`<br>${lbl('Office')}<a href="tel:+15550100"`);
    expect(off).toContain(`${SEP}<a href="mailto:alex@example.com"`);
    const none = core.buildSignature(data, OPTIONS) as string;
    expect(none).toContain(`<br>${lbl('Office')}<a href="tel:+15550100"`);
    expect(none).toContain(`${SEP}<a href="tel:+15550101"`);
    const icons = core.buildSignature(data, { ...OPTIONS, contactMarks: 'icons' }) as string;
    expect(icons).toContain(`alt="Phone" border="0"`);
    expect(icons).toMatch(/alt="Phone"[^]*?<td valign="middle" style="padding:0;vertical-align:middle;[^"]*">.*?Office&nbsp;<\/span><a href="tel:\+15550100"/);
    // In a contact table, labels mode puts the label in a cell of its own.
    const table = core.buildSignature({ ...data, flags: { mobile: 'us' } }, { ...OPTIONS, contactMarks: 'labels' }) as string;
    expect(table).toContain(`<td valign="middle" style="padding:0 6px 0 0;vertical-align:middle;${ARIAL};font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#767676">Office</td>`);
    expect(table).toContain('color:#767676">M:</td><td width="22"');
  });

  it('a flag alone makes the contact table; the compact layout never writes icons, flags or the booking link', () => {
    const data = { ...DETAIL_DATA };
    const flagOnly = core.buildSignature(data, { ...OPTIONS, socialStyle: 'text' }) as string;
    expect(flagOnly).toContain('lb-16.png');
    expect(flagOnly).not.toMatch(/\/i\/s1\//);
    expect(flagOnly.match(/<table /g)).toHaveLength(2);
    for (const contactMarks of ['none', 'labels', 'icons']) {
      for (const socialStyle of ['text', 'boxes', 'icons']) {
        const compact = core.buildSignature(data, { ...DETAIL_OPTIONS, template: 'compact', contactMarks, socialStyle }) as string;
        expect(compact, `${contactMarks} ${socialStyle}`).not.toMatch(/<img|cal\.example\.com|Springfield|<table [^]*<table /);
        expect(compact).toContain('>+961 3 123 456</span></a>');
        if (contactMarks === 'labels') expect(compact).toContain('<span style="color:#767676">WA:&nbsp;</span>');
      }
    }
  });

  it('the name flag (20 x 15, inline after the name) and the address flag (16 x 12, before the address)', () => {
    const html = fixture('details.html');
    expect(html).toContain('Alex Example</span>&nbsp;<img src="https://linktocard.com/assets/signature-flags/v1/lb-20.png" width="20" height="15" alt="Lebanon" border="0" style="border:0;outline:none;text-decoration:none;width:20px;height:15px;vertical-align:middle;font-family:Verdana,Geneva,sans-serif;font-size:12px;line-height:14px;color:#767676">');
    expect(html).toMatch(/alt="Address"[^]*?<a href="https:\/\/maps\.example\.com\/\?q=1" target="_blank" rel="noopener" style="text-decoration:none"><img src="https:\/\/linktocard\.com\/assets\/signature-flags\/v1\/lb-16\.png" width="16" height="12" alt="Lebanon"/);
    expect(html).not.toContain('fax-0f766e');
  });

  it('puts at most seven items in a logo row (fewer when a row would not fit a phone), with half the logo size between them and below the first row', () => {
    const html = fixture('icons.html');
    // Beside SMALL's 64 px picture: three rows of four.
    expect(html.match(/<tr><td colspan="7" height="8"/g)).toHaveLength(1);
    expect(html.match(/<tr><td colspan="7" height="18"/g)).toHaveLength(2);
    // SMALL's own picture and ten logos (twelve links, two of them words).
    expect(html.match(/<img /g)).toHaveLength(1 + 10);
    expect(html.match(/<td width="18" style="width:18px;min-width:18px;font-size:1px;line-height:1px">&nbsp;<\/td>/g)).toHaveLength(3 + 3 + 3);
    // Without the picture or the words, small logos: seven in the first row.
    const logosOnly = LOGO_ROW.filter((item) => item.id !== 'linkedin' && item.id !== 'youtube');
    expect(core.buildSignature({ ...ICON_DATA_SET, image: null, social: logosOnly }, { ...ICON_OPTIONS, logoPx: 30 })).toMatch(/<tr><td colspan="13" height="8"/);
    // Every whole size of the slider (spec-round3.md 1.2), and an odd one: the gap is half the size, rounded up.
    for (const px of [16, 17, 30, 36, 40]) {
      const sized = core.buildSignature({ ...ICON_DATA_SET, social: logosOnly.filter((item) => item.id !== 'instagram') }, { ...ICON_OPTIONS, logoPx: px }) as string;
      const g = Math.ceil(px / 2);
      expect(sized).toContain(`<img src="https://linktocard.com/i/s1/x-000000-${px}.png" width="${px}" height="${px}" alt="X"`);
      expect(sized).toContain(`<td width="${g}" style="width:${g}px;min-width:${g}px;font-size:1px;line-height:1px">&nbsp;</td>`);
      expect(sized.match(/<td width="(\d+)" style="width:\d+px;min-width/g)!.every((cell) => cell === `<td width="${g}" style="width:${g}px;min-width`), String(px)).toBe(true);
    }
    // The slider's bounds: a size outside them is clamped, anything else is the default.
    for (const [given, px] of [[8, 16], [99, 40], ['24', 24], [23.6, 24], ['big', 36], [null, 36]] as const) {
      expect(core.buildSignature(ICON_DATA_SET, { ...ICON_OPTIONS, logoPx: given }), String(given)).toContain(`/i/s1/x-000000-${px}.png`);
    }
    // Words in the logo row: YouTube (and Snapchat and Discord), never a picture.
    expect(html).toContain('>YouTube</span></a></td>');
    expect(html).not.toMatch(/youtube-|snapchat-|discord-/);
  });

  it('detectCountry: one country for its own code, the list for a shared one, null without a country code', () => {
    expect(core.detectCountry('+961 1 234 567')).toEqual({ code: '961', countries: ['lb'] });
    expect(core.detectCountry('00961 1 234 567')).toEqual({ code: '961', countries: ['lb'] });
    const one = core.detectCountry('+1 555 0101');
    expect(one.code).toBe('1');
    expect(one.countries).toHaveLength(25);
    expect(one.countries[0]).toBe('us');
    expect(core.detectCountry('+44 20 7946 0000')).toEqual({ code: '44', countries: ['gb', 'gg', 'im', 'je'] });
    expect(core.detectCountry('+7 495 000 00 00').countries).toEqual(['ru', 'kz']);
    for (const none of ['+800 1234', '555', '555 0101', '', '+', 'tel:+1555', '+1 CALL']) expect(core.detectCountry(none), none).toBeNull();
    const list = core.flagCountries() as Array<{ cc: string; name: string }>;
    expect(list.length).toBe(252);
    expect(list.find((item) => item.cc === 'lb')).toEqual({ cc: 'lb', name: 'Lebanon' });
    expect([...list.map((item) => item.name)]).toEqual([...list.map((item) => item.name)].sort(new Intl.Collator('en').compare));
  });
});

describe('signature-core round 2: colours of icons and logos (1.4)', () => {
  // Per glyph, the colour drawn for Brand, Main (#2563eb), Grey, Black, White, Your own (#c2410c); "*" when kept in
  // the official colour although another was chosen (spec-round2.md 1.3 and 1.4).
  const TABLE: Record<string, string[]> = {
    x: ['000000', '000000*', '000000*', '000000', 'ffffff', '000000*'],
    facebook: ['0866ff', '0866ff*', '0866ff*', '0866ff*', '0866ff*', '0866ff*'],
    instagram: ['ff0069', '2563eb', '767676', '000000', 'ffffff', 'c2410c'],
    github: ['181717', '181717*', '181717*', '181717', 'ffffff', '181717*'],
    tiktok: ['000000', '000000*', '000000*', '000000', 'ffffff', '000000*'],
    whatsapp: ['25d366', '25d366*', '25d366*', '25d366*', '25d366*', '25d366*'],
    telegram: ['26a5e4', '26a5e4*', '26a5e4*', '26a5e4*', '26a5e4*', '26a5e4*'],
    pinterest: ['e60023', 'e60023*', 'e60023*', '000000', 'e60023*', 'e60023*'],
    threads: ['000000', '000000*', '000000*', '000000', '000000*', '000000*'],
    // spec-round3.md 1.1: LinkedIn's blue, black or white file; any other choice keeps the blue one, named in W-I32.
    linkedin: ['2867b2', '2867b2*', '2867b2*', '000000', 'ffffff', '2867b2*'],
    link: ['2563eb', '2563eb', '767676', '000000', 'ffffff', 'c2410c'],
    phone: ['2563eb', '2563eb', '767676', '000000', 'ffffff', 'c2410c'],
    pin: ['2563eb', '2563eb', '767676', '000000', 'ffffff', 'c2410c'],
  };
  it('resolveIconColour gives every network every choice as its rules allow', () => {
    const logos = (core.SOCIAL_NETWORKS as Array<{ logo: string | null }>).map((n) => n.logo).filter(Boolean);
    expect(logos.every((logo) => logo! in TABLE)).toBe(true);
    for (const [glyph, row] of Object.entries(TABLE)) {
      (core.ICON_COLOURS as string[]).forEach((iconColour, i) => {
        const got = core.resolveIconColour(glyph, { ...OPTIONS, iconColour, iconHex: '#c2410c' }) as { hex: string; kept: boolean };
        expect(`${got.hex.slice(1)}${got.kept ? '*' : ''}`, `${glyph} ${iconColour}`).toBe(row[i]);
      });
    }
    // A choice equal to the brand colour is honoured: X in "Your own" black, Pinterest in its own red.
    expect(core.resolveIconColour('x', { iconColour: 'custom', iconHex: '#000000' })).toEqual({ hex: '#000000', kept: false });
    expect(core.resolveIconColour('pinterest', { iconColour: 'custom', iconHex: '#E60023' })).toEqual({ hex: '#e60023', kept: false });
  });

  it('every colour the builder writes for a logo is one the icon route hands out (brand, a variant or any colour)', async () => {
    const glyphs = (await import('../../site/public/assets/js/signature-icon-data.js' as string)).ICON_DATA.glyphs as Record<string, { anyColour: boolean; brand: string | null; variants: Record<string, string> }>;
    for (const iconColour of core.ICON_COLOURS as string[]) {
      for (const iconHex of ['#c2410c', '#000000', '#ffffff']) {
        for (const src of core.signaturePictures(ICON_DATA_SET, { ...ICON_OPTIONS, iconColour, iconHex }).map((p: { src: string }) => p.src) as string[]) {
          const [, glyph, hex] = /\/i\/s1\/([a-z0-9]+)-([0-9a-f]{6})-\d+\.png$/.exec(src)!;
          const g = glyphs[glyph!]!;
          expect(g.anyColour || hex === g.brand || Object.values(g.variants).includes(hex!), src).toBe(true);
        }
      }
    }
  });

  it('officialColourNetworks names the logos kept in their own colours (W-I32), in the order of the links', () => {
    expect(core.officialColourNetworks(ICON_DATA_SET, ICON_OPTIONS)).toEqual([]);
    expect(core.officialColourNetworks(ICON_DATA_SET, { ...ICON_OPTIONS, iconColour: 'grey' })).toEqual(['LinkedIn', 'X', 'Facebook', 'GitHub', 'TikTok', 'WhatsApp', 'Telegram', 'Pinterest', 'Threads']);
    expect(core.officialColourNetworks(ICON_DATA_SET, { ...ICON_OPTIONS, iconColour: 'black' })).toEqual(['Facebook', 'WhatsApp', 'Telegram']);
    expect(core.officialColourNetworks(ICON_DATA_SET, { ...ICON_OPTIONS, iconColour: 'white' })).toEqual(['Facebook', 'WhatsApp', 'Telegram', 'Pinterest', 'Threads']);
    // No logo row, no note: words, boxes and the compact layout.
    expect(core.officialColourNetworks(ICON_DATA_SET, { ...OPTIONS, iconColour: 'grey' })).toEqual([]);
    expect(core.officialColourNetworks(ICON_DATA_SET, { ...ICON_OPTIONS, template: 'compact', iconColour: 'grey' })).toEqual([]);
    expect(core.officialColourNetworks({ ...ICON_DATA_SET, social: [LOGO_ROW[3]] }, { ...ICON_OPTIONS, iconColour: 'grey' })).toEqual([]);
  });

  it('iconColourCheck checks the contact icons\' colour against 3:1 on white and on #121212', () => {
    const check = (iconHex: string) => core.iconColourCheck({ ...OPTIONS, iconColour: 'custom', iconHex }, limits) as { hex: string; onLight: number; onDark: number; ok: boolean };
    expect(SIGNATURE.iconContrastMin).toBe(3);
    expect(check('#ffffff')).toMatchObject({ hex: '#ffffff', onLight: 1, ok: false });
    const black = check('#000000');
    expect([black.onLight, black.onDark.toFixed(2), black.ok]).toEqual([21, '1.12', false]);
    const grey = check('#767676');
    expect([grey.onLight.toFixed(2), grey.onDark.toFixed(2), grey.ok]).toEqual(['4.54', '4.12', true]);
    // Brand colours: the contact icons take the main colour.
    expect(core.iconColourCheck(OPTIONS, limits).hex).toBe('#2563eb');
    // With the signature's pictures: a logo drawn in the chosen colour rather than its brand colour is checked, a
    // brand-colour logo is not, and `shown` says whether any picture is in a chosen colour (ICO-2).
    const logos = (fields: Record<string, string>) => {
      const norm = core.normalizeFields({ name: 'A', social_x: 'x.com/a', social_facebook: 'facebook.com/a', social_style: 'icons', ...fields }, limits);
      return core.iconColourCheck(norm.options, limits, core.signaturePictures(norm.data, norm.options)) as { hex: string; onLight: number; onDark: number; ok: boolean; shown: boolean };
    };
    expect(logos({ icon_colour: 'brand' }).shown).toBe(false);
    expect(logos({ icon_colour: 'grey' }).shown).toBe(false);
    expect(logos({ icon_colour: 'white' })).toMatchObject({ shown: true, hex: '#ffffff', onLight: 1, ok: false });
    expect(logos({ icon_colour: 'black' }).shown).toBe(false);
    expect(logos({ icon_colour: 'black', social_instagram: 'instagram.com/a' })).toMatchObject({ shown: true, hex: '#000000', ok: false });
    expect(logos({ icon_colour: 'custom', icon_hex: '#0f766e', social_instagram: 'instagram.com/a' })).toMatchObject({ shown: true, hex: '#0f766e', ok: true });
    expect(logos({ icon_colour: 'white', contact_marks: 'icons', phone: '+1 555 0100' })).toMatchObject({ shown: true, hex: '#ffffff' });
  });
});

describe('signature-core round 2: the pictures and their addresses (1.1, 1.15, 2.1)', () => {
  it('iconSrc, flagSrc and iconBase write the addresses of 2.1 from the page\'s own origin', () => {
    expect(core.iconSrc('https://linktocard.com', 'phone', '#0F766E', 16)).toBe('https://linktocard.com/i/s1/phone-0f766e-16.png');
    expect(core.iconSrc('', 'x', '000000', 36)).toBe('/i/s1/x-000000-36.png');
    expect(core.flagSrc('https://linktocard.com', 'sh-ac', 20)).toBe('https://linktocard.com/assets/signature-flags/v1/sh-ac-20.png');
    for (const [origin, base] of [
      ['https://linktocard.com', 'https://linktocard.com'], ['https://staging.example.workers.dev', 'https://staging.example.workers.dev'],
      ['http://localhost:8787', 'http://localhost:8787'], ['http://127.0.0.1:8787', 'http://127.0.0.1:8787'], ['HTTPS://LinkToCard.com', 'https://linktocard.com'],
      ['http://example.com', 'https://linktocard.com'], ['https://linktocard.com/', 'https://linktocard.com'], ['null', 'https://linktocard.com'],
      ['file://', 'https://linktocard.com'], ['https://a"b.example', 'https://linktocard.com'], ['', 'https://linktocard.com'],
    ]) expect(core.iconBase(origin), origin).toBe(base);
    const staging = core.normalizeFields({ ...ALL_FIELDS, social_style: 'icons', icon_base: 'https://staging.example.workers.dev' }, limits);
    expect(core.buildSignature(staging.data, staging.options)).toContain('src="https://staging.example.workers.dev/i/s1/x-000000-36.png"');
  });

  it('signaturePictures lists each different picture once, in the order the signature has them, with its file\'s bytes', async () => {
    const data = (await import('../../site/public/assets/js/signature-icon-data.js' as string)).ICON_DATA;
    const list = core.signaturePictures(DETAIL_DATA, DETAIL_OPTIONS) as Array<{ src: string; bytes: number; type: string }>;
    const html = core.buildSignature(DETAIL_DATA, DETAIL_OPTIONS) as string;
    const written = [...html.matchAll(/<img src="(https:\/\/linktocard\.com\/[^"]+)"/g)].map((m) => m[1]);
    expect(list.map((p) => p.src)).toEqual([...new Set(written)]);
    expect(written.length).toBeGreaterThan(list.length);
    expect(list[0]).toEqual({ src: 'https://linktocard.com/assets/signature-flags/v1/lb-20.png', bytes: data.flags.lb.bytes[20], type: 'flag' });
    expect(list.find((p) => p.src.endsWith('/phone-0f766e-16.png'))).toEqual({ src: 'https://linktocard.com/i/s1/phone-0f766e-16.png', bytes: data.glyphs.phone.bytes[16], type: 'icon' });
    expect(list.filter((p) => p.src.endsWith('/lb-16.png'))).toHaveLength(1);
    expect(core.signaturePictures(SMALL, OPTIONS)).toEqual([]);
    expect(core.signaturePictures({ ...SMALL, name: '' }, ICON_OPTIONS)).toEqual([]);
  });

  it('ourPicture recognises our icons and flags by host and path, with their bytes; nothing else', async () => {
    const data = (await import('../../site/public/assets/js/signature-icon-data.js' as string)).ICON_DATA;
    const hosts = ['linktocard.com', 'localhost:8787'];
    expect(core.ourPicture('https://linktocard.com/i/s1/phone-0f766e-16.png', hosts)).toEqual({ type: 'icon', glyph: 'phone', hex: '0f766e', px: 16, bytes: data.glyphs.phone.bytes[16] });
    expect(core.ourPicture('https://linktocard.com/i/s1/x-ffffff-42.png?v=1', hosts)).toEqual({ type: 'icon', glyph: 'x', hex: 'ffffff', px: 42, bytes: data.glyphs.x.bytes[42] });
    expect(core.ourPicture('http://localhost:8787/assets/signature-flags/v1/lb-16.png', hosts)).toEqual({ type: 'flag', cc: 'lb', width: 16, bytes: data.flags.lb.bytes[16] });
    for (const other of [
      'https://evil.example/i/s1/phone-0f766e-16.png', 'https://linktocard.com.evil.example/i/s1/phone-0f766e-16.png', 'https://localhost/i/s1/phone-0f766e-16.png',
      'https://linktocard.com/i/s1/phone-0f766e-36.png', 'https://linktocard.com/i/s1/facebook-000000-36.png', 'https://linktocard.com/i/s1/nope-0f766e-16.png',
      'https://linktocard.com/i/s2/phone-0f766e-16.png', 'https://linktocard.com/i/s1/phone-0F766E-16.png', 'https://linktocard.com/assets/signature-flags/v1/xx-16.png',
      'https://linktocard.com/assets/signature-flags/v1/lb-24.png', 'https://linktocard.com/assets/signature-flags/v2/lb-16.png', '/i/s1/phone-0f766e-16.png', 'data:image/png;base64,AA==',
    ]) expect(core.ourPicture(other, hosts), other).toBeNull();
    // Every picture the builder writes is recognised.
    for (const p of core.signaturePictures(DETAIL_DATA, DETAIL_OPTIONS) as Array<{ src: string; bytes: number }>) expect(core.ourPicture(p.src, ['linktocard.com']).bytes).toBe(p.bytes);
  });

  it('the preview loads the same pictures from this site\'s own paths (root-relative), never from another origin', () => {
    const preview = core.buildPreview(DETAIL_DATA, DETAIL_OPTIONS, null) as string;
    const srcs = [...preview.matchAll(/src="([^"]*)"/g)].map((m) => m[1]!);
    expect(srcs.length).toBeGreaterThan(10);
    for (const src of srcs) expect(src, src).toMatch(/^\/(?:i\/s1|assets\/signature-flags\/v1)\//);
    expect(preview).not.toMatch(/https?:|target=|rel=/);
    expect(structureProblems(preview, true)).toEqual([]);
    expect(structureProblems(core.buildSignature(DETAIL_DATA, DETAIL_OPTIONS))).toEqual([]);
    expect(structureProblems(fixture('icons.html'))).toEqual([]);
  });
});

/* ------------------------------------------------------------------ round 3 (reports/email-signature-tool/spec-round3.md, tests B1 to B3) */

describe('signature-core round 3: LinkedIn\'s logo, the logo size, the minimums and the dark choices (B1 to B3)', () => {
  const LI = { id: 'linkedin', name: 'LinkedIn', href: 'https://www.linkedin.com/in/alex' };
  const X = { id: 'x', name: 'X', href: 'https://x.com/alex' };
  const IG = { id: 'instagram', name: 'Instagram', href: 'https://www.instagram.com/alex' };
  const net = (id: string) => ({ id, name: (core.SOCIAL_NETWORKS as Array<{ id: string; name: string }>).find((n) => n.id === id)!.name, href: `https://${id}.example/alex` });
  const ALL = ['linkedin', 'x', 'facebook', 'instagram', 'github', 'tiktok', 'whatsapp', 'telegram', 'pinterest', 'threads'].map(net);
  const R3 = { ...OPTIONS, socialStyle: 'icons', iconContrastMin: SIGNATURE.iconContrastMin };
  const gap = (n: number) => `<td width="${n}" style="width:${n}px;min-width:${n}px;font-size:1px;line-height:1px">&nbsp;</td>`;
  const spacerRow = (cells: number, h: number) => `<tr><td${cells > 1 ? ` colspan="${cells}"` : ''} height="${h}" style="height:${h}px;font-size:1px;line-height:1px">&nbsp;</td></tr>`;
  /** The logo rows of a signature: each table that holds a logo or a word cell, from its first spacer to its end. */
  const logoTables = (html: string): string[] => html.split(TABLE_OPEN).slice(1).filter((t) => /\/i\/s1\/[a-z]+-[0-9a-f]{6}-\d+\.png" width="\d+" height="\d+" alt="(?!Phone|Email|Website)|<td height="\d+" valign="middle"/.test(t.split('</table>')[0]!)).map((t) => t.split('</table>')[0]!);
  const ICON_BYTES = async () => (await import('../../site/public/assets/js/signature-icon-data.js' as string)).ICON_DATA as { glyphs: Record<string, { bytes: Record<number, number>; widths: Record<number, number> }> };

  // spec-round3.md 2.3, copied from the spec: size 24, side layout, no picture, Brand colours, defaults, signature form.
  const EXAMPLE_23 = '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td colspan="5" height="24" style="height:24px;font-size:1px;line-height:1px">&nbsp;</td></tr><tr><td width="29" height="24" valign="middle" style="width:29px;height:24px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://www.linkedin.com/in/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s1/linkedin-2867b2-24.png" width="29" height="24" alt="LinkedIn" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:29px;height:24px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="24" style="width:24px;min-width:24px;font-size:1px;line-height:1px">&nbsp;</td><td width="24" height="24" valign="middle" style="width:24px;height:24px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://x.com/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s1/x-000000-24.png" width="24" height="24" alt="X" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:24px;height:24px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="15" style="width:15px;min-width:15px;font-size:1px;line-height:1px">&nbsp;</td><td width="30" height="30" valign="middle" style="width:30px;height:30px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://www.instagram.com/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s1/instagram-ff0069-30.png" width="30" height="30" alt="Instagram" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:30px;height:30px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td></tr></table>';
  const EXAMPLE_23_WORD = '...<td width="12" style="width:12px;min-width:12px;font-size:1px;line-height:1px">&nbsp;</td><td height="24" valign="middle" style="height:24px;padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><a href="https://www.instagram.com/alex" target="_blank" rel="noopener" style="color:#2563eb;text-decoration:none"><span style="color:#2563eb;text-decoration:none">Instagram</span></a></td></tr></table>';

  it('writes the two HTML strings of 2.3 exactly', () => {
    const data = { name: 'Alex', social: [LI, X, IG] };
    const html = core.buildSignature(data, { ...R3, logoPx: 24 }) as string;
    expect(html).toBe(`${TABLE_OPEN}<tr><td valign="top" style="padding:0;vertical-align:top;${ARIAL};font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><span style="font-size:15px;font-weight:bold;color:#2563eb">Alex</span>${EXAMPLE_23}</td></tr></table>`);
    const word = core.buildSignature(data, { ...R3, logoPx: 24, logoMin: { instagram: 'word' } }) as string;
    expect(word.endsWith(`${EXAMPLE_23_WORD.slice(3)}</td></tr></table>`)).toBe(true);
    // The part before the changed cell is the same as the first string's.
    const cut = EXAMPLE_23.indexOf('<td width="15"');
    expect(word).toContain(EXAMPLE_23.slice(0, cut));
  });

  it('LinkedIn\'s colour table (1.1): its blue, black or white file only, `kept` for the other choices; W-I32 names it then', async () => {
    const rows: Array<[string, string, string, boolean]> = [
      ['brand', 'linkedin', '#2867b2', false], ['accent', 'linkedin', '#2867b2', true], ['grey', 'linkedin', '#2867b2', true],
      ['black', 'linkedinblack', '#000000', false], ['white', 'linkedinwhite', '#ffffff', false], ['custom', 'linkedin', '#2867b2', true],
    ];
    const icons = await ICON_BYTES();
    for (const [iconColour, glyph, hex, kept] of rows) {
      expect(core.resolveLogo('linkedin', { iconColour, iconHex: '#c2410c' }), iconColour).toEqual({ glyph, hex, kept });
      const html = core.buildSignature({ name: 'A', social: [LI] }, { ...R3, iconColour, iconHex: '#c2410c' }) as string;
      const w = icons.glyphs[glyph]!.widths[36];
      expect(html, iconColour).toContain(`<img src="https://linktocard.com/i/s1/${glyph}-${hex.slice(1)}-36.png" width="${w}" height="36" alt="LinkedIn"`);
      expect(core.officialColourNetworks({ name: 'A', social: [LI] }, { ...R3, iconColour }), iconColour).toEqual(kept ? ['LinkedIn'] : []);
    }
    // Its width follows the artwork (it holds the registered mark): 43 at 36 for the blue file, 39 for the black and white.
    expect([icons.glyphs.linkedin!.widths[36], icons.glyphs.linkedinblack!.widths[36], icons.glyphs.linkedinwhite!.widths[24]]).toEqual([43, 39, 26]);
    // Other glyphs: resolveLogo keeps the glyph and gives resolveIconColour's colour.
    expect(core.resolveLogo('x', { iconColour: 'white' })).toEqual({ glyph: 'x', hex: '#ffffff', kept: false });
    expect(core.resolveLogo('facebook', { iconColour: 'black' })).toEqual({ glyph: 'facebook', hex: '#0866ff', kept: true });
    expect(core.resolveLogo('link', { iconColour: 'brand', accent: '#0f766e' })).toEqual({ glyph: 'link', hex: '#0f766e', kept: false });
  });

  it('LinkedIn is a word while the switch is off: in the network list, the HTML, SHRINK\'s recognition and the choices', async () => {
    const list = core.socialNetworks({ logos: { linkedinLogo: false } }) as Array<{ id: string; logo: string | null }>;
    expect(list.find((n) => n.id === 'linkedin')!.logo).toBeNull();
    expect((core.socialNetworks({ logos: { linkedinLogo: true } }) as Array<{ id: string; logo: string | null }>).find((n) => n.id === 'linkedin')!.logo).toBe('linkedin');
    expect(list.filter((n) => n.id !== 'linkedin')).toEqual(core.SOCIAL_NETWORKS.filter((n: { id: string }) => n.id !== 'linkedin'));
    expect(Object.isFrozen(list)).toBe(true);
    const off = await coreWithLinkedinOff();
    const html = off.buildSignature({ name: 'A', social: [LI, X] }, { ...R3, logoPx: 20 }) as string;
    expect(html).toContain('>LinkedIn</span></a></td>');
    expect(html).not.toContain('linkedin-');
    expect(off.belowMinimum({ name: 'A', social: [LI] }, { ...R3, logoPx: 20 })).toEqual([]);
    expect(off.darkLogos({ name: 'A', social: [LI] }, { ...R3, iconColour: 'black' })).toEqual([]);
    expect(off.DEFAULT_OPTIONS.logoMin).toEqual({ facebook: 'min', instagram: 'min' });
    expect(off.ourPicture('https://linktocard.com/i/s1/linkedin-2867b2-24.png', ['linktocard.com'])).toBeNull();
    expect(off.ourPicture('https://linktocard.com/i/s1/linkedinwhite-ffffff-36.png', ['linktocard.com'])).toBeNull();
    expect(off.ourPicture('https://linktocard.com/i/s1/x-000000-24.png', ['linktocard.com'])).not.toBeNull();
  });

  it('LEAD in bar and divider and beside a picture in side, none in stacked or side without one; TRAIL in bar with a picture', () => {
    const picture = { src: 'https://example.com/me.png', width: 40, height: 40, alt: 'Alex', linkHref: null };
    const first = (html: string) => logoTables(html)[0]!;
    const LI_CELL = '<td width="29" height="24" valign="middle"';
    const lead = (template: string, image: unknown) => first(core.buildSignature({ name: 'Alex', image, social: [LI, X] }, { ...R3, template, logoPx: 24 }) as string);
    // c = 24 at 24 px; 12 px of padding stand there already: LEAD 12.
    for (const [template, image] of [['bar', null], ['bar', picture], ['divider', null], ['divider', picture], ['side', picture]] as const) {
      expect(lead(template, image), `${template} ${image ? 'picture' : ''}`).toContain(`<tr>${gap(12)}${LI_CELL}`);
    }
    for (const [template, image] of [['side', null], ['stacked', null], ['stacked', picture]] as const) {
      expect(lead(template, image), `${template} ${image ? 'picture' : ''}`).toContain(`<tr>${LI_CELL}`);
    }
    // LinkedIn not first: no LEAD.
    expect(first(core.buildSignature({ name: 'Alex', image: picture, social: [X, LI] }, { ...R3, template: 'bar', logoPx: 24 }) as string)).toMatch(/<tr><td width="24" height="24"/);
    // TRAIL: LinkedIn last in the bar layout with a picture: max(0, 24 - 16) = 8; not without the picture, not in side.
    const trail = (template: string, image: unknown) => first(core.buildSignature({ name: 'Alex', image, social: [X, LI] }, { ...R3, template, logoPx: 24 }) as string);
    expect(trail('bar', picture)).toMatch(new RegExp(`alt="LinkedIn"[^]*?</a></td>${gap(8).replace(/[()]/g, '\\$&')}</tr>$`));
    for (const [template, image] of [['bar', null], ['side', picture], ['divider', picture]] as const) expect(trail(template, image), template).toMatch(/alt="LinkedIn"[^]*?<\/a><\/td><\/tr>$/);
    // LinkedIn alone, bar with a picture: both, and the spacer spans the three cells.
    const alone = first(core.buildSignature({ name: 'Alex', image: picture, social: [LI] }, { ...R3, template: 'bar', logoPx: 40 }) as string);
    expect(alone.startsWith(`${spacerRow(3, 40)}<tr>${gap(28)}<td width="48" height="40"`)).toBe(true);
    expect(alone.endsWith(`${gap(24)}</tr>`)).toBe(true);
  });

  it('spacers: above the first row max(8, LinkedIn\'s c), between rows half the size or the largest c of both rows, after LinkedIn\'s last row before a disclaimer', () => {
    const seven = ['x', 'facebook', 'instagram', 'github', 'tiktok', 'whatsapp', 'telegram'].map(net);
    // Row 0: seven logos (Instagram at its minimum, 30); row 1: LinkedIn, Pinterest, Threads.
    const data = { name: 'Alex', social: [...seven, net('linkedin'), net('pinterest'), net('threads')], disclaimer: 'Confidential.' };
    const tables = logoTables(core.buildSignature(data, { ...R3, template: 'stacked', logoPx: 24 }) as string);
    expect(tables).toHaveLength(2);
    expect(tables[0]!.startsWith(spacerRow(13, 8))).toBe(true);
    expect(tables[1]!.startsWith(spacerRow(5, 24))).toBe(true);
    expect(tables[1]!.endsWith(`</tr>${spacerRow(5, 24 - 10)}`)).toBe(true);
    // Without a disclaimer, nothing after the row. Without LinkedIn: Instagram at its minimum (30, c 15) in row 0 sets
    // the spacer above row 1 (BRA-2: its clear space is half the glyph on all sides), not half the slider (13).
    expect(logoTables(core.buildSignature({ ...data, disclaimer: '' }, { ...R3, template: 'stacked', logoPx: 24 }) as string)[1]!.endsWith('</td></tr>')).toBe(true);
    const plain = logoTables(core.buildSignature({ ...data, social: [...seven, net('pinterest'), net('threads')] }, { ...R3, template: 'stacked', logoPx: 25 }) as string);
    expect(plain[1]!.startsWith(spacerRow(3, 15))).toBe(true);
    expect(plain[1]!.endsWith('</td></tr>')).toBe(true);
    // Instagram as a word: every item is at the slider's size, so round 2's spacers (8, then half the size).
    const words = logoTables(core.buildSignature({ ...data, social: [...seven, net('pinterest'), net('threads')] }, { ...R3, template: 'stacked', logoPx: 25, logoMin: { instagram: 'word' } }) as string);
    expect(words[0]!.startsWith(spacerRow(13, 8))).toBe(true);
    expect(words[1]!.startsWith(spacerRow(3, 13))).toBe(true);
    // LinkedIn in row 0 (seven items: 5 x 30 + 4 x 15 + 30 + 36 + 30 + 30 = 336): the spacer above row 0 is its c, and so
    // is the one above row 1 (LinkedIn in row r - 1), which holds Threads alone.
    const firstRow = logoTables(core.buildSignature({ name: 'Alex', social: ['x', 'facebook', 'github', 'tiktok', 'whatsapp', 'linkedin', 'pinterest', 'threads'].map(net) }, { ...R3, template: 'stacked', logoPx: 30 }) as string);
    expect(firstRow).toHaveLength(2);
    expect(firstRow[0]!.startsWith(spacerRow(13, 30))).toBe(true);
    expect(firstRow[0]).toContain('alt="LinkedIn"');
    expect(firstRow[1]!.startsWith(spacerRow(1, 30))).toBe(true);
  });

  it('a logo at its minimum keeps its clear space above and below its row (BRA-2, OUT-3): the spacers between rows take every item\'s c', () => {
    // Divider, a long name, slider 16: rows [X, Facebook], [Instagram at 30], [GitHub]. Instagram's c is 15, so both
    // spacers next to its row are 15, not 8; the spacer above row 0 stays 8.
    const data = { name: 'Maximiliana-Theodorakopoulou', social: ['x', 'facebook', 'instagram', 'github'].map(net) };
    const rows = logoTables(core.buildSignature(data, { ...R3, template: 'divider', logoPx: 16 }) as string);
    expect(rows.map((t) => [...t.matchAll(/\/i\/s1\/([a-z]+-[0-9a-f]{6}-\d+)\.png/g)].map((m) => m[1]))).toEqual([['x-000000-16', 'facebook-0866ff-16'], ['instagram-ff0069-30'], ['github-181717-16']]);
    expect(rows.map((t) => /height="(\d+)" style="height:\d+px;font-size:1px;line-height:1px">&nbsp;<\/td><\/tr>/.exec(t)![1])).toEqual(['8', '15', '15']);
    // Stacked, with Website and Other: the link icons of row 1 sit under Instagram (row 0) 15 px down, not 8.
    const nine = ['x', 'facebook', 'instagram', 'github', 'tiktok', 'whatsapp', 'telegram', 'pinterest', 'threads'].map(net);
    const links = [{ id: 'website', name: 'Website', href: 'https://example.com' }, { id: 'custom', name: 'Other', href: 'https://example.org' }];
    const stacked = logoTables(core.buildSignature({ name: 'Alex', social: [...nine, ...links] }, { ...R3, template: 'stacked', logoPx: 16 }) as string);
    expect(stacked).toHaveLength(2);
    expect(stacked[0]).toContain('instagram-ff0069-30.png');
    expect(stacked[1]!.startsWith(spacerRow(7, 15))).toBe(true);
  });

  it('counts rows with LinkedIn\'s width and clear space: a square logo in its place would leave room for one more', () => {
    const order = ['x', 'facebook', 'github', 'tiktok', 'linkedin', 'whatsapp'].map(net);
    // 4 x 36 + 3 x 18 + 36 (LinkedIn's clear space) + 43 = 277; WhatsApp would need 36 + 36 more: 349 > 343.
    const rows = logoTables(core.buildSignature({ name: 'Alex', social: order }, { ...R3, template: 'stacked', logoPx: 36 }) as string);
    expect(rows.map((t) => (t.match(/<img /g) ?? []).length)).toEqual([5, 1]);
    // With the switch off LinkedIn is a word of 8 characters (68 px at 13 px): 4 x 36 + 3 x 18 + 18 + 68 + 18 + 36 = 338, one row.
    const telegram = order.map((item) => (item.id === 'linkedin' ? net('telegram') : item));
    expect(logoTables(core.buildSignature({ name: 'Alex', social: telegram }, { ...R3, template: 'stacked', logoPx: 36 }) as string)).toHaveLength(1);
  });

  it('belowMinimum: Instagram below 30, LinkedIn below 22, none from 30; [] for words, boxes, compact or no name (B2)', () => {
    const data = { name: 'Alex', social: ALL };
    expect(core.belowMinimum(data, { ...R3, logoPx: 29 })).toEqual([{ id: 'instagram', name: 'Instagram', minPx: 30 }]);
    expect(core.belowMinimum(data, { ...R3, logoPx: 21 })).toEqual([{ id: 'linkedin', name: 'LinkedIn', minPx: 22 }, { id: 'instagram', name: 'Instagram', minPx: 30 }]);
    expect(core.belowMinimum(data, { ...R3, logoPx: 22 })).toEqual([{ id: 'instagram', name: 'Instagram', minPx: 30 }]);
    for (const logoPx of [30, 36, 40]) expect(core.belowMinimum(data, { ...R3, logoPx }), String(logoPx)).toEqual([]);
    // Listed whatever the visitor chose: the choice is what makes it a word.
    expect(core.belowMinimum(data, { ...R3, logoPx: 16, logoMin: { instagram: 'word' } }).map((e: { id: string }) => e.id)).toEqual(['linkedin', 'instagram']);
    for (const options of [{ ...R3, socialStyle: 'text' }, { ...R3, socialStyle: 'boxes' }, { ...R3, template: 'compact' }]) expect(core.belowMinimum(data, { ...options, logoPx: 16 })).toEqual([]);
    expect(core.belowMinimum({ ...data, name: '' }, { ...R3, logoPx: 16 })).toEqual([]);
    // In the HTML: 'min' draws it at its minimum (its row as tall as it), 'word' at the slider's height; the rest follow the slider.
    const html = core.buildSignature(data, { ...R3, logoPx: 16 }) as string;
    expect(html).toContain('/i/s1/linkedin-2867b2-22.png" width="26" height="22"');
    expect(html).toContain('/i/s1/instagram-ff0069-30.png" width="30" height="30"');
    expect(html).toContain('/i/s1/facebook-0866ff-16.png" width="16" height="16"');
    const words = core.buildSignature(data, { ...R3, logoPx: 16, logoMin: { instagram: 'word', linkedin: 'word' } }) as string;
    expect(words).toContain('<td height="16" valign="middle" style="height:16px;padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><a href="https://instagram.example/alex"');
    expect(words).not.toMatch(/instagram-|linkedin-/);
  });

  it('darkLogos follows 1.3\'s table: which logos are hard to see on #121212 for each colour choice (B2)', () => {
    const data = { name: 'Alex', social: ALL };
    const ids = (options: Record<string, unknown>) => core.darkLogos(data, { ...R3, ...options }).map((e: { id: string }) => e.id);
    expect(ids({})).toEqual(['x', 'github', 'tiktok', 'threads']);
    expect(ids({ iconColour: 'black' })).toEqual(['linkedin', 'x', 'instagram', 'github', 'tiktok', 'pinterest', 'threads']);
    expect(ids({ iconColour: 'grey' })).toEqual(['x', 'github', 'tiktok', 'threads']);
    expect(ids({ iconColour: 'custom', iconHex: '#333333' })).toEqual(['x', 'instagram', 'github', 'tiktok', 'threads']);
    expect(ids({ iconColour: 'white' })).toEqual(['threads']);
    expect(ids({ iconColour: 'accent' })).toEqual(['x', 'github', 'tiktok', 'threads']);
    const black = core.darkLogos(data, { ...R3, iconColour: 'black' }) as Array<{ id: string; name: string; hex: string; ratio: number; white: boolean; tile: string; tilePx: number | null }>;
    // Instagram's rules allow its logo on a tile (icons.md 2.3; BRA-1): 'allowed', with the smallest tile its clear space
    // allows: 30 + 2 x 15 = 60, more than the largest logo size, so no tile is offered (W-I96).
    expect(black.map((e) => [e.id, e.name, e.hex, e.ratio.toFixed(2), e.white, e.tile, e.tilePx])).toEqual([
      ['linkedin', 'LinkedIn', '#000000', '1.12', true, 'forbidden', null], ['x', 'X', '#000000', '1.12', true, 'unknown', null], ['instagram', 'Instagram', '#000000', '1.12', true, 'allowed', 60],
      ['github', 'GitHub', '#181717', '1.05', true, 'unknown', null], ['tiktok', 'TikTok', '#000000', '1.12', true, 'unknown', null], ['pinterest', 'Pinterest', '#000000', '1.12', false, 'forbidden', null],
      ['threads', 'Threads', '#000000', '1.12', false, 'unknown', null],
    ]);
    // Every network whose rules allow a tile needs one taller than the slider's largest size: W-I96 says so, and no tile
    // is built (spec-round3.md 2.5). If this fails, a tile fits and W-I96 is no longer true.
    for (const entry of black.filter((e) => e.tile === 'allowed')) expect(entry.tilePx!, entry.id).toBeGreaterThan(SIGNATURE.logoMaxPx);
    // The ratios of 1.3: LinkedIn's blue passes (3.28), Facebook 3.88 (1.3 says 3.89; this formula gives 3.8849), Pinterest 3.92, Instagram 4.87.
    expect(['#2867b2', '#0866ff', '#e60023', '#ff0069', '#26a5e4', '#25d366'].map((hex) => core.contrastRatio(hex, '#121212').toFixed(2))).toEqual(['3.28', '3.88', '3.92', '4.87', '6.77', '9.45']);
    // Not listed: a logo made a word below its minimum, words, boxes, compact; and without the 3:1 in the options.
    expect(core.darkLogos({ name: 'Alex', social: [IG] }, { ...R3, iconColour: 'black', logoPx: 20, logoMin: { instagram: 'word' } })).toEqual([]);
    expect(core.darkLogos({ name: 'Alex', social: [IG] }, { ...R3, iconColour: 'black', logoPx: 20 }).map((e: { id: string }) => e.id)).toEqual(['instagram']);
    for (const options of [{ socialStyle: 'text' }, { socialStyle: 'boxes' }, { template: 'compact' }, { iconContrastMin: null }]) expect(core.darkLogos(data, { ...R3, ...options })).toEqual([]);
  });

  it('whiteVersion gives each network the white version its rules allow, or null (B2)', () => {
    const white = Object.fromEntries((core.SOCIAL_NETWORKS as Array<{ id: string; logo: string | null }>).filter((n) => n.logo).map((n) => [n.id, core.whiteVersion(n.logo)]));
    expect(white).toEqual({
      linkedin: { glyph: 'linkedinwhite', hex: '#ffffff' }, x: { glyph: 'x', hex: '#ffffff' }, facebook: null, instagram: { glyph: 'instagram', hex: '#ffffff' },
      github: { glyph: 'github', hex: '#ffffff' }, tiktok: { glyph: 'tiktok', hex: '#ffffff' }, whatsapp: null, telegram: null, pinterest: null, threads: null,
    });
    expect(core.whiteVersion('nope')).toBeNull();
    expect(core.whiteVersion('linkedinwhite')).toBeNull();
    expect([...core.LOGO_MIN_CHOICES]).toEqual(['min', 'word']);
    expect([...core.LOGO_DARK_CHOICES]).toEqual(['keep', 'white', 'word']);
  });

  it('the dark choices write the white version (2.4) or a word; a word in either choice wins; keep leaves the logo as chosen', () => {
    const data = { name: 'Alex', social: [LI, X, IG, net('threads')] };
    const html = core.buildSignature(data, { ...R3, iconColour: 'black', logoPx: 24, logoDark: { linkedin: 'white', x: 'white', instagram: 'white', threads: 'white' } }) as string;
    expect(html).toContain('<img src="https://linktocard.com/i/s1/linkedinwhite-ffffff-24.png" width="26" height="24" alt="LinkedIn"');
    expect(html).toContain('<img src="https://linktocard.com/i/s1/x-ffffff-24.png" width="24" height="24" alt="X"');
    expect(html).toContain('<img src="https://linktocard.com/i/s1/instagram-ffffff-30.png" width="30" height="30" alt="Instagram"');
    // Threads has no white version: 'white' counts as 'keep'.
    expect(html).toContain('/i/s1/threads-000000-24.png');
    // A white logo chosen here is not named in W-I32 (it is not in its own colours) and is marked for iconColourCheck.
    expect(core.officialColourNetworks(data, { ...R3, iconColour: 'grey', logoDark: { x: 'white' } })).toEqual(['LinkedIn', 'Threads']);
    const words = core.buildSignature(data, { ...R3, iconColour: 'black', logoPx: 24, logoDark: { linkedin: 'word', x: 'word', threads: 'word' } }) as string;
    for (const name of ['LinkedIn', 'X', 'Threads']) expect(words).toContain(`<span style="color:#2563eb;text-decoration:none">${name}</span></a></td>`);
    expect(words).not.toMatch(/\/i\/s1\/(?:linkedin|x|threads)/);
    // Brand colours: LinkedIn's blue is not listed, so its dark choice does nothing; X's does.
    const brand = core.buildSignature(data, { ...R3, logoPx: 24, logoDark: { linkedin: 'word', x: 'white' } }) as string;
    expect(brand).toContain('/i/s1/linkedin-2867b2-24.png');
    expect(brand).toContain('/i/s1/x-ffffff-24.png');
    // A word in either choice wins: below its minimum with 'word' and 'white' for the dark, or 'min' and 'word'.
    expect(core.buildSignature({ name: 'A', social: [IG] }, { ...R3, iconColour: 'black', logoPx: 20, logoMin: { instagram: 'word' }, logoDark: { instagram: 'white' } })).not.toContain('instagram-');
    expect(core.buildSignature({ name: 'A', social: [IG] }, { ...R3, iconColour: 'black', logoPx: 20, logoMin: { instagram: 'min' }, logoDark: { instagram: 'word' } })).not.toContain('instagram-');
    // 'keep' (the default): as chosen; so is any value that is not a choice, null and inherited names included.
    expect(core.buildSignature({ name: 'A', social: [IG] }, { ...R3, iconColour: 'black', logoPx: 20 })).toContain('/i/s1/instagram-000000-30.png');
    for (const odd of [null, undefined, 'WORD', 'toString', 1]) {
      const html = core.buildSignature({ name: 'A', social: [IG] }, { ...R3, iconColour: 'black', logoPx: 20, logoMin: { instagram: odd }, logoDark: { instagram: odd } });
      expect(html, String(odd)).toContain('/i/s1/instagram-000000-30.png');
    }
    expect(core.buildSignature({ name: 'A', social: [IG] }, { ...R3, logoPx: 20, logoMin: Object.create({ instagram: 'word' }) })).toContain('/i/s1/instagram-ff0069-30.png');
  });

  it('signaturePictures lists the addresses actually written, with their bytes; iconColourCheck leaves out the dark choice\'s white logos (B3)', async () => {
    const icons = await ICON_BYTES();
    const data = { name: 'Alex', social: [LI, X, IG] };
    const options = { ...R3, logoPx: 24, logoDark: { x: 'white' } };
    expect(core.signaturePictures(data, options)).toEqual([
      { src: 'https://linktocard.com/i/s1/linkedin-2867b2-24.png', bytes: icons.glyphs.linkedin!.bytes[24], type: 'icon' },
      { src: 'https://linktocard.com/i/s1/x-ffffff-24.png', bytes: icons.glyphs.x!.bytes[24], type: 'icon', dark: true },
      { src: 'https://linktocard.com/i/s1/instagram-ff0069-30.png', bytes: icons.glyphs.instagram!.bytes[30], type: 'icon' },
    ]);
    // A new size and LinkedIn's black file, by the colour choice (not marked: it is the Look colour).
    expect(core.signaturePictures({ name: 'A', social: [LI, X] }, { ...R3, logoPx: 17, iconColour: 'black' })).toEqual([
      { src: 'https://linktocard.com/i/s1/linkedinblack-000000-22.png', bytes: icons.glyphs.linkedinblack!.bytes[22], type: 'icon' },
      { src: 'https://linktocard.com/i/s1/x-000000-17.png', bytes: icons.glyphs.x!.bytes[17], type: 'icon' },
    ]);
    // iconColourCheck: X's white logo chosen for the dark background is not checked; the same file chosen as the Look
    // colour (White) is, and fails on white paper.
    const dark = core.signaturePictures({ name: 'A', social: [X] }, options);
    expect(core.iconColourCheck(options, limits, dark)).toMatchObject({ shown: false });
    const look = core.signaturePictures({ name: 'A', social: [X] }, { ...R3, logoPx: 24, iconColour: 'white' });
    expect(look.map((p: { src: string }) => p.src)).toEqual(dark.map((p: { src: string }) => p.src));
    expect(core.iconColourCheck({ ...R3, iconColour: 'white' }, limits, look)).toMatchObject({ shown: true, hex: '#ffffff', onLight: 1, ok: false });
    // LinkedIn's black file chosen as the Look colour is checked like any logo drawn in the chosen colour.
    const li = core.signaturePictures({ name: 'A', social: [LI] }, { ...R3, iconColour: 'black' });
    expect(core.iconColourCheck({ ...R3, iconColour: 'black' }, limits, li)).toMatchObject({ shown: true, hex: '#000000', ok: false });
    expect(core.iconColourCheck(R3, limits, core.signaturePictures({ name: 'A', social: [LI] }, R3))).toMatchObject({ shown: false });
  });

  it('ourPicture recognises LinkedIn\'s files and the new sizes, only in their own colours and from their minimums (B3)', async () => {
    const icons = await ICON_BYTES();
    const hosts = ['linktocard.com'];
    expect(core.ourPicture('https://linktocard.com/i/s1/linkedin-2867b2-24.png', hosts)).toEqual({ type: 'icon', glyph: 'linkedin', hex: '2867b2', px: 24, bytes: icons.glyphs.linkedin!.bytes[24] });
    expect(core.ourPicture('https://linktocard.com/i/s1/x-000000-17.png', hosts)).toEqual({ type: 'icon', glyph: 'x', hex: '000000', px: 17, bytes: icons.glyphs.x!.bytes[17] });
    expect(core.ourPicture('https://linktocard.com/i/s1/linkedinwhite-ffffff-40.png', hosts)).toMatchObject({ glyph: 'linkedinwhite', px: 40 });
    for (const other of ['instagram-ff0069-29', 'linkedin-2867b2-21', 'linkedin-0a66c2-36', 'linkedin-000000-36', 'linkedinblack-2867b2-36', 'x-000000-41', 'x-000000-15', 'x-000000-43']) {
      expect(core.ourPicture(`https://linktocard.com/i/s1/${other}.png`, hosts), other).toBeNull();
    }
  });
});
