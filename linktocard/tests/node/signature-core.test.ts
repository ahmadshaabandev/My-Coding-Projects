// Email signature tool, lane 1 (build spec 8.2): the pure core of site/public/assets/js/signature-core.js, imported as
// Node imports it. The builder's five layouts equal the stored strings of tests/node/fixtures/signature/core/ (copied byte
// for byte from the spec's measured prototype outputs, made from the fictional data SMALL and FULL below); the structure
// rules hold on every layout and option combination; hostile field values never reach the output as markup; and the
// checks of what was typed, the picture choices, the preview, the plain text and the colour checks behave as 3.1 to 3.10
// say. Limits come from SIGNATURE (src/config.ts), or from a limits object the test writes where a list must decide.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { domainToUnicode, fileURLToPath } from 'node:url';
import { type ChildNode, Element, isTag } from 'domhandler';
import { parseDocument } from 'htmlparser2';
import { describe, expect, it } from 'vitest';
import { SIGNATURE } from '../../src/config';
// @ts-expect-error - a plain browser module without types
import * as core from '../../site/public/assets/js/signature-core.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const FIXTURES = join(ROOT, 'tests/node/fixtures/signature/core');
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
const TEMPLATES = ['side', 'stacked', 'divider', 'bar', 'compact'] as const;
const SEP = '<span style="color:#767676">&nbsp;|&nbsp;</span>';
const MARKER = '[Put your picture here]';
const PNG_URI = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

/** Every field of the form filled with fictional values (nine social links, so that boxes take three rows). */
const ALL_FIELDS: Record<string, string> = {
  mail_app: 'any', name: 'Alex Example', title: 'Sales Manager', company: 'Example Co', extra: 'Mon to Fri, 9 to 5',
  phone_label: 'T', phone: '+1 555 0100', mobile_label: 'M', mobile: '+1 555 0101', email: 'alex@example.com', website: 'example.com',
  address: '1 Example Street\nSpringfield', map_url: 'maps.example.com/?q=1', social_linkedin: 'linkedin.com/in/alex-example', social_x: 'x.com/alexexample',
  social_facebook: 'facebook.com/alexexample', social_instagram: 'instagram.com/alexexample', social_youtube: 'youtube.com/@alexexample',
  social_github: 'github.com/alexexample', social_tiktok: 'tiktok.com/@alexexample', social_whatsapp: 'wa.me/15550100',
  social_custom_label: 'Blog', social_custom_url: 'blog.example.com', cta_text: 'Book a call', cta_url: 'example.com/call', cta_style: 'link',
  disclaimer: 'This email is for the person it is addressed to.\nExample Co, registered in Springfield.', social_style: 'text', template: 'side',
};

type Picture = null | { delivery: 'hosted' | 'mailapp' | 'inline'; url: string; dataUri: string; width: number; height: number; alt: string };
const PICTURES: Record<string, Picture> = {
  none: null,
  mailapp: { delivery: 'mailapp', url: '', dataUri: '', width: 64, height: 32, alt: 'Example Co' },
  hosted: { delivery: 'hosted', url: 'https://example.com/logo-128.png', dataUri: '', width: 64, height: 32, alt: 'Example Co' },
  inline: { delivery: 'inline', url: '', dataUri: PNG_URI, width: 64, height: 32, alt: 'Example Co' },
};

const TAGS = new Set(['table', 'tr', 'td', 'a', 'img', 'span', 'br']);
const ATTRS = new Set(['role', 'cellpadding', 'cellspacing', 'border', 'style', 'valign', 'width', 'height', 'bgcolor', 'colspan', 'href', 'target', 'src', 'alt']);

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
      if (preview ? !/^(?:blob:|data:image\/(?:png|jpeg);base64,)/.test(src) : !/^(?:https:\/\/|data:image\/(?:png|jpeg);base64,)/.test(src)) problems.push(`img src ${src.slice(0, 40)}`);
    }
    if (element.name === 'a') {
      const href = element.attribs.href ?? '';
      if (preview) {
        if (href !== '#') problems.push(`preview href ${href}`);
        if (element.attribs.tabindex !== '-1') problems.push('preview link without tabindex="-1"');
        if (element.attribs.target !== undefined) problems.push('preview link with a target');
      } else {
        if (!/^(?:https?:|mailto:|tel:)/.test(href)) problems.push(`href ${href}`);
        if (element.attribs.target !== undefined && (element.attribs.target !== '_blank' || !/^https?:/.test(href))) problems.push(`target on ${href}`);
        if (/^https?:/.test(href) && element.attribs.target !== '_blank') problems.push(`no target on ${href}`);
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
  it('lists the layouts, mail apps, fonts, sizes, accents and networks of the spec', () => {
    expect([...core.TEMPLATES]).toEqual([...TEMPLATES]);
    expect([...core.MAIL_APPS]).toEqual(['any', 'gmail', 'outlook-classic', 'outlook-new', 'outlook-mac', 'apple-mail', 'iphone', 'thunderbird']);
    // Every mail app of the form is in exactly one of the config's two picture lists.
    expect([...SIGNATURE.mailAppPictureApps, ...SIGNATURE.inlinePictureApps].sort()).toEqual([...core.MAIL_APPS].sort());
    expect(core.FONTS).toEqual({
      arial: 'Arial,Helvetica,sans-serif', verdana: 'Verdana,Geneva,sans-serif', tahoma: 'Tahoma,Geneva,sans-serif',
      trebuchet: "'Trebuchet MS',Arial,sans-serif", georgia: "Georgia,'Times New Roman',serif", courier: "'Courier New',Courier,monospace",
    });
    expect(core.SIZES).toEqual({ small: [12, 16], medium: [13, 18], large: [14, 20] });
    expect(core.ACCENTS).toEqual([
      { id: 'blue', hex: '#2563eb' }, { id: 'teal', hex: '#0f766e' }, { id: 'green', hex: '#15803d' },
      { id: 'amber', hex: '#b45309' }, { id: 'orange', hex: '#c2410c' }, { id: 'violet', hex: '#7c3aed' },
    ]);
    expect(core.SOCIAL_NETWORKS.map((n: { id: string; name: string; hosts: string[] }) => [n.id, n.name, [...n.hosts]])).toEqual([
      ['linkedin', 'LinkedIn', ['linkedin.com']], ['x', 'X', ['x.com', 'twitter.com']], ['facebook', 'Facebook', ['facebook.com', 'fb.com']],
      ['instagram', 'Instagram', ['instagram.com']], ['youtube', 'YouTube', ['youtube.com', 'youtu.be']], ['github', 'GitHub', ['github.com']],
      ['tiktok', 'TikTok', ['tiktok.com']], ['whatsapp', 'WhatsApp', ['wa.me', 'whatsapp.com']],
    ]);
    // Eight networks and the one "other" link: no filled box is ever dropped.
    expect(core.SOCIAL_NETWORKS.length + 1).toBe(SIGNATURE.maxSocialLinks);
    expect(core.BOXES_PER_ROW).toBe(3);
    expect(core.PICTURE_MARKER).toBe(MARKER);
    expect(core.DEFAULT_OPTIONS).toEqual(OPTIONS);
    expect(core.EXAMPLE_FIELDS).toEqual({ name: 'Alex Example', title: 'Sales Manager', company: 'Example Co', phone: '+1 555 0100', email: 'alex@example.com', website: 'example.com' });
    expect(Object.isFrozen(core.TEMPLATES) && Object.isFrozen(core.DEFAULT_OPTIONS) && Object.isFrozen(core.SOCIAL_NETWORKS[0].hosts)).toBe(true);
  });
});

describe('signature-core: the builder (3.2, 3.3)', () => {
  it('writes each layout exactly as the stored strings, byte for byte', () => {
    for (const template of TEMPLATES) {
      expect(core.buildSignature(SMALL, { ...OPTIONS, template }), `${template}.small.html`).toBe(fixture(`${template}.small.html`));
      expect(core.buildSignature(FULL, { ...OPTIONS, template, socialStyle: 'boxes' }), `${template}.boxes.html`).toBe(fixture(`${template}.boxes.html`));
    }
  });

  it('has the measured sizes of 3.3', () => {
    const sizes = Object.fromEntries(TEMPLATES.map((template) => [template, [core.buildSignature(SMALL, { ...OPTIONS, template }).length, core.buildSignature(FULL, { ...OPTIONS, template, socialStyle: 'boxes' }).length]]));
    expect(sizes).toEqual({ side: [1798, 3647], stacked: [1742, 3579], divider: [2008, 3857], bar: [1923, 3772], compact: [1438, 1859] });
    const labelled = { ...SMALL, phone: { ...SMALL.phone, label: 'T' }, mobile: { label: 'M', text: '+1 555 0101', href: 'tel:+15550101' }, extra: 'Mon to Fri, 9 to 5' };
    expect(core.buildSignature(labelled, OPTIONS)).toHaveLength(2125);
    expect(core.buildSignature({ ...SMALL, image: { ...SMALL.image, src: null } }, OPTIONS)).toHaveLength(1562);
    expect(core.buildSignature({ ...SMALL, social: [] }, OPTIONS)).toHaveLength(1412);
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
        for (const socialStyle of ['text', 'boxes']) {
          for (const cta of ['link', 'button']) {
            for (const picture of [PICTURES.none, PICTURES.mailapp]) {
              const { data, options, errors } = core.normalizeFields({ ...fields, template, social_style: socialStyle, cta_style: cta, image: picture }, limits);
              expect(errors).toEqual([]);
              const html = core.buildSignature(data, options);
              const where = `${template} ${socialStyle} ${cta} ${Object.keys(fields).join(',')}`;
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
    expect(built).toBeGreaterThan(5000);
  });

  it('obeys the structure rules on every layout, social style, call to action and picture delivery, and so does the preview', () => {
    for (const template of TEMPLATES) {
      for (const socialStyle of ['text', 'boxes']) {
        for (const cta of ['link', 'button']) {
          for (const [delivery, picture] of Object.entries(PICTURES)) {
            const mailApp = delivery === 'inline' ? 'thunderbird' : 'any';
            const { data, options, errors } = core.normalizeFields({ ...ALL_FIELDS, mail_app: mailApp, template, social_style: socialStyle, cta_style: cta, image: picture }, limits);
            expect(errors).toEqual([]);
            const where = `${template} ${socialStyle} ${cta} ${delivery}`;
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
  });

  it('puts three names in boxes to a row: nine links take three rows', () => {
    const { data, options } = core.normalizeFields({ ...ALL_FIELDS, social_style: 'boxes' }, limits);
    expect(data.social).toHaveLength(9);
    const html = core.buildSignature(data, options);
    expect(html.match(/border:1px solid #2563eb/g)).toHaveLength(9);
    expect(html.match(/<tr><td colspan="5" height="8"/g)).toHaveLength(1);
    expect(html.match(/<tr><td colspan="5" height="6"/g)).toHaveLength(2);
    // compact always writes the links as words, without picture, address, extra line or call to action.
    const compact = core.buildSignature(data, { ...options, template: 'compact' });
    expect(compact).not.toMatch(/border:1px solid|<img|1 Example Street|Mon to Fri|Book a call/);
    expect(compact).toContain('>Blog</span></a>');
  });

  it('chooses fonts, sizes and colours from its own tables: unknown values fall back to the defaults', () => {
    const html = core.buildSignature(SMALL, { template: 'nope', font: 'comic', size: 'huge', accent: 'red', text: 'expression(alert(1))', muted: '#ABCDEF', socialStyle: 'icons' });
    expect(html).toBe(core.buildSignature(SMALL, { ...OPTIONS, muted: '#abcdef' }));
    expect(core.buildSignature(SMALL, { ...OPTIONS, font: 'georgia', size: 'large' })).toContain("font-family:Georgia,'Times New Roman',serif;font-size:14px;line-height:20px");
  });

  it('writes the picture only with an https or a PNG or JPEG data: source and whole-number sizes, else the marker', () => {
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
  const TEXT_FIELDS = ['name', 'title', 'company', 'extra', 'phone_label', 'phone', 'mobile_label', 'mobile', 'email', 'address', 'social_custom_label', 'cta_text', 'disclaimer'];
  const URL_FIELDS = ['website', 'map_url', 'social_linkedin', 'social_x', 'social_facebook', 'social_instagram', 'social_youtube', 'social_github', 'social_tiktok', 'social_whatsapp', 'social_custom_url', 'cta_url'];

  function check(html: string, where: string, preview = false): void {
    expect(html, where).not.toMatch(/<script/i);
    expect(markupOnly(html), where).not.toMatch(/\son\w+=/i);
    expect(html.includes('\u202E'), where).toBe(false);
    const { elements } = allElements(parseDocument(html).children);
    for (const element of elements) {
      for (const name of Object.keys(element.attribs)) expect(name, where).not.toMatch(/^on/i);
      if (element.attribs.href !== undefined) expect(element.attribs.href, where).toMatch(preview ? /^#$/ : /^(?:https?:|mailto:|tel:)/);
      if (element.attribs.src !== undefined) expect(element.attribs.src, where).toMatch(preview ? /^blob:|^data:image\/(?:png|jpeg);base64,/ : /^https:|^data:image\/(?:png|jpeg);base64,/);
    }
    if (html) expect(structureProblems(html, preview), where).toEqual([]);
  }

  it('never puts a script, an event handler, another scheme or a direction override into the output, and nothing throws', () => {
    for (const value of HOSTILE) {
      const cases: Array<Record<string, unknown>> = [];
      for (const key of [...TEXT_FIELDS, ...URL_FIELDS]) cases.push({ ...ALL_FIELDS, [key]: value });
      cases.push(Object.fromEntries(Object.keys(ALL_FIELDS).map((key) => [key, value])));
      cases.push({ ...ALL_FIELDS, image: { delivery: 'hosted', url: value, dataUri: value, width: value, height: value, alt: value } });
      cases.push({ ...ALL_FIELDS, mail_app: 'thunderbird', image: { delivery: 'inline', url: value, dataUri: value, width: 64, height: 64, alt: value } });
      for (const fields of cases) {
        for (const template of TEMPLATES) {
          for (const socialStyle of ['text', 'boxes']) {
            const { data, options } = core.normalizeFields({ ...fields, template, social_style: socialStyle }, limits);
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
      social: [{ id: 'x', name: '"><script>', href: 'vbscript:msgbox(1)' }],
      image: { src: 'javascript:alert(1)', width: 64, height: 64, alt: '"onload="x', linkHref: 'javascript:alert(1)' },
    };
    for (const template of TEMPLATES) check(core.buildSignature(data, { ...OPTIONS, template }), template);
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
    expect(example.options).toEqual(OPTIONS);
    expect(example.data).toEqual({
      name: 'Alex Example', title: 'Sales Manager', company: 'Example Co', extra: '',
      phone: { label: '', text: '+1 555 0100', href: 'tel:+15550100' }, mobile: null,
      email: { text: 'alex@example.com', href: 'mailto:alex@example.com' }, website: { href: 'https://example.com/', label: 'example.com' },
      address: '', mapUrl: null, social: [], cta: null, disclaimer: '', image: null,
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
    expect(data.social.map((s: { id: string }) => s.id)).toEqual(['linkedin', 'facebook', 'instagram', 'youtube', 'github', 'tiktok', 'whatsapp', 'custom']);
    expect(data.social[7]).toEqual({ id: 'custom', name: 'Blog', href: 'https://blog.example.com/' });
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
    expect(options).toEqual({ template: 'bar', font: 'courier', size: 'small', accent: '#0f766e', text: '#666666', muted: '#767676', socialStyle: 'boxes' });
    expect(errors).toEqual([{ field: 'muted_colour', code: 'bad-colour' }]);
    expect(core.normalizeFields({ name: 'A', template: 'fancy', font: 'constructor', size: '__proto__' }, limits).options).toEqual(OPTIONS);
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
    expect(core.buildPlainText(SMALL)).toBe(['Alex Example', 'Sales Manager, Example Co', '+1 555 0100 | alex@example.com', 'https://example.com/', 'LinkedIn: https://www.linkedin.com/in/alex-example', 'X: https://x.com/alexexample'].join('\n'));
    expect(core.buildPlainText(FULL)).toBe([
      'Alex Example', 'Sales Manager, Example Co', '+1 555 0100 | alex@example.com', 'https://example.com/', '1 Example Street, Springfield',
      'LinkedIn: https://www.linkedin.com/in/alex-example', 'X: https://x.com/alexexample', 'GitHub: https://github.com/alexexample', 'Book a call: https://example.com/call',
      '', 'This email is for the person it is addressed to.',
    ].join('\n'));
    const { data } = core.normalizeFields(ALL_FIELDS, limits);
    expect(core.buildPlainText(data)).toBe([
      'Alex Example', 'Sales Manager, Example Co', 'Mon to Fri, 9 to 5', 'T +1 555 0100 | M +1 555 0101 | alex@example.com', 'https://example.com/',
      '1 Example Street, Springfield', 'LinkedIn: https://linkedin.com/in/alex-example', 'X: https://x.com/alexexample', 'Facebook: https://facebook.com/alexexample',
      'Instagram: https://instagram.com/alexexample', 'YouTube: https://youtube.com/@alexexample', 'GitHub: https://github.com/alexexample',
      'TikTok: https://tiktok.com/@alexexample', 'WhatsApp: https://wa.me/15550100', 'Blog: https://blog.example.com/', 'Book a call: https://example.com/call',
      '', 'This email is for the person it is addressed to.', 'Example Co, registered in Springfield.',
    ].join('\n'));
    // The compact layout leaves out the extra line, the address and the call to action: so does its plain text.
    const compactHtml = core.buildSignature(data, { ...OPTIONS, template: 'compact' });
    const compactText = core.buildPlainText(data, { ...OPTIONS, template: 'compact' });
    for (const part of ['Mon to Fri, 9 to 5', '1 Example Street', 'Book a call']) {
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

  it('colourChecks checks text, muted and accent against our two thresholds', () => {
    const checks = core.colourChecks(OPTIONS, limits);
    expect(checks.map((c: { role: string; hex: string; ok: boolean }) => [c.role, c.hex, c.ok])).toEqual([['text', '#666666', true], ['muted', '#767676', true], ['accent', '#2563eb', true]]);
    expect(two(checks[0].onLight)).toBe('5.74');
    expect(two(checks[0].onDark)).toBe('3.26');
    const pale = core.colourChecks({ ...OPTIONS, text: '#999999', muted: '#222222', accent: '#ffff00' }, limits);
    expect(pale.map((c: { ok: boolean }) => c.ok)).toEqual([false, false, false]);
    expect(core.colourChecks({ ...OPTIONS, text: '#333333' }, { ...limits, contrastDarkMin: 1 })[0].ok).toBe(true);
  });
});
