// Email signature tool, round 4 (reports/email-signature-tool/spec-round4.md 1.6, 2 and test 5.2 B6): the alignment
// rules of the signature's HTML, checked on the markup alone (htmlparser2 and domhandler, no browser) over about a
// thousand signatures: five layouts x three text sizes x six logo sizes x three link sets (the audit's sets A and B, and
// A-stray: set A with the logo_min_* fields of a round 4 form, which change nothing since round 5) x four mixes of the
// picture, the name flag, a contact flag and a two-line address; then the other link styles, contact marks and the
// button. Round 5 (spec-round5.md 1.1, 5.2 item 10): every logo is drawn at the slider's size, LinkedIn's and
// Instagram's included, so E is the slider's value, read here from the logo pictures. What a mail app does with this
// markup is not tested here (no mail app can run in this environment; spec-round4.md 1.6, "Not tested").
import { type ChildNode, Element, isTag } from 'domhandler';
import { parseDocument } from 'htmlparser2';
import { describe, expect, it } from 'vitest';
import { SIGNATURE } from '../../src/config';
// @ts-expect-error - a plain browser module without types
import * as core from '../../site/public/assets/js/signature-core.js';
// @ts-expect-error - a plain browser module without types
import { ICON_DATA } from '../../site/public/assets/js/signature-icon-data.js';

/* eslint-disable @typescript-eslint/no-explicit-any -- plain browser modules without types */
type Glyph = { clearRatio: number };
const GLYPHS = ICON_DATA.glyphs as Record<string, Glyph>;

const SET_A = ['linkedin', 'x', 'instagram', 'github', 'whatsapp', 'telegram'];
const SET_B = ['facebook', 'tiktok', 'threads', 'pinterest'];
const SLIDERS = [16, 20, 24, 29, 36, 40];
const SIZES = ['small', 'medium', 'large'] as const;
const LINK: Record<string, string> = {
  linkedin: 'linkedin.com/in/alex-example', x: 'x.com/alexexample', instagram: 'instagram.com/alexexample', github: 'github.com/alexexample',
  whatsapp: '+1 555 0100', telegram: '@alexexample', facebook: 'facebook.com/alexexample', tiktok: 'tiktok.com/@alexexample',
  threads: 'threads.net/@alexexample', pinterest: 'pinterest.com/alexexample',
};
const BASE: Record<string, string> = {
  name: 'Alex Example', title: 'Sales Manager', company: 'Example Co', phone: '+1 555 0100', email: 'alex@example.com', website: 'example.com',
  contact_marks: 'icons', social_style: 'icons', disclaimer: 'This email is confidential.',
};
const SETS: Record<string, Record<string, string>> = {
  A: Object.fromEntries(SET_A.map((id) => [`social_${id}`, LINK[id]!])),
  B: { ...Object.fromEntries(SET_B.map((id) => [`social_${id}`, LINK[id]!])), social_website: 'on', social_custom_label: 'Portfolio', social_custom_url: 'portfolio.example.com' },
  // Round 4's "As a word" choices, as an old form state might still send them: ignored (spec-round5.md 1.2).
  'A-stray': { ...Object.fromEntries(SET_A.map((id) => [`social_${id}`, LINK[id]!])), logo_min_linkedin: 'word', logo_min_instagram: 'word' },
};
/** The four mixes of the picture, the name flag, a contact flag (before the phone number) and a two-line address. */
const MIXES: Record<string, { picture: boolean; nameFlag: boolean; contactFlag: boolean; address: boolean }> = {
  none: { picture: false, nameFlag: false, contactFlag: false, address: false },
  all: { picture: true, nameFlag: true, contactFlag: true, address: true },
  'picture and address': { picture: true, nameFlag: false, contactFlag: false, address: true },
  flags: { picture: false, nameFlag: true, contactFlag: true, address: false },
};

function build(fields: Record<string, string>, mix: (typeof MIXES)[string]): { html: string; data: any; options: any } {
  const norm = core.normalizeFields({ ...fields, ...(mix.address ? { address: '1 Example Street\nSpringfield' } : {}) }, SIGNATURE);
  expect(norm.errors).toEqual([]);
  const data = norm.data;
  data.flags = { ...data.flags, name: mix.nameFlag ? 'gb' : null, phone: mix.contactFlag ? 'us' : null, address: mix.contactFlag && mix.address ? 'gb' : null };
  if (mix.picture) data.image = { src: 'https://example.com/alex.png', width: 80, height: 80, alt: 'Alex Example' };
  return { html: core.buildSignature(data, norm.options) as string, data, options: norm.options };
}

/* ------------------------------------------------------------------ reading the markup */

function elementsOf(nodes: ChildNode[], out: Element[] = []): Element[] {
  for (const node of nodes) {
    if (!isTag(node)) continue;
    out.push(node);
    elementsOf(node.children, out);
  }
  return out;
}
const styleOf = (element: Element): Record<string, string> =>
  Object.fromEntries((element.attribs.style ?? '').split(';').filter(Boolean).map((part) => [part.slice(0, part.indexOf(':')), part.slice(part.indexOf(':') + 1)]));
const kids = (element: Element): Element[] => element.children.filter(isTag) as Element[];
const textData = (node: ChildNode): string => (node.type === 'text' ? (node as unknown as { data: string }).data : '');
/** The text of an element outside nested tables (a container cell's table is a block of its own). */
function ownText(element: Element): string {
  let text = '';
  for (const node of element.children) {
    if (node.type === 'text') text += textData(node);
    else if (isTag(node) && node.name !== 'table') text += ownText(node);
  }
  return text;
}
/** Text that is more than white space and no-break spaces (a spacer, gap or empty cell holds only &nbsp;). */
const hasText = (element: Element): boolean => ownText(element).replace(/[\s\u00a0]/g, '') !== '';
const ancestors = (element: Element): Element[] => {
  const out: Element[] = [];
  for (let node = element.parent; node && isTag(node as ChildNode); node = node.parent) out.push(node as Element);
  return out;
};
const closestTd = (element: Element): Element => ancestors(element).find((node) => node.name === 'td')!;
const px = (value: string | undefined): number => (value && /^\d+px$/.test(value) ? Number(value.slice(0, -2)) : Number.NaN);
const isOurs = (src: string): boolean => /\/i\/s3\/[a-z]+-[0-9a-f]{6}-\d+\.png$/.test(src);
const isFlag = (src: string): boolean => /\/assets\/signature-flags\/v1\/[a-z-]+-\d+\.png$/.test(src);
/** A cell of a logo row: it has both height and valign (a spacer has no valign, a contact cell no height). */
const isRowCell = (td: Element): boolean => td.attribs.height !== undefined && td.attribs.valign !== undefined;
/** The "Made with Link To Card" line's cell (spec-round6.md 2.14): a text cell on 11 px / 15 px holding exactly its words. */
const isMadeWith = (td: Element): boolean => styleOf(td)['font-size'] === '11px' && styleOf(td)['line-height'] === '15px' && ownText(td) === core.MADE_WITH.text;
/** The disclaimer's cell: the one text cell on 11 px / 15 px without a border (a box at the small size is 11 px too) that is
 * not the "Made with" line. */
const isDisclaimer = (td: Element): boolean => styleOf(td)['font-size'] === '11px' && styleOf(td)['line-height'] === '15px' && styleOf(td).border === undefined && hasText(td) && !isMadeWith(td);
/**
 * The table of the layout's columns (polish 3): the signature's table, or, when a layout of several columns has a
 * disclaimer or the "Made with" line (spec-round6.md 2.14), the table in the first row of the one-column wrapper around it.
 */
function layoutTableOf(outer: Element): Element {
  const first = kids(outer)[0];
  const cells = first ? kids(first) : [];
  const inner = cells.length === 1 ? kids(cells[0]!).filter((element) => element.name === 'table') : [];
  const wrapper = inner.length === 1 && kids(cells[0]!).length === 1 && kids(outer).some((tr) => kids(tr).some((td) => isDisclaimer(td) || isMadeWith(td))) && kids(kids(inner[0]!)[0]!).length > 1;
  return wrapper ? inner[0]! : outer;
}

const TABLE_OPEN = '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt">';

/* ------------------------------------------------------------------ the rules of spec-round4.md 5.2 B6 */

interface Expect {
  /** E and G as 1.6 computes them, and the vertical gap V of the text size. */
  E: number;
  G: number;
  V: number;
  logos: boolean;
  /** Whether the signature ends with the "Made with Link To Card" line (spec-round6.md 2.14): the form's default. */
  line: boolean;
}

/** Every rule of 5.2 B6 that `html` breaks, as readable lines. */
function problems(html: string, want: Expect, template: string): string[] {
  const out: string[] = [];
  const say = (text: string): void => {
    if (out.length < 12) out.push(text);
  };
  if (/<style|\sclass=/i.test(html)) say('a style element or a class attribute');
  const doc = parseDocument(html);
  const all = elementsOf(doc.children);
  const outer = all[0]!;
  // Line heights and font sizes: px only (M16).
  for (const element of all) {
    const style = styleOf(element);
    if (style['line-height'] !== undefined && !/^\d+px$/.test(style['line-height'])) say(`line-height ${style['line-height']}`);
    if (style['font-size'] !== undefined && !/^\d+px$/.test(style['font-size'])) say(`font-size ${style['font-size']}`);
  }
  // Pictures and their cells (M2, M5, M7).
  const imgs = all.filter((element) => element.name === 'img');
  for (const img of imgs) {
    const src = img.attribs.src ?? '';
    const style = styleOf(img);
    const where = src.slice(-30);
    if (img.attribs.border !== '0' || style.width !== `${img.attribs.width}px` || style.height !== `${img.attribs.height}px` || !/^\d+$/.test(img.attribs.width ?? '') || !/^\d+$/.test(img.attribs.height ?? '')) say(`img sizes or border: ${where}`);
    if (style.display !== 'block' || style.border !== '0' || Object.keys(style).some((name) => name.startsWith('margin'))) say(`img display, border or margin: ${where}`);
    const cell = closestTd(img);
    const cellStyle = styleOf(cell);
    const main = !isOurs(src) && !isFlag(src);
    if (elementsOf(cell.children).filter((element) => element.name === 'img').length !== 1 || hasText(cell)) say(`a picture cell with more than its picture: ${where}`);
    if (cellStyle['font-size'] !== '1px' || cellStyle['line-height'] !== '1px' || (cell.attribs.style ?? '').includes('mso-line-height-rule')) say(`a picture cell without 1 px lines: ${where}`);
    // The main picture is top-aligned; in stacked its cell is alone in its row and, as 2.1's frame writes it, has no valign.
    const align = main ? 'top' : 'middle';
    const stackedPicture = main && template === 'stacked';
    if (!stackedPicture && (cell.attribs.valign !== align || cellStyle['vertical-align'] !== align)) say(`a picture cell not ${align}: ${where}`);
    for (const td of ancestors(img).filter((node) => node.name === 'td')) {
      const tdStyle = styleOf(td);
      if ((td.attribs.style ?? '').includes('mso-line-height-rule') || px(tdStyle['line-height'] ?? '1px') > 1) say(`an ancestor cell of a picture with a line height: ${where}`);
    }
  }
  // Narrow windows (polish 1): a browser squeezes a cell with a width down to what it holds when the table is wider than
  // the window (a phone), so every cell with a width keeps it with the same min-width: the mark, flag, empty, gap, box
  // gap and bar cells. A logo cell is exempt: its picture is as wide as the cell.
  const tds = all.filter((element) => element.name === 'td');
  for (const td of tds) {
    if (td.attribs.width === undefined) continue;
    const logo = isRowCell(td) && elementsOf(td.children).some((element) => element.name === 'img' && element.attribs.width === td.attribs.width);
    if (!logo && styleOf(td)['min-width'] !== `${td.attribs.width}px`) say(`a cell of width ${td.attribs.width} without the same min-width`);
  }
  // A separator breaks after its bar (polish 1): a no-break space after the bar would start a wrapped line one space in.
  if (/\|&nbsp;/.test(html)) say('a separator with a no-break space after its bar');
  // Vertical padding only on a cell alone in its row (M4; Outlook gives every cell of a row the largest, F11), except a
  // row of boxes, whose cells all have the same.
  for (const td of tds) {
    const padding = (styleOf(td).padding ?? '0').split(' ');
    const vertical = padding[0] !== '0' || (padding[2] ?? padding[0]) !== '0';
    const row = kids(td.parent as Element);
    if (vertical && row.length > 1 && !row.every((cell) => cell === td || styleOf(cell).padding === styleOf(td).padding || !hasText(cell))) say(`vertical padding on a cell that shares its row: ${ownText(td).slice(0, 20)}`);
  }
  // Compact (polish 1): the first line, the name and the role, is its own cell with 1 px of top padding (the name's ascent
  // stays in its cell; L + 1 like every name line), the name span on L - 4 so that the line box stays L.
  if (template === 'compact') {
    const first = kids(kids(outer)[0]!)[0]!;
    const L = want.V * 2;
    const nameSpan = kids(first)[0];
    if (!(first.attribs.style ?? '').startsWith('padding:1px 0 0 0;') || styleOf(first)['line-height'] !== `${L}px` || !nameSpan || styleOf(nameSpan)['line-height'] !== `${L - 4}px` || ownText(first).includes('@')) say('compact\'s first line not in its own padded cell');
  }
  // A disclaimer below a layout of several columns (polish 3): never a row of the layout's own table spanning its
  // columns (a disclaimer wider than the signature widened them: the text moved away from the picture, the divider line
  // away from the name, bar's picture to the right), but a row of a one-column wrapper whose first row holds the layout.
  const layout = layoutTableOf(outer);
  const columns = kids(kids(layout)[0]!).length;
  if (columns > 1 && kids(layout).length !== 1) say('the layout\'s table has a row below its columns');
  if (tds.some((td) => td.attribs.colspan !== undefined && (td.parent as Element).parent === layout)) say('a cell spanning the layout\'s columns');
  const disclaimers = tds.filter(isDisclaimer);
  if (disclaimers.length > 1 || disclaimers.some((td) => (td.parent as Element).parent !== outer || td.attribs.colspan !== undefined)) say('a disclaimer outside its own row of the outer table');
  // The "Made with Link To Card" line (spec-round6.md 2.14): when on, exactly one, the only cell of the outer table's last
  // row (below the disclaimer), in its grey on the cell, the link and its span, linking to the site's address and nothing
  // else (the preview: "#").
  const lines = tds.filter(isMadeWith);
  const outerRows = kids(outer);
  const lastCells = outerRows.length ? kids(outerRows[outerRows.length - 1]!) : [];
  if (lines.length !== (want.line ? 1 : 0)) say(`${lines.length} "Made with" lines`);
  for (const td of lines) {
    if (lastCells.length !== 1 || lastCells[0] !== td || td.attribs.colspan !== undefined) say('a "Made with" line that is not the only cell of the outer table\'s last row');
    const links = elementsOf(td.children).filter((element) => element.name === 'a');
    const href = links[0]?.attribs.href;
    const spans = elementsOf(td.children).filter((element) => element.name === 'span');
    const grey = (element: Element | undefined): boolean => Boolean(element) && styleOf(element!).color === core.MADE_WITH.colour;
    if (links.length !== 1 || (href !== core.MADE_WITH.href && href !== '#') || spans.length !== 1 || ![td, links[0], spans[0]].every(grey) || styleOf(links[0]!)['text-decoration'] !== 'none') say(`a "Made with" line that is not its grey link: ${href}`);
  }
  const below = disclaimers.length + lines.length;
  if (layout !== outer && (outerRows.length !== 1 + 2 * below || below === 0)) say('a wrapper without exactly the layout, then a spacer and the disclaimer or the "Made with" line, each');
  // Divider (polish 2): the name line is L + 1, so the right column's first block, when it holds text lines (the contact
  // block or the links line), has 1 px of top padding on its own cell and every line beside the divider shares its
  // baseline with the left column's; a button, boxes or logos first have none.
  if (template === 'divider') {
    const cells = kids(kids(layout)[0]!);
    const rightTable = kids(cells[cells.length - 1]!).find((element) => element.name === 'table');
    const firstCell = rightTable ? kids(kids(rightTable)[0]!)[0] : undefined;
    if (firstCell) {
      const held = kids(firstCell).find((element) => element.name === 'table');
      const heldCells = held ? kids(kids(held)[0]!) : [];
      const textFirst = held ? heldCells.some((td) => hasText(td) && !isRowCell(td) && !(td.attribs.style ?? '').startsWith('border:1px solid') && td.attribs.bgcolor === undefined) : hasText(firstCell);
      // L1 - L = 1 at every text size (SPACING: nameLine = line + 1, checked in signature-core.test.ts)
      const padding = textFirst ? 'padding:1px 0 0 0;' : 'padding:0;';
      if (!(firstCell.attribs.style ?? '').startsWith(padding)) say(`divider's right column starts without ${padding}`);
    }
  }
  // Text cells (M1, M3, M14) and the marker.
  for (const td of tds) {
    const style = styleOf(td);
    const tables = kids(td).filter((element) => element.name === 'table');
    if (tables.length > 1 || (tables.length === 1 && (hasText(td) || kids(td).length > 1))) say('a cell with two tables, or text and a table');
    if (!hasText(td)) continue;
    const marker = ownText(td) === core.PICTURE_MARKER;
    if (marker) {
      const span = kids(td)[0]!;
      if (styleOf(span)['line-height'] !== '15px' || (td.attribs.style ?? '').includes('mso-line-height-rule') || style['line-height'] !== '1px') say('the marker without its 15 px line in a picture cell');
      continue;
    }
    if (Number.isNaN(px(style['font-size'])) || Number.isNaN(px(style['line-height'])) || style['mso-line-height-rule'] !== 'exactly') say(`a text cell without px sizes and the exact rule: ${ownText(td).slice(0, 20)}`);
    if (elementsOf(td.children).some((element) => element.name === 'img' || element.name === 'table')) say(`a text cell with a picture or a table: ${ownText(td).slice(0, 20)}`);
  }
  // Parity (M8): a picture centred on a text line sits on whole pixels.
  for (const tr of all.filter((element) => element.name === 'tr')) {
    const cells = kids(tr);
    const text = cells.find((td) => hasText(td) && px(styleOf(td)['line-height']) > 1);
    const pictures = cells.flatMap((td) => elementsOf(td.children).filter((element) => element.name === 'img'));
    if (!text || pictures.length === 0 || cells.some(isRowCell)) continue;
    const line = px(styleOf(text)['line-height']);
    for (const img of pictures) {
      const diff = line - Number(img.attribs.height);
      if (diff < 0 || diff % 2 !== 0) say(`line ${line} with a picture of ${img.attribs.height}`);
    }
  }
  // The logo rows (M11 to M13; 1.6).
  const rows = all.filter((element) => element.name === 'tr' && kids(element).some(isRowCell));
  if (want.logos !== rows.length > 0) say(`logo rows: ${rows.length}`);
  const holders = new Set<Element>();
  const counts: number[] = [];
  for (const tr of rows) {
    const cells = kids(tr);
    if (!isRowCell(cells[0]!)) say('a row that does not start with a logo or a word');
    let items = 0;
    cells.forEach((td, k) => {
      const style = styleOf(td);
      if (k % 2 === 1) {
        if (td.attribs.width !== String(want.G) || style.width !== `${want.G}px` || style['min-width'] !== `${want.G}px` || td.attribs.height !== undefined) say(`a gap cell of ${td.attribs.width}, G is ${want.G}`);
        return;
      }
      items += 1;
      if (td.attribs.height !== String(want.E) || style.height !== `${want.E}px`) say(`a row cell of height ${td.attribs.height}, E is ${want.E}`);
      const img = elementsOf(td.children).find((element) => element.name === 'img');
      if (img) {
        if (td.attribs.width !== String(want.E) || img.attribs.width !== String(want.E) || img.attribs.height !== String(want.E)) say(`a logo of ${img.attribs.width} x ${img.attribs.height}, E is ${want.E}`);
      } else if (style['line-height'] !== `${want.E}px` || style['mso-line-height-rule'] !== 'exactly' || td.attribs.width !== undefined) say(`a word cell without line-height ${want.E}px`);
    });
    counts.push(items);
    if (items > core.ICONS_PER_ROW) say(`a row of ${items}`);
    // One left edge: every row's table is the only content of a container cell of the same column.
    const table = tr.parent as Element;
    const hold = table.parent as Element;
    if (hold.name !== 'td' || hold.attribs.style !== 'padding:0;font-size:1px;line-height:1px' || kids(hold).length !== 1) say('a logo row outside its own container cell');
    holders.add(((hold.parent as Element).parent as Element));
  }
  if (holders.size > 1) say('logo rows in more than one column');
  if (counts.length > 0 && (Math.max(...counts) - Math.min(...counts) > 1 || counts.some((n, k) => k > 0 && n > counts[k - 1]!))) say(`rows not balanced: ${counts.join(', ')}`);
  // Spacers (M4; 1.6's gap table).
  /** The cells of the one row of a HOLD's table (a block of the column), or []. */
  const heldCells = (tr: Element | undefined): Element[] => {
    const table = tr ? kids(kids(tr)[0] ?? tr).find((element) => element.name === 'table') : undefined;
    const rows = table ? kids(table) : [];
    return rows.length === 1 ? kids(rows[0]!) : [];
  };
  const logoHold = (tr: Element | undefined): boolean => heldCells(tr).some(isRowCell);
  const boxHold = (tr: Element | undefined): boolean => heldCells(tr).some((td) => (td.attribs.style ?? '').startsWith('border:1px solid'));
  const spacers = all.filter((element) => element.name === 'tr' && kids(element).length === 1 && kids(element)[0]!.attribs.height !== undefined && kids(element)[0]!.attribs.valign === undefined);
  for (const tr of spacers) {
    const td = kids(tr)[0]!;
    const n = Number(td.attribs.height);
    const colspan = td.attribs.colspan ? ` colspan="${td.attribs.colspan}"` : '';
    const markup = `<td${colspan} height="${n}" style="height:${n}px;font-size:1px;line-height:1px">&nbsp;</td>`;
    if (td.children.length !== 1 || textData(td.children[0]!) !== '\u00a0' || !html.includes(markup)) say(`a spacer not written as SPACER: ${n}`);
    const siblings = kids(tr.parent as Element);
    const at = siblings.indexOf(tr);
    const next = siblings[at + 1];
    const previous = siblings[at - 1];
    let expected = want.V;
    if (logoHold(next)) expected = logoHold(previous) ? want.G : Math.max(want.V, want.G);
    else if (boxHold(next) && boxHold(previous)) expected = core.BOX_ROW_GAP;
    else if (next && (tr.parent as Element) === outer && kids(next).length === 1 && styleOf(kids(next)[0]!)['font-size'] === '11px') {
      // The disclaimer, or the "Made with" line when there is no disclaimer, follows the layout (the logos' gap when they
      // end it); the line after the disclaimer is one gap V below it (spec-round6.md 2.14).
      const afterDisclaimer = isMadeWith(kids(next)[0]!) && previous !== undefined && kids(previous).length === 1 && isDisclaimer(kids(previous)[0]!);
      expected = afterDisclaimer ? want.V : want.logos ? Math.max(want.V, want.G) : want.V;
    }
    if (n !== expected) say(`a spacer of ${n}, the gap table says ${expected}`);
    if (!previous) say('a spacer above the first block of a column');
  }
  return out;
}

/**
 * E and G of spec-round4.md 1.6 and spec-round5.md 1.1, worked out here from the generated data, not by the builder: E
 * is the slider's value (no network minimum since round 5), G the largest clear space at E of the row's share and of
 * every network of the set.
 */
function expectedRow(set: string, slider: number, size: string, template: string): Expect {
  const V = ({ small: 16, medium: 18, large: 20 } as Record<string, number>)[size]! / 2;
  const ids = set === 'B' ? SET_B : SET_A;
  const E = slider;
  const glyphs = ids.map((id) => (id === 'linkedin' ? 'li' : id));
  if (set === 'B') glyphs.push('link', 'link');
  const G = Math.max(Math.ceil(E * ICON_DATA.logos.clearRatio), ...glyphs.map((glyph) => Math.ceil(E * GLYPHS[glyph]!.clearRatio)));
  return { E, G, V, logos: template !== 'compact', line: true };
}

/** The sizes of the logo pictures of a signature (the pictures in logo row cells), each once. */
function logoSizes(html: string): number[] {
  const cells = elementsOf(parseDocument(html).children).filter((element) => element.name === 'td' && isRowCell(element));
  const sizes = cells.flatMap((td) => elementsOf(td.children).filter((element) => element.name === 'img').flatMap((img) => [Number(img.attribs.width), Number(img.attribs.height)]));
  return [...new Set(sizes)];
}

describe('signature alignment: the rules of spec-round4.md 5.2 B6 on the markup', () => {
  it('holds on every layout, text size, logo size, link set and mix of the picture, flags and a two-line address', () => {
    let built = 0;
    for (const template of core.TEMPLATES as string[]) {
      for (const size of SIZES) {
        for (const slider of SLIDERS) {
          for (const set of Object.keys(SETS)) {
            for (const [mixName, mix] of Object.entries(MIXES)) {
              const { html } = build({ ...BASE, ...SETS[set], template, size, social_icon_px: String(slider) }, mix);
              const want = expectedRow(set, slider, size, template);
              const where = `${template} ${size} ${slider} ${set} ${mixName}`;
              // E read from the logo pictures: the slider's value, LinkedIn and Instagram included (spec-round5.md 1.1).
              expect(logoSizes(html), where).toEqual(want.logos ? [slider] : []);
              expect(problems(html, want, template), where).toEqual([]);
              // A-stray: the logo_min_* fields change nothing, byte for byte (spec-round5.md 1.2).
              if (set === 'A-stray') expect(html, where).toBe(build({ ...BASE, ...SETS.A, template, size, social_icon_px: String(slider) }, mix).html);
              built += 1;
            }
          }
        }
      }
    }
    expect(built).toBe(5 * 3 * 6 * 3 * 4);
  });

  it('holds with words and boxes for the links, the labels and no marks, the button and the link, and in the preview', () => {
    let built = 0;
    for (const template of core.TEMPLATES as string[]) {
      for (const size of SIZES) {
        for (const socialStyle of ['text', 'boxes']) {
          for (const marks of ['labels', 'none']) {
            for (const cta of ['button', 'link']) {
              const fields = { ...BASE, ...SETS.B, ...SETS.A, template, size, social_style: socialStyle, contact_marks: marks, cta_text: 'Book a call', cta_url: 'example.com/call', cta_style: cta, extra: 'Mon to Fri' };
              const mix = MIXES[built % 2 === 0 ? 'all' : 'none']!;
              const { html, data, options } = build(fields, mix);
              const want = { E: 0, G: 0, V: expectedRow('A', 16, size, template).V, logos: false, line: true };
              const where = `${template} ${size} ${socialStyle} ${marks} ${cta}`;
              expect(problems(html, want, template), where).toEqual([]);
              expect(problems(core.buildPreview(data, options, 'blob:https://x.example/1') as string, want, template), `preview ${where}`).toEqual([]);
              built += 1;
            }
          }
        }
      }
    }
    expect(built).toBe(5 * 3 * 2 * 2 * 2);
  });

  it('the checker finds what it is meant to find', () => {
    // Without the "Made with" line, as round 4 checked it (its own checks are at the end).
    const { html } = build({ ...BASE, ...SETS.A, template: 'side', size: 'medium', social_icon_px: '24', made_with: 'off' }, MIXES.all!);
    const want = { ...expectedRow('A', 24, 'medium', 'side'), line: false };
    expect(want).toEqual({ E: 24, G: 12, V: 9, logos: true, line: false });
    expect(problems(html, want, 'side')).toEqual([]);
    // A gap of the wrong width, a logo of another size, an exact rule above a picture, a text cell without it, a spacer
    // off the scale, a class, an em line height and a lead cell are each found.
    const broken: Array<[string, string, RegExp]> = [
      ['width="12" style="width:12px;min-width:12px', 'width="11" style="width:11px;min-width:11px', /a gap cell of 11/],
      ['/instagram-ff0069-24.png" width="24" height="24"', '/instagram-ff0069-24.png" width="23" height="24"', /a logo of 23 x 24/],
      ['<td style="padding:0;font-size:1px;line-height:1px"><table', '<td style="padding:0;font-size:1px;line-height:18px;mso-line-height-rule:exactly"><table', /ancestor cell of a picture/],
      ['line-height:18px;mso-line-height-rule:exactly;color:#666666"><span style="color:#767676">Sales Manager', 'line-height:18px;color:#666666"><span style="color:#767676">Sales Manager', /a text cell without px sizes/],
      ['<tr><td height="9" style="height:9px;font-size:1px;line-height:1px">', '<tr><td height="8" style="height:8px;font-size:1px;line-height:1px">', /a spacer of 8, the gap table says 9/],
      ['<table role=', '<table class="x" role=', /a class attribute/],
      ['font-size:11px;line-height:15px', 'font-size:11px;line-height:1.4em', /line-height 1\.4em/],
      ['<td width="22" valign="middle" style="width:22px;min-width:22px;', '<td width="22" valign="middle" style="width:22px;', /a cell of width 22 without the same min-width/],
    ];
    for (const [from, to, found] of broken) {
      expect(html.includes(from), from).toBe(true);
      expect(problems(html.replace(from, to), want, 'side').join('\n'), from).toMatch(found);
    }
    // The separator of the text lines (compact) with a no-break space after its bar.
    const compact = build({ ...BASE, ...SETS.A, template: 'compact', size: 'medium', social_icon_px: '24', made_with: 'off' }, MIXES.none!).html;
    const compactWant = { ...expectedRow('A', 24, 'medium', 'compact'), line: false };
    expect(problems(compact, compactWant, 'compact')).toEqual([]);
    expect(compact).toContain('&nbsp;| </span>');
    expect(problems(compact.split('&nbsp;| </span>').join('&nbsp;|&nbsp;</span>'), compactWant, 'compact').join('\n')).toMatch(/no-break space after its bar/);
    expect(problems(compact.replace('padding:1px 0 0 0;', 'padding:0;'), compactWant, 'compact').join('\n')).toMatch(/compact's first line not in its own padded cell/);
    // Divider's right column without its 1 px (polish 2), and a divider whose right column starts with the logos.
    const divider = build({ ...BASE, ...SETS.A, template: 'divider', size: 'medium', social_icon_px: '24', made_with: 'off' }, MIXES.all!).html;
    const dividerWant = { ...expectedRow('A', 24, 'medium', 'divider'), line: false };
    expect(problems(divider, dividerWant, 'divider')).toEqual([]);
    expect(divider).toContain('border-left:2px solid #2563eb;font-size:1px;line-height:1px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td style="padding:1px 0 0 0;font-size:1px;line-height:1px"><table');
    expect(problems(divider.replace('<tr><td style="padding:1px 0 0 0;', '<tr><td style="padding:0;'), dividerWant, 'divider').join('\n')).toMatch(/divider's right column starts without padding:1px 0 0 0;/);
    const logosFirst = build({ name: 'Alex Example', title: 'Sales Manager', ...SETS.A, template: 'divider', size: 'medium', social_style: 'icons', social_icon_px: '24', made_with: 'off' }, MIXES.none!).html;
    expect(logosFirst).not.toContain('padding:1px');
    expect(problems(logosFirst, { ...dividerWant, logos: true }, 'divider')).toEqual([]);
    // The disclaimer as a row of the layout's own table, spanning its columns (rounds 1 to 3, polish 2), is found.
    expect(html.startsWith(`${TABLE_OPEN}<tr><td style="padding:0;font-size:1px;line-height:1px">${TABLE_OPEN}<tr><td valign="top"`)).toBe(true);
    const end = html.lastIndexOf('</table></td></tr><tr><td height="12"');
    const spanning = html.slice(0, end).replace(`${TABLE_OPEN}<tr><td style="padding:0;font-size:1px;line-height:1px">${TABLE_OPEN}`, TABLE_OPEN)
      + html.slice(end + '</table></td></tr>'.length).replace('<tr><td height="12"', '<tr><td colspan="2" height="12"').replace('<tr><td style="padding:0;font-family:Arial', '<tr><td colspan="2" style="padding:0;font-family:Arial');
    expect(spanning.length).toBe(html.length - TABLE_OPEN.length - '<tr><td style="padding:0;font-size:1px;line-height:1px">'.length - '</table></td></tr>'.length + 2 * ' colspan="2"'.length);
    expect(spanning).toMatch(/<tr><td colspan="2" height="12"[^>]*>&nbsp;<\/td><\/tr><tr><td colspan="2" style="padding:0;font-family:Arial[^>]*>This email is confidential\.<\/td><\/tr><\/table>$/);
    expect(problems(spanning, want, 'side').join('\n')).toMatch(/the layout's table has a row below its columns/);
    const padded = html.replace('<td width="22" valign="middle" style="width:22px;min-width:22px;padding:0;', '<td width="22" valign="middle" style="width:22px;min-width:22px;padding:1px 0 0 0;');
    expect(problems(padded, want, 'side').join('\n')).toMatch(/vertical padding on a cell that shares its row/);
    const lead = html.replace(/(<tr>)(<td width="24" height="24" valign="middle")/, '$1<td width="12" style="width:12px;min-width:12px;font-size:1px;line-height:1px">&nbsp;</td>$2');
    expect(lead).not.toBe(html);
    expect(problems(lead, want, 'side').join('\n')).toMatch(/does not start with a logo or a word/);

    // The "Made with Link To Card" line (spec-round6.md 2.14), on by default: the last row, one gap V below the
    // disclaimer, or max(V, G) below the logos without a disclaimer.
    const withLine = build({ ...BASE, ...SETS.A, template: 'side', size: 'medium', social_icon_px: '24' }, MIXES.all!).html;
    const lineWant = { ...want, line: true };
    expect(problems(withLine, lineWant, 'side')).toEqual([]);
    const LINE_ROW = `<tr><td style="padding:0;${'font-family:Arial,Helvetica,sans-serif'};font-size:11px;line-height:15px;mso-line-height-rule:exactly;color:#666666"><a href="https://linktocard.com/" target="_blank" rel="noopener" style="color:#666666;text-decoration:none"><span style="color:#666666;text-decoration:none">Made with Link To Card</span></a></td></tr>`;
    expect(withLine.endsWith(`This email is confidential.</td></tr><tr><td height="9" style="height:9px;font-size:1px;line-height:1px">&nbsp;</td></tr>${LINE_ROW}</table>`)).toBe(true);
    // Unticked, the line and its spacer are all that go.
    expect(withLine.replace(`<tr><td height="9" style="height:9px;font-size:1px;line-height:1px">&nbsp;</td></tr>${LINE_ROW}`, '')).toBe(html);
    const noDisclaimer = build({ ...BASE, ...SETS.A, template: 'side', size: 'medium', social_icon_px: '24', disclaimer: '' }, MIXES.all!).html;
    expect(problems(noDisclaimer, lineWant, 'side')).toEqual([]);
    expect(noDisclaimer.endsWith(`</table></td></tr><tr><td height="12" style="height:12px;font-size:1px;line-height:1px">&nbsp;</td></tr>${LINE_ROW}</table>`)).toBe(true);
    // Each is found: a line expected and missing, a line above the disclaimer, a line in the layout's own table, a blue
    // line, a line with a query string, a spacer off the scale above it.
    expect(problems(html, lineWant, 'side').join('\n')).toMatch(/0 "Made with" lines/);
    expect(problems(withLine, want, 'side').join('\n')).toMatch(/1 "Made with" lines/);
    const lineFirst = withLine.replace(`<tr><td height="12" style="height:12px;font-size:1px;line-height:1px">&nbsp;</td></tr><tr><td style="padding:0;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:15px;mso-line-height-rule:exactly;color:#767676">This email is confidential.</td></tr><tr><td height="9" style="height:9px;font-size:1px;line-height:1px">&nbsp;</td></tr>${LINE_ROW}`,
      `<tr><td height="12" style="height:12px;font-size:1px;line-height:1px">&nbsp;</td></tr>${LINE_ROW}<tr><td height="9" style="height:9px;font-size:1px;line-height:1px">&nbsp;</td></tr><tr><td style="padding:0;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:15px;mso-line-height-rule:exactly;color:#767676">This email is confidential.</td></tr>`);
    expect(lineFirst).not.toBe(withLine);
    expect(problems(lineFirst, lineWant, 'side').join('\n')).toMatch(/a "Made with" line that is not the only cell of the outer table's last row/);
    const inLayout = noDisclaimer.replace(`${TABLE_OPEN}<tr><td style="padding:0;font-size:1px;line-height:1px">${TABLE_OPEN}`, TABLE_OPEN)
      .replace(`</table></td></tr><tr><td height="12" style="height:12px;font-size:1px;line-height:1px">&nbsp;</td></tr>${LINE_ROW}</table>`, `<tr><td colspan="2" height="12" style="height:12px;font-size:1px;line-height:1px">&nbsp;</td></tr>${LINE_ROW.replace('<tr><td style=', '<tr><td colspan="2" style=')}</table>`);
    expect(inLayout).not.toBe(noDisclaimer);
    expect(problems(inLayout, lineWant, 'side').join('\n')).toMatch(/the layout's table has a row below its columns/);
    expect(problems(withLine.replace('style="color:#666666;text-decoration:none"><span style="color:#666666;text-decoration:none">Made with', 'style="text-decoration:none"><span style="color:#666666;text-decoration:none">Made with'), lineWant, 'side').join('\n')).toMatch(/a "Made with" line that is not its grey link/);
    expect(problems(withLine.replace('href="https://linktocard.com/"', 'href="https://linktocard.com/?utm_source=signature"'), lineWant, 'side').join('\n')).toMatch(/a "Made with" line that is not its grey link/);
    expect(problems(withLine.replace(`<tr><td height="9" style="height:9px;font-size:1px;line-height:1px">&nbsp;</td></tr>${LINE_ROW}`, `<tr><td height="12" style="height:12px;font-size:1px;line-height:1px">&nbsp;</td></tr>${LINE_ROW}`), lineWant, 'side').join('\n')).toMatch(/a spacer of 12, the gap table says 9/);
  });
});
