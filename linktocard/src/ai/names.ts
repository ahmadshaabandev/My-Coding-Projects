/**
 * The name block of the game images (src/ai/service.ts createGameImage; AI.blockedNames in src/config.ts): a text that
 * names a game, a brand or a well-known character is refused before anything is held, checked or sent to a model.
 *
 * Matching: case-insensitive, whole words. Both the text and each name are folded the same way (accents removed, so
 * "Pokémon" is "pokemon"; the look-alike digits 0 1 3 4 5 7 and the signs @ $ read as o i e a s t a s, so "R0blox" is
 * "roblox") and cut into words of letters and digits; a name matches where its words stand in the text in a row. So
 * "Spider-Man", "spider man" and "SPIDER MAN" match "Spider-Man", while "Robloxian" or "epic" alone match nothing.
 *
 * Characters drawn as nothing (format and default-ignorable code points: zero-width spaces and joiners, the soft
 * hyphen, word joiners, bidi controls, variation selectors) are in the text the renderer draws (src/ai/service.ts
 * normalise keeps them), so "Rob<U+200B>lox" shows as "Roblox". The text is therefore read twice, once with them left
 * out (one word, "roblox") and once with them as a word break ("Mickey<U+200B>Mouse" is "mickey mouse"), and a "1" is
 * read once as i and once as l ("Rob1ox", "Marve1"): a name found in any of these readings is refused.
 */
import { AI } from '../config';

const LOOK_ALIKES: Record<string, string> = { '0': 'o', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's' };
/** Characters drawn as nothing: format (Cf) and default-ignorable code points. */
const INVISIBLE = /[\p{Cf}\p{Default_Ignorable_Code_Point}]+/gu;

/** One reading of a text: its invisible characters left out (`join`) or read as a word break, and what a "1" reads as. */
interface Reading {
  join: boolean;
  one: 'i' | 'l';
}
const READINGS: readonly Reading[] = [
  { join: true, one: 'i' },
  { join: false, one: 'i' },
  { join: true, one: 'l' },
  { join: false, one: 'l' },
];

/** The words of a text, folded for matching (by default its invisible characters left out and "1" read as i). */
export function nameWords(text: string, { join, one }: Reading = READINGS[0]!): string[] {
  const folded = text
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(INVISIBLE, join ? '' : ' ')
    .toLowerCase()
    .replace(/[013457@$]/g, (char) => (char === '1' ? one : (LOOK_ALIKES[char] ?? char)));
  return folded.match(/[\p{L}\p{N}]+/gu) ?? [];
}

const BLOCKED = AI.blockedNames.map((name) => ({ name, words: nameWords(name) }));

/** The first blocked name (as AI.blockedNames spells it) that `text` holds, or null. */
export function blockedNameIn(text: string | null | undefined): string | null {
  if (!text) return null;
  const readings = READINGS.map((reading) => nameWords(text, reading));
  for (const { name, words: wanted } of BLOCKED) {
    for (const words of readings) {
      for (let at = 0; at + wanted.length <= words.length; at++) {
        if (wanted.every((word, index) => words[at + index] === word)) return name;
      }
    }
  }
  return null;
}
