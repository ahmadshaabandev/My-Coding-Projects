/**
 * The glyphs of the email signature tool's pictures (spec-round2.md 1.2 and 1.3): what each one is, where its drawing
 * comes from, at which sizes it exists and in which colours our server may draw it. This file is the single source of
 * that policy: scripts/build-signature-icons.ts rasterises from it, the icon route (src/signature/route.ts) checks every
 * request against it, and the page module site/public/assets/js/signature-icon-data.js is generated from it.
 *
 * A glyph id is part of every URL a sent email points at (/i/s3/{id}-{rrggbb}-{px}.png), so an id, a size or a colour
 * that is allowed today is never taken away or drawn differently under "s3"; a redraw goes to "s4". New glyphs may be
 * added. "s2" replaced "s1" before production (spec-round4.md 1.5): "s1" was only ever served on staging, and its
 * two-tone logos had a pale rim on dark backgrounds. "s3" replaced "s2" before either was served (polish 3): s2 cut the
 * white mark of Facebook and Pinterest one device pixel short of the disc's edge. From now on "s3" never changes.
 *
 * Colours: contact glyphs and our own link icon take any colour. A network's logo is drawn only in its brand colour and
 * in the variants its brand rules allow (Instagram: any solid colour), so our server never hands out a recoloured mark,
 * even for a hand-made URL. The logos are the networks' own marks, unmodified, used only to link to a visitor's own
 * profiles (reports/email-signature-tool/spec-round2.md 6.1; scripts/signature-icons/SOURCES.md).
 *
 * Round 3 (spec-round3.md 1.1 and 1.2): LinkedIn's logo is drawn from LinkedIn's own files (blue, black and white, each
 * its own glyph and its file's only colour) while SIGNATURE.linkedinLogo is true; logos exist at every size of the logo
 * size slider (until round 5 never below their network's minimum).
 *
 * Round 4 (spec-round4.md 1.1 and 1.5): LinkedIn is the [in] square of each file only (glyphs li, liblack, liwhite; the
 * registered-trademark sign is cropped off at the owner's decision), so every glyph is square; logos exist at 16 to 40
 * px only.
 *
 * Round 5 (spec-round5.md 1.1, 1.3): no network has a smallest size any more (owner, 2026-12-17): every logo, LinkedIn's
 * three glyphs and Instagram included, exists at every slider size, 16 to 40 px. The renders that were missing
 * (Instagram 16 to 29, LinkedIn 16 to 20) are new s3 URLs; no existing one changed.
 */
import { SIGNATURE } from '../config';

export const ICON_SET = 's3';
export const FLAG_SET = 'v1';

/**
 * The file name of an icon URL, /i/s3/{glyph}-{rrggbb}-{px}.png: lower case only, six hex digits, a two-digit size.
 * A glyph id may be a single letter ("x", the X logo; spec-round2.md 2.2 writes /i/s1/x-000000-36.png), so the id part
 * is one letter and up to 15 more letters or digits (spec-round2.md 1.1 wrote {1,15}, which would refuse "x").
 */
export const ICON_FILE_PATTERN = /^([a-z][a-z0-9]{0,15})-([0-9a-f]{6})-([0-9]{2})\.png$/;

export type GlyphKind = 'contact' | 'own' | 'social';

export interface SignatureGlyph {
  /** URL id, /^[a-z][a-z0-9]{0,15}$/ (the glyph part of ICON_FILE_PATTERN). */
  id: string;
  /** contact: sizes from SIGNATURE.contactIconPx; own and social: glyphSizes (the logo sizes). */
  kind: GlyphKind;
  /** Any 'rrggbb' may be drawn (ours, and Instagram's "any solid color"). */
  anyColour: boolean;
  /** 'rrggbb' for social glyphs, null for contact and own (their "brand" is the signature's main colour). */
  brand: string | null;
  /** Colours the network's rules allow besides its brand colour. */
  variants: Readonly<{ black?: string; white?: string }>;
  /** Two-tone: a white mark on a coloured disc; the white share of a pixel is plate coverage minus glyph coverage. */
  plate: 'circle' | null;
  /** The network id (its clear space in SIGNATURE); null for contact glyphs and our link icon. */
  network: string | null;
  /** Other glyphs that are this logo in black or white (LinkedIn: one file per colour). */
  versions: Readonly<{ black?: string; white?: string }>;
  /**
   * A raster source (spec-round4.md 1.1): the file's size and sha256; `crop`, the bounding box of its largest connected
   * part (the [in] square; every other part is dropped); `side`, the square canvas that holds it, max(w, h), with the box
   * at its top left. null: an SVG, drawn square.
   */
  art: Readonly<{ width: number; height: number; sha256: string; crop: Readonly<{ x: number; y: number; w: number; h: number }>; side: number }> | null;
  /**
   * What the network's rules say about a tile behind the logo (spec-round3.md 1.3): 'forbidden', 'unknown' (no rule
   * found), or 'allowed' (Instagram: its white glyph on a grey or solid tile, icons.md 2.3; BRA-1). null for contact and own.
   */
  tile: 'forbidden' | 'unknown' | 'allowed' | null;
  source: Readonly<{ set: 'material-symbols' | 'simple-icons' | 'own' | 'linkedin'; file: string; version: string; licence: string }>;
}

const MATERIAL_VERSION = '0.51.0';
const SIMPLE_ICONS_VERSION = '16.41.0';
const LINKEDIN_VERSION = 'LinkedIn brand kit, given by the owner 2026-12-17';
const LINKEDIN_LICENCE =
  "LinkedIn trademark; LinkedIn brand terms accepted by the owner, whose 21 px minimum is not applied since round 5 (owner decision 2026-12-17); not covered by the repository's licence";

function contact(id: string, file: string): SignatureGlyph {
  return {
    id,
    kind: 'contact',
    anyColour: true,
    brand: null,
    variants: Object.freeze({}),
    plate: null,
    network: null,
    versions: Object.freeze({}),
    art: null,
    tile: null,
    source: Object.freeze({ set: 'material-symbols', file: `rounded/${file}.svg`, version: MATERIAL_VERSION, licence: 'Apache-2.0' }),
  };
}

function social(id: string, brand: string, tile: 'forbidden' | 'unknown' | 'allowed', options: { variants?: { black?: string; white?: string }; anyColour?: boolean; plate?: 'circle' } = {}): SignatureGlyph {
  return {
    id,
    kind: 'social',
    anyColour: options.anyColour ?? false,
    brand,
    variants: Object.freeze({ ...options.variants }),
    plate: options.plate ?? null,
    network: id,
    versions: Object.freeze({}),
    art: null,
    tile,
    source: Object.freeze({ set: 'simple-icons', file: `icons/${id}.svg`, version: SIMPLE_ICONS_VERSION, licence: 'CC0-1.0' }),
  };
}

/**
 * One of LinkedIn's own files (spec-round3.md 1.1, spec-round4.md 1.1): its [in] square only, drawn only in the file's
 * single colour, scaled from its pixels; no container (its rules forbid one).
 */
function linkedin(
  id: string,
  file: string,
  brand: string,
  art: { width: number; height: number; sha256: string; crop: { x: number; y: number; w: number; h: number }; side: number },
  versions: { black?: string; white?: string } = {},
): SignatureGlyph {
  return {
    id,
    kind: 'social',
    anyColour: false,
    brand,
    variants: Object.freeze({}),
    plate: null,
    network: 'linkedin',
    versions: Object.freeze({ ...versions }),
    art: Object.freeze({ ...art, crop: Object.freeze({ ...art.crop }) }),
    tile: 'forbidden',
    source: Object.freeze({ set: 'linkedin', file: `linkedin/${file}`, version: LINKEDIN_VERSION, licence: LINKEDIN_LICENCE }),
  };
}

/** The 19 glyphs of spec-round2.md 1.2, in that order, then LinkedIn's three [in] squares of spec-round4.md 1.1. */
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
      // "Website" and "Other" in the logo row: our own drawing (site/tool-icons.ts TOOL_ICONS.link, two links of a chain),
      // since s2 with its viewBox fitted to the chain (1 1 22 22) so that it fills the square like every logo.
      id: 'link',
      kind: 'own',
      anyColour: true,
      brand: null,
      variants: Object.freeze({}),
      plate: null,
      network: null,
      versions: Object.freeze({}),
      art: null,
      tile: null,
      source: Object.freeze({ set: 'own', file: 'own/link.svg', version: 's2', licence: 'ours' }),
    },
    // X: black or white only. Tile: no rule found.
    social('x', '000000', 'unknown', { variants: { white: 'ffffff' } }),
    // Facebook: the blue circle with a white "f"; no recolouring. Tile: official circle only.
    social('facebook', '0866ff', 'forbidden', { plate: 'circle' }),
    // Instagram: "You can change the glyph to any solid color". Tile: allowed in a lineup ("Using a white glyph on a gray
    // background. Using the white glyph with a solid background"); no tile is built (the owner's decision, round 4; the
    // page says that we do not offer one, W-I96).
    social('instagram', 'ff0069', 'allowed', { anyColour: true }),
    // GitHub: black (its near-black) or white. Tile: no rule found.
    social('github', '181717', 'unknown', { variants: { black: '181717', white: 'ffffff' } }),
    // TikTok: colour, black or white; the one-colour mark is black. Tile: no rule found.
    social('tiktok', '000000', 'unknown', { variants: { white: 'ffffff' } }),
    // WhatsApp: "You shouldn't modify any colors in our logos". Tile: no rule found.
    social('whatsapp', '25d366', 'unknown'),
    // Telegram: a white plane on its blue disc; no colour rule found, so brand only. Tile: no rule found.
    social('telegram', '26a5e4', 'unknown', { plate: 'circle' }),
    // Pinterest: a white "P" on its red disc (the current red, not Simple Icons' old bd081c); black when colour is limited.
    // Tile: "Do not outline our logo"; official circle only.
    social('pinterest', 'e60023', 'forbidden', { variants: { black: '000000' }, plate: 'circle' }),
    // Threads: the black logo; no other colour stated. Tile: no rule found.
    social('threads', '000000', 'unknown'),
    // LinkedIn (round 4): the [in] square of LinkedIn's own files, each in its only colour. Blue: the file's #2867b2 (not
    // the #0A66C2 of palette sites). New ids (round 3's linkedin, linkedinblack and linkedinwhite drew the whole files), so
    // no cache holds other artwork under them; they are in every URL and never change.
    linkedin(
      'li',
      'LI-In-Bug.png',
      '2867b2',
      { width: 635, height: 540, sha256: '3c0149f26168b5fe0f43e68664abe40341a6443b3cd435d18a73e12f64f8b600', crop: { x: 0, y: 0, w: 537, h: 536 }, side: 537 },
      { black: 'liblack', white: 'liwhite' },
    ),
    linkedin('liblack', 'InBug-Black.png', '000000', { width: 840, height: 779, sha256: 'b80ab65537aad1b5013da98fe82d1c36c1bb4ca896fe7829a880cc5f307693ca', crop: { x: 0, y: 0, w: 780, h: 779 }, side: 780 }),
    linkedin('liwhite', 'InBug-White.png', 'ffffff', { width: 840, height: 779, sha256: 'ed22a5ab46c171e3449708ff34923de7298da00ac204c7f85444db05bf888791', crop: { x: 0, y: 0, w: 780, h: 779 }, side: 780 }),
  ] satisfies SignatureGlyph[]).map((glyph: SignatureGlyph) => Object.freeze(glyph)),
);

const BY_ID: ReadonlyMap<string, SignatureGlyph> = new Map(SIGNATURE_GLYPHS.map((glyph) => [glyph.id, glyph]));

export function glyphById(id: string): SignatureGlyph | undefined {
  return BY_ID.get(id);
}

const own = <T>(table: Readonly<Record<string, T>>, name: string | null): T | undefined =>
  name !== null && Object.prototype.hasOwnProperty.call(table, name) ? table[name] : undefined;

/** Clear space around the glyph as a share of its height: 0 for contact glyphs, else its network's or the default. */
export function glyphClearRatio(glyph: SignatureGlyph): number {
  if (glyph.kind === 'contact') return 0;
  return own<number>(SIGNATURE.logoNetworkClearRatio, glyph.network) ?? SIGNATURE.logoClearRatio;
}

/** Whether the route serves the glyph: LinkedIn's only while SIGNATURE.linkedinLogo is true. */
export function glyphServed(glyph: SignatureGlyph, switches: Readonly<{ linkedinLogo: boolean }> = { linkedinLogo: SIGNATURE.linkedinLogo }): boolean {
  return glyph.network !== 'linkedin' || switches.linkedinLogo;
}

const SIZES = new Map<string, readonly number[]>();

/**
 * The CSS sizes a glyph is drawn at (its files are 2x, square). Contact glyphs: SIGNATURE.contactIconPx. Logos and our
 * link icon: every whole size from logoMinPx to logoMaxPx (spec-round5.md 1.3; until round 5 from the network's
 * minimum).
 */
export function glyphSizes(glyph: SignatureGlyph): readonly number[] {
  if (glyph.kind === 'contact') return SIGNATURE.contactIconPx;
  const known = SIZES.get(glyph.id);
  if (known) return known;
  const sizes: number[] = [];
  for (let px = SIGNATURE.logoMinPx; px <= SIGNATURE.logoMaxPx; px++) sizes.push(px);
  const frozen = Object.freeze(sizes);
  SIZES.set(glyph.id, frozen);
  return frozen;
}

/** Whether our server may draw the glyph in this colour ('rrggbb', lower case, no '#'): anyColour, its brand, or a variant. */
export function colourAllowed(glyph: SignatureGlyph, hex: string): boolean {
  if (!/^[0-9a-f]{6}$/.test(hex)) return false;
  if (glyph.anyColour) return true;
  return hex === glyph.brand || Object.values(glyph.variants).includes(hex);
}
