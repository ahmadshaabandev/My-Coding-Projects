/**
 * The image prompt (AI-SPEC.md section 2). It is built from our own words only: the style, motif
 * and layout enums of src/config.ts AI, colour words for at most AI.maxPaletteColours validated
 * #rrggbb colours, and the fixed negative suffix. No title, description, site name, URL or file
 * name is ever part of it: buildPrompt takes no string a visitor typed, and motif "auto" maps
 * words of the title to a motif id by a fixed keyword table (the title itself is not passed on).
 * A game image has its own prompt (AI.gamePrompt, owner's change of 2026-12-10), and the same rule:
 * resolveGameScenes maps words of the title to scene ids of the fixed table AI_GAME_SCENES, and only
 * those ids go on; buildPrompt writes the table's own phrases for them.
 * A Roblox clothing design (AI_CLOTHING, round 2 of 2026-12-10) has its own prompt too (AI.clothingPrompt), by the same
 * rule: resolveClothingTheme maps words of its theme, and two-word phrases of them, to ids of the fixed tables
 * AI_CLOTHING_PATTERNS and AI_CLOTHING_MATERIALS, and only those ids go on.
 * This is the prompt filter: there is no free-text prompt to filter.
 */
import {
  AI,
  AI_CLOTHING,
  AI_CLOTHING_MATERIALS,
  AI_CLOTHING_PATTERNS,
  AI_GAME_SCENES,
  AI_GAME_SIZES,
  AI_LAYOUTS,
  AI_MOTIFS,
  AI_STYLES,
  type AiClothingMaterial,
  type AiClothingMaterialEntry,
  type AiClothingPattern,
  type AiClothingPatternEntry,
  type AiClothingType,
  type AiGameScene,
  type AiGameSize,
  type AiLayout,
  type AiMotif,
  type AiStyle,
} from '../config';
import { ApiError } from '../lib/errors';

/** A cover, a QR background, a game image of one of the AI_GAME_SIZES (icon, thumbnail), or a clothing design (shirt, pants). */
export type PromptKind = 'cover' | 'qr' | AiGameSize | AiClothingType;

/** A cover or a QR background. Each field is an enum value or a validated colour. */
export interface BackgroundPromptSpec {
  kind: 'cover' | 'qr';
  style: AiStyle;
  motif: AiMotif;
  layout: AiLayout;
  /** #rrggbb, lower case, at most AI.maxPaletteColours. */
  palette: readonly string[];
}

/** A game image (AI.gamePrompt): scene ids of AI_GAME_SCENES (never words of the title), a layout, colours, a flag. */
export interface GamePromptSpec {
  kind: AiGameSize;
  /** From resolveGameScenes: at most AI.gamePrompt.maxScenes, none twice; empty for AI.gamePrompt.fallbackScene. */
  scenes: readonly AiGameScene[];
  layout: AiLayout;
  /** #rrggbb, lower case, at most AI.maxPaletteColours. */
  palette: readonly string[];
  /** A game image without a title: the picture fills the whole image (AI.gamePrompt.full). Only whether, never the text. */
  untitled?: boolean;
}

/**
 * A Roblox clothing design (AI.clothingPrompt): pattern ids of AI_CLOTHING_PATTERNS and a material id of
 * AI_CLOTHING_MATERIALS (never words of the theme), and colours. No layout: the print fills the whole picture, which is
 * cut into the template's regions.
 */
export interface ClothingPromptSpec {
  kind: AiClothingType;
  /** From resolveClothingTheme: the fabric the patterns are printed on, or the whole design when there are none. */
  material?: AiClothingMaterial | null;
  /**
   * From resolveClothingTheme: at most AI.clothingPrompt.maxPatterns, none twice; empty for the fallback pattern, or for
   * the material alone.
   */
  patterns: readonly AiClothingPattern[];
  /** #rrggbb, lower case, at most AI.maxPaletteColours. */
  palette: readonly string[];
}

/** Everything that decides a prompt. */
export type PromptSpec = BackgroundPromptSpec | GamePromptSpec | ClothingPromptSpec;

export function isGameSpec(spec: PromptSpec): spec is GamePromptSpec {
  return Object.hasOwn(AI_GAME_SIZES, spec.kind);
}

export function isClothingSpec(spec: PromptSpec): spec is ClothingPromptSpec {
  return Object.hasOwn(AI_CLOTHING.types, spec.kind);
}

/** The composition words of a cover or QR prompt (AI.layouts, AI.qrLayout). */
function compositionOf(spec: BackgroundPromptSpec): string {
  return spec.kind === 'qr' ? AI.qrLayout : AI.layouts[spec.layout];
}

/** The composition words of a game prompt (AI.gamePrompt): the whole frame without a title, else the size's layout. */
function gameCompositionOf(spec: GamePromptSpec): string {
  if (spec.untitled) return AI.gamePrompt.full;
  return AI.gamePrompt[spec.kind][spec.layout];
}

const HEX = /^#[0-9a-f]{6}$/;

function invalid(message: string, field: string): ApiError {
  return new ApiError('invalid_request', message, { details: { field } });
}

export function parseStyle(value: unknown, field = 'style'): AiStyle {
  if (typeof value === 'string' && (AI_STYLES as readonly string[]).includes(value)) return value as AiStyle;
  throw invalid(`"${field}" must be one of ${AI_STYLES.join(', ')}.`, field);
}

/** A motif id, or "auto" (resolved from the title by resolveMotif). Undefined means "auto". */
export function parseMotif(value: unknown, field = 'motif'): AiMotif | 'auto' {
  if (value === undefined || value === 'auto') return 'auto';
  if (typeof value === 'string' && (AI_MOTIFS as readonly string[]).includes(value)) return value as AiMotif;
  throw invalid(`"${field}" must be "auto" or one of ${AI_MOTIFS.join(', ')}.`, field);
}

export function parseLayout(value: unknown, field = 'layout'): AiLayout {
  if (value === undefined) return 'left';
  if (typeof value === 'string' && (AI_LAYOUTS as readonly string[]).includes(value)) return value as AiLayout;
  throw invalid(`"${field}" must be one of ${AI_LAYOUTS.join(', ')}.`, field);
}

/** Up to AI.maxPaletteColours colours, each exactly #rrggbb (any case; returned lower case). */
export function parsePalette(value: unknown, field = 'palette'): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > AI.maxPaletteColours) {
    throw invalid(`"${field}" must be a list of at most ${AI.maxPaletteColours} colours like "#1d4ed8".`, field);
  }
  return value.map((colour, index) => {
    if (typeof colour !== 'string' || !HEX.test(colour.toLowerCase())) {
      throw invalid(`"${field}[${index}]" must be a colour written as # and six hexadecimal digits, like "#1d4ed8".`, field);
    }
    return colour.toLowerCase();
  });
}

/** Lower-case words of a text (letters and digits of any script). */
function words(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

/**
 * motif "auto": the first motif of AI.motifKeywords (in its order) with a word of the title that
 * starts with one of its stems; a stem of three letters or fewer must be the whole word. Returns
 * only a motif id, never text of the title.
 */
export function resolveMotif(motif: AiMotif | 'auto', title: string): AiMotif {
  if (motif !== 'auto') return motif;
  const found = words(title);
  for (const [id, stems] of Object.entries(AI.motifKeywords) as [AiMotif, readonly string[]][]) {
    if (stems.some((stem) => found.some((word) => (stem.length <= 3 ? word === stem : word.startsWith(stem))))) return id;
  }
  return AI.defaultMotif;
}

/** A word of a game title with its accents taken off ("Café" is "cafe"). */
function folded(word: string): string {
  return word.normalize('NFD').replace(/\p{M}/gu, '');
}

/** A stem of AI_GAME_SCENES matches a word: three letters or fewer must be the whole word, a longer stem starts it. */
function stemMatches(stem: string, word: string): boolean {
  return stem.length <= 3 ? word === stem : word.startsWith(stem);
}

/**
 * The ids of a fixed table of stems that the words of a text name: for each word, in order, the id with the longest stem
 * that matches it (the first such id of the table on a tie), each id once, at most `max`. A word that matches no stem is
 * ignored. Returns only ids, never text of the text; no text gives none.
 */
function resolveStems<Id extends string>(text: string | null, table: Readonly<Record<Id, { stems: readonly string[] }>>, max: number): Id[] {
  const found: Id[] = [];
  for (const word of words(text ?? '').map(folded)) {
    let best: { id: Id; length: number } | null = null;
    for (const [id, { stems }] of Object.entries(table) as [Id, { stems: readonly string[] }][]) {
      for (const stem of stems) {
        if (stemMatches(stem, word) && (!best || stem.length > best.length)) best = { id, length: stem.length };
      }
    }
    if (best && !found.includes(best.id)) found.push(best.id);
    if (found.length === max) break;
  }
  return found;
}

/**
 * The scenes of a game title (AI_GAME_SCENES): for each word of the title, in order, the scene with the longest stem
 * that matches it (the first such scene of the table on a tie), each scene once, at most AI.gamePrompt.maxScenes. A word
 * that matches no stem is ignored. Returns only scene ids, never text of the title; no title gives none.
 */
export function resolveGameScenes(title: string | null): AiGameScene[] {
  return resolveStems<AiGameScene>(title, AI_GAME_SCENES, AI.gamePrompt.maxScenes);
}

/** What a clothing design's theme names: at most one material and AI.clothingPrompt.maxPatterns patterns, as ids. */
export interface ClothingTheme {
  material: AiClothingMaterial | null;
  patterns: AiClothingPattern[];
}

type ClothingHit = { material: AiClothingMaterial } | { pattern: AiClothingPattern };

const CLOTHING_ENTRIES: readonly (readonly [ClothingHit, AiClothingPatternEntry | AiClothingMaterialEntry])[] = [
  ...(Object.entries(AI_CLOTHING_MATERIALS) as [AiClothingMaterial, AiClothingMaterialEntry][]).map(([id, entry]) => [{ material: id }, entry] as const),
  ...(Object.entries(AI_CLOTHING_PATTERNS) as [AiClothingPattern, AiClothingPatternEntry][]).map(([id, entry]) => [{ pattern: id }, entry] as const),
];

/** The entry whose phrase is these two words in a row, each matched as a stem (the first such entry of the tables). */
function phraseAt(first: string, second: string | undefined): ClothingHit | null {
  if (second === undefined) return null;
  for (const [hit, entry] of CLOTHING_ENTRIES) {
    for (const phrase of 'phrases' in entry ? (entry.phrases ?? []) : []) {
      const [a, b] = phrase.split(' ') as [string, string];
      if (stemMatches(a, first) && stemMatches(b, second)) return hit;
    }
  }
  return null;
}

/** The entry with the longest stem that matches the word (the first such entry of the tables on a tie). */
function stemAt(word: string): ClothingHit | null {
  let best: { hit: ClothingHit; length: number } | null = null;
  for (const [hit, entry] of CLOTHING_ENTRIES) {
    for (const stem of entry.stems) if (stemMatches(stem, word) && (!best || stem.length > best.length)) best = { hit, length: stem.length };
  }
  return best?.hit ?? null;
}

/**
 * What a clothing design's theme names (the owner's rule of 2026-12-10: "theme words must show in the pattern ("denim" =
 * denim texture)"): word by word, in the theme's order, the entry of AI_CLOTHING_PATTERNS or AI_CLOTHING_MATERIALS whose
 * phrase is this word and the next one ("urban camo"), else the one with the longest stem that matches the word (the
 * rule of resolveGameScenes). The first material is the fabric; patterns are kept once each, at most
 * AI.clothingPrompt.maxPatterns, so a material never takes a pattern's place. A word that matches nothing is ignored.
 * Returns only ids, never text of the theme; no theme gives none.
 */
export function resolveClothingTheme(theme: string | null): ClothingTheme {
  const found = words(theme ?? '').map(folded);
  const result: ClothingTheme = { material: null, patterns: [] };
  for (let at = 0; at < found.length; ) {
    const phrase = phraseAt(found[at]!, found[at + 1]);
    const hit = phrase ?? stemAt(found[at]!);
    at += phrase ? 2 : 1;
    if (!hit) continue;
    if ('material' in hit) {
      if (result.material === null) result.material = hit.material;
    } else if (!result.patterns.includes(hit.pattern) && result.patterns.length < AI.clothingPrompt.maxPatterns) {
      result.patterns.push(hit.pattern);
    }
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* Colour words                                                        */
/* ------------------------------------------------------------------ */

function rgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255) as [number, number, number];
}

const HUES: readonly [number, string][] = [
  [15, 'red'],
  [40, 'orange'],
  [65, 'yellow'],
  [80, 'lime'],
  [160, 'green'],
  [190, 'teal'],
  [250, 'blue'],
  [290, 'purple'],
  [330, 'pink'],
  [360, 'red'],
];

/** A plain colour name for a #rrggbb value: "dark blue", "light orange", "grey", ... */
export function colourName(hex: string): string {
  const [r, g, b] = rgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  const delta = max - min;
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1));
  const shade = lightness < 0.3 ? 'dark ' : lightness > 0.75 ? 'light ' : '';
  if (saturation < 0.15 || delta < 0.06) {
    if (lightness < 0.12) return 'black';
    if (lightness > 0.94) return 'white';
    return `${shade}grey`;
  }
  let hue: number;
  if (max === r) hue = 60 * (((g - b) / delta) % 6);
  else if (max === g) hue = 60 * ((b - r) / delta + 2);
  else hue = 60 * ((r - g) / delta + 4);
  if (hue < 0) hue += 360;
  const name = HUES.find(([limit]) => hue < limit)?.[1] ?? 'red';
  return `${shade}${name}`;
}

function paletteWords(palette: readonly string[]): string {
  if (palette.length === 0) return 'a harmonious, calm colour palette';
  return `a colour palette of ${palette.map((hex) => `${colourName(hex)} (${hex})`).join(', ')}`;
}

/** A game prompt's colours: AI.gamePrompt.colours, led by the palette's colour words when there is one. */
function gameColourWords(palette: readonly string[]): string {
  if (palette.length === 0) return AI.gamePrompt.colours;
  return `${AI.gamePrompt.colours}, mainly ${palette.map((hex) => `${colourName(hex)} (${hex})`).join(', ')}`;
}

function assertPalette(spec: PromptSpec): void {
  if (spec.palette.length > AI.maxPaletteColours || !spec.palette.every((hex) => HEX.test(hex))) throw new Error('invalid palette');
}

function assertLayoutAndPalette(spec: BackgroundPromptSpec | GamePromptSpec): void {
  if (!(AI_LAYOUTS as readonly string[]).includes(spec.layout)) throw new Error(`unknown layout ${spec.layout}`);
  assertPalette(spec);
}

/**
 * A clothing prompt's colours: AI.clothingPrompt.colours, led by the palette's colour words when there is one. Without a
 * palette, the entries' own colours where they have them: the patterns' (when every one has its own; else
 * AI.clothingPrompt.colours), and the material's.
 */
function clothingColourWords(palette: readonly string[], prints: readonly AiClothingPatternEntry[], material: AiClothingMaterialEntry | null): string {
  if (palette.length > 0) return `${AI.clothingPrompt.colours}, mainly ${palette.map((hex) => `${colourName(hex)} (${hex})`).join(', ')}`;
  const own = prints.length > 0 && prints.every((entry) => entry.colours !== undefined) ? prints.map((entry) => entry.colours).join(' and ') : null;
  if (!material) return own ? `${own}, with strong contrast` : AI.clothingPrompt.colours;
  if (prints.length === 0) return material.colours ?? AI.clothingPrompt.colours;
  const forPrint = `${own ?? AI.clothingPrompt.colours} for the print`;
  return material.colours ? `${forPrint} and ${material.colours} for the fabric` : forPrint;
}

/** A clothing prompt's first sentence: the patterns (or the fallback), printed on the material if any, or the material alone. */
function clothingSubject(prints: readonly AiClothingPatternEntry[], material: AiClothingMaterialEntry | null): string {
  const patterns = prints.map((entry) => entry.pattern).join('; ');
  if (!material) return `Seamless all-over fabric print: ${prints.length === 0 ? AI.clothingPrompt.fallbackPattern : patterns}.`;
  if (prints.length === 0) return `Seamless all-over fabric: ${material.material}.`;
  return `Seamless all-over fabric print: ${patterns}, printed on ${material.material}. ${AI.clothingPrompt.textureShows}`;
}

/**
 * The prompt of a clothing design (AI.clothingPrompt): the table phrases of its pattern ids (or the fallback pattern),
 * printed on its material's phrase if it has one (or that material alone), the textile style, colours, the even,
 * edge-to-edge composition and the negative suffix. No word of a theme can reach it: it takes ids only, and refuses any
 * id that is not one of AI_CLOTHING_PATTERNS or AI_CLOTHING_MATERIALS.
 */
function buildClothingPrompt(spec: ClothingPromptSpec): string {
  assertPalette(spec);
  if (spec.patterns.length > AI.clothingPrompt.maxPatterns || new Set(spec.patterns).size !== spec.patterns.length) throw new Error('invalid patterns');
  if (!spec.patterns.every((id) => Object.hasOwn(AI_CLOTHING_PATTERNS, id))) throw new Error('unknown pattern');
  const materialId = spec.material ?? null;
  if (materialId !== null && !Object.hasOwn(AI_CLOTHING_MATERIALS, materialId)) throw new Error('unknown material');
  const prints: AiClothingPatternEntry[] = spec.patterns.map((id) => AI_CLOTHING_PATTERNS[id]);
  const material: AiClothingMaterialEntry | null = materialId === null ? null : AI_CLOTHING_MATERIALS[materialId];
  return [
    clothingSubject(prints, material),
    `Style: ${material ? AI.clothingPrompt.materialStyle : AI.clothingPrompt.style}.`,
    `Colours: ${clothingColourWords(spec.palette, prints, material)}.`,
    `Composition: ${material && prints.length === 0 ? AI.clothingPrompt.materialComposition : AI.clothingPrompt.composition}.`,
    AI.clothingPrompt.original,
    AI.negativeSuffix,
  ].join(' ');
}

/**
 * The prompt of a game image (AI.gamePrompt): the table phrases of its scene ids (or the fallback scene), the game style,
 * the lighting rule, vivid colours, the composition and the negative suffix. No word of a title can reach it: it takes
 * scene ids only, and refuses any id that is not one of AI_GAME_SCENES.
 */
function buildGamePrompt(spec: GamePromptSpec): string {
  assertLayoutAndPalette(spec);
  if (spec.scenes.length > AI.gamePrompt.maxScenes || new Set(spec.scenes).size !== spec.scenes.length) throw new Error('invalid scenes');
  if (!spec.scenes.every((id) => Object.hasOwn(AI_GAME_SCENES, id))) throw new Error('unknown scene');
  const scenes = spec.scenes.length === 0 ? [AI.gamePrompt.fallbackScene] : spec.scenes.map((id) => AI_GAME_SCENES[id].scene);
  return [
    `Video game scene: ${scenes.join('; ')}.`,
    `Style: ${AI.gamePrompt.style}.`,
    `Lighting: ${AI.gamePrompt.lighting}.`,
    `Colours: ${gameColourWords(spec.palette)}.`,
    `Composition: ${gameCompositionOf(spec)}.`,
    AI.gamePrompt.original,
    AI.negativeSuffix,
  ].join(' ');
}

/**
 * The prompt for one background or game image. Every word comes from AI (src/config.ts) or from colourName of a
 * validated colour; tests/ai-prompt.test.ts proves that no field of a request can reach it.
 */
export function buildPrompt(spec: PromptSpec): string {
  if (isGameSpec(spec)) return buildGamePrompt(spec);
  if (isClothingSpec(spec)) return buildClothingPrompt(spec);
  if (spec.kind !== 'cover' && spec.kind !== 'qr') throw new Error(`unknown kind ${String((spec as { kind: unknown }).kind)}`);
  if (!(AI_STYLES as readonly string[]).includes(spec.style)) throw new Error(`unknown style ${spec.style}`);
  if (!(AI_MOTIFS as readonly string[]).includes(spec.motif)) throw new Error(`unknown motif ${spec.motif}`);
  assertLayoutAndPalette(spec);
  const composition = compositionOf(spec);
  return [
    `Background illustration of ${AI.motifs[spec.motif]}.`,
    `Style: ${AI.styles[spec.style]}.`,
    `Colours: ${paletteWords(spec.palette)}.`,
    `Composition: ${composition}.`,
    AI.negativeSuffix,
  ].join(' ');
}
