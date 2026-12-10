/**
 * The name block of the game images (src/ai/service.ts createGameImage; AI.blockedNames in src/config.ts): a text that
 * names a game, a brand or a well-known character is refused before anything is held, checked or sent to a model.
 *
 * Matching: case-insensitive, whole words. Both the text and each name are folded the same way (accents removed, so
 * "Pokémon" is "pokemon"; the look-alike digits 0 1 3 4 5 7 and the signs @ $ read as o i e a s t a s, so "R0blox" is
 * "roblox") and cut into words of letters and digits; a name matches where its words stand in the text in a row. So
 * "Spider-Man", "spider man" and "SPIDER MAN" match "Spider-Man", while "Robloxian" or "epic" alone match nothing.
 */
import { AI } from '../config';

const LOOK_ALIKES: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's' };

/** The words of a text, folded for matching. */
export function nameWords(text: string): string[] {
  const folded = text
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[013457@$]/g, (char) => LOOK_ALIKES[char] ?? char);
  return folded.match(/[\p{L}\p{N}]+/gu) ?? [];
}

const BLOCKED = AI.blockedNames.map((name) => ({ name, words: nameWords(name) }));

/** The first blocked name (as AI.blockedNames spells it) that `text` holds, or null. */
export function blockedNameIn(text: string | null | undefined): string | null {
  if (!text) return null;
  const words = nameWords(text);
  for (const { name, words: wanted } of BLOCKED) {
    for (let at = 0; at + wanted.length <= words.length; at++) {
      if (wanted.every((word, index) => words[at + index] === word)) return name;
    }
  }
  return null;
}
