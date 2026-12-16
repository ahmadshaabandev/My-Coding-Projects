/**
 * The glyphs of the email signature tool's pictures (spec-round2.md 1.2 and 1.3): what each one is, where its drawing
 * comes from, at which sizes it exists and in which colours our server may draw it. This file is the single source of
 * that policy: scripts/build-signature-icons.ts rasterises from it, the icon route (src/signature/route.ts) checks every
 * request against it, and the page module site/public/assets/js/signature-icon-data.js is generated from it.
 *
 * A glyph id is part of every URL a sent email points at (/i/s1/{id}-{rrggbb}-{px}.png), so an id, a size or a colour
 * that is allowed today is never taken away or drawn differently under "s1"; a redraw goes to "s2". New glyphs may be
 * added.
 *
 * Colours: contact glyphs and our own link icon take any colour. A network's logo is drawn only in its brand colour and
 * in the variants its brand rules allow (Instagram: any solid colour), so our server never hands out a recoloured mark,
 * even for a hand-made URL. The logos are the networks' own marks, unmodified, used only to link to a visitor's own
 * profiles (reports/email-signature-tool/spec-round2.md 6.1; scripts/signature-icons/SOURCES.md).
 */
import { SIGNATURE } from '../config';

export const ICON_SET = 's1';
export const FLAG_SET = 'v1';

/**
 * The file name of an icon URL, /i/s1/{glyph}-{rrggbb}-{px}.png: lower case only, six hex digits, a two-digit size.
 * A glyph id may be a single letter ("x", the X logo; spec-round2.md 2.2 writes /i/s1/x-000000-36.png), so the id part
 * is one letter and up to 15 more letters or digits (spec-round2.md 1.1 wrote {1,15}, which would refuse "x").
 */
export const ICON_FILE_PATTERN = /^([a-z][a-z0-9]{0,15})-([0-9a-f]{6})-([0-9]{2})\.png$/;

export type GlyphKind = 'contact' | 'own' | 'social';

export interface SignatureGlyph {
  /** URL id, /^[a-z][a-z0-9]{0,15}$/ (the glyph part of ICON_FILE_PATTERN). */
  id: string;
  /** contact: sizes from SIGNATURE.contactIconPx; own and social: SIGNATURE.socialIconPx. */
  kind: GlyphKind;
  /** Any 'rrggbb' may be drawn (ours, and Instagram's "any solid color"). */
  anyColour: boolean;
  /** 'rrggbb' for social glyphs, null for contact and own (their "brand" is the signature's main colour). */
  brand: string | null;
  /** Colours the network's rules allow besides its brand colour. */
  variants: Readonly<{ black?: string; white?: string }>;
  /** Two-tone: a white mark on a coloured disc; the white share of a pixel is plate coverage minus glyph coverage. */
  plate: 'circle' | null;
  source: Readonly<{ set: 'material-symbols' | 'simple-icons' | 'own'; file: string; version: string; licence: string }>;
}

const MATERIAL_VERSION = '0.51.0';
const SIMPLE_ICONS_VERSION = '16.41.0';

function contact(id: string, file: string): SignatureGlyph {
  return {
    id,
    kind: 'contact',
    anyColour: true,
    brand: null,
    variants: Object.freeze({}),
    plate: null,
    source: Object.freeze({ set: 'material-symbols', file: `rounded/${file}.svg`, version: MATERIAL_VERSION, licence: 'Apache-2.0' }),
  };
}

function social(id: string, brand: string, options: { variants?: { black?: string; white?: string }; anyColour?: boolean; plate?: 'circle' } = {}): SignatureGlyph {
  return {
    id,
    kind: 'social',
    anyColour: options.anyColour ?? false,
    brand,
    variants: Object.freeze({ ...options.variants }),
    plate: options.plate ?? null,
    source: Object.freeze({ set: 'simple-icons', file: `icons/${id}.svg`, version: SIMPLE_ICONS_VERSION, licence: 'CC0-1.0' }),
  };
}

/** The 19 glyphs of spec-round2.md 1.2, in that order. */
export const SIGNATURE_GLYPHS: readonly SignatureGlyph[] = Object.freeze(
  ([
    contact('office', 'apartment-fill'),
    contact('phone', 'call-fill'),
    // Outlined: the filled mobile reads as a slab at 14 to 18 px.
    contact('mobile', 'mobile'),
    // A neutral speech bubble for the WhatsApp contact line: WhatsApp forbids recolouring its logo.
    contact('chat', 'chat-fill'),
    contact('fax', 'fax-fill'),
    contact('email', 'mail-fill'),
    contact('web', 'language'),
    contact('calendar', 'event-fill'),
    contact('pin', 'location_on-fill'),
    {
      // "Website" and "Other" in the logo row: our own drawing (site/tool-icons.ts TOOL_ICONS.link, two links of a chain).
      id: 'link',
      kind: 'own',
      anyColour: true,
      brand: null,
      variants: Object.freeze({}),
      plate: null,
      source: Object.freeze({ set: 'own', file: 'own/link.svg', version: 's1', licence: 'ours' }),
    },
    // X: black or white only.
    social('x', '000000', { variants: { white: 'ffffff' } }),
    // Facebook: the blue circle with a white "f"; no recolouring.
    social('facebook', '0866ff', { plate: 'circle' }),
    // Instagram: "You can change the glyph to any solid color".
    social('instagram', 'ff0069', { anyColour: true }),
    // GitHub: black (its near-black) or white.
    social('github', '181717', { variants: { black: '181717', white: 'ffffff' } }),
    // TikTok: colour, black or white; the one-colour mark is black.
    social('tiktok', '000000', { variants: { white: 'ffffff' } }),
    // WhatsApp: "You shouldn't modify any colors in our logos".
    social('whatsapp', '25d366'),
    // Telegram: a white plane on its blue disc; no colour rule found, so brand only.
    social('telegram', '26a5e4', { plate: 'circle' }),
    // Pinterest: a white "P" on its red disc (the current red, not Simple Icons' old bd081c); black when colour is limited.
    social('pinterest', 'e60023', { variants: { black: '000000' }, plate: 'circle' }),
    // Threads: the black logo; no other colour stated.
    social('threads', '000000'),
  ] satisfies SignatureGlyph[]).map((glyph: SignatureGlyph) => Object.freeze(glyph)),
);

const BY_ID: ReadonlyMap<string, SignatureGlyph> = new Map(SIGNATURE_GLYPHS.map((glyph) => [glyph.id, glyph]));

export function glyphById(id: string): SignatureGlyph | undefined {
  return BY_ID.get(id);
}

/** The CSS sizes a glyph is drawn at (its files are 2x). */
export function glyphSizes(glyph: SignatureGlyph): readonly number[] {
  return glyph.kind === 'contact' ? SIGNATURE.contactIconPx : SIGNATURE.socialIconPx;
}

/** Whether our server may draw the glyph in this colour ('rrggbb', lower case, no '#'): anyColour, its brand, or a variant. */
export function colourAllowed(glyph: SignatureGlyph, hex: string): boolean {
  if (!/^[0-9a-f]{6}$/.test(hex)) return false;
  if (glyph.anyColour) return true;
  return hex === glyph.brand || Object.values(glyph.variants).includes(hex);
}
