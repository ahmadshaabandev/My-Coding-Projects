// The email signature tool's sentences with a count (round 2, owner item 4; reports/email-signature-tool/spec-round2.md
// 1.11): signature-messages.js chooses the form of every count from the number, through one helper, so no sentence
// reads "1 links" or "1 pictures are". These tests drive the helpers with 0, 1 and 2 (and a few more numbers) on every
// count word and every sentence that has a singular form; tests/node/signature-page.test.ts checks that the page uses
// them where it prints a count.
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const JS = fileURLToPath(new URL('../../site/public/assets/js', import.meta.url));

interface Messages {
  MESSAGES: Record<string, string>;
  CODE_IDS: Record<string, Record<string, string>>;
  message(id: string, values?: Record<string, unknown>): string;
  pluralForm(n: number): string;
  counted(n: number, oneId: string, otherId: string, values?: Record<string, unknown>): string;
  bytesPart(bytes: number): string;
}
let m: Messages;
beforeAll(async () => {
  m = (await import(pathToFileURL(join(JS, 'signature-messages.js')).href)) as Messages;
});

/** The count words: the id of the form for 1, the id of the form for any other number, and the word in each. */
const FRAGMENTS: Array<[string, string, string, string]> = [
  ['W-N1', 'W-N2', 'character', 'characters'],
  ['W-N3', 'W-N4', 'link', 'links'],
  ['W-N5', 'W-N6', 'email a day', 'emails a day'],
  ['W-N7', 'W-N8', 'day', 'days'],
  ['W-N9', 'W-N10', 'style rule', 'style rules'],
  ['W-N11', 'W-N12', 'pixel', 'pixels'],
  ['W-N13', 'W-N14', 'part', 'parts'],
  ['W-N15', 'W-N16', 'picture', 'pictures'],
];

describe('pluralForm and counted', () => {
  it('pluralForm is "one" for 1 only', () => {
    expect([0, 1, 2, 3, 11, 21, 101, 1.5, -1].map((n) => m.pluralForm(n))).toEqual(['other', 'one', 'other', 'other', 'other', 'other', 'other', 'other', 'one']);
    expect(m.pluralForm(Number.NaN)).toBe('other');
  });

  it.each(FRAGMENTS)('%s / %s: 0, 1, 2 and 1,234 take the right word', (one, other, singular, plural) => {
    expect(m.counted(0, one, other)).toBe(`0 ${plural}`);
    expect(m.counted(1, one, other)).toBe(`1 ${singular}`);
    expect(m.counted(2, one, other)).toBe(`2 ${plural}`);
    expect(m.counted(1234, one, other)).toBe(`1,234 ${plural}`);
  });

  it('every sentence with a singular form: the singular for 1, the plural for 0 and 2, and the verb agrees', () => {
    const pairs: Array<[string, string, RegExp, RegExp]> = [
      ['W-M16s', 'W-M16', /^1 picture is not measured, because this page does not have its file\. The figures above leave it out\.$/, /^2 pictures are not measured, because this page does not have their files\./],
      ['W-S38s', 'W-S38', /^A picture had 1 clickable area\. It was removed, so that link is gone\.$/, /^A picture had 2 clickable areas\. They were removed, so those links are gone\.$/],
      ['W-L4s', 'W-L4', /^1 picture is stored in the code\..* its text counts/, /^2 pictures are stored in the code\..* their text counts/],
      ['W-L5s', 'W-L5', /^1 picture had an address .* and was taken out\.$/, /^2 pictures had an address .* and were taken out\.$/],
      ['W-L5c', 'W-L5b', /^1 picture uses an address .* may not show it\./, /^2 pictures use an address .* may not show them\./],
      ['W-L6s', 'W-L6', /^1 picture is an SVG, WebP, AVIF, HEIC, TIFF or ICO file\./, /^2 pictures are SVG, WebP, AVIF, HEIC, TIFF or ICO files\./],
      ['W-L7s', 'W-L7', /^1 style writes a colour/, /^2 styles write a colour/],
      ['W-L10s', 'W-L10', /^1 part gets its look only/, /^2 parts get their look only/],
      ['W-L11s', 'W-L11', /^1 picture has no fixed width and height\. .* show it at the wrong size\.$/, /^2 pictures have no fixed width and height\. .* show them at the wrong size\.$/],
      ['W-L13s', 'W-L13', /^1 picture has no text for when it does not show\.$/, /^2 pictures have no text for when they do not show\.$/],
      ['W-L16s', 'W-L16', /^1 picture holds more than twice the pixels it is shown at, or fewer than it is shown at\.$/, /^2 pictures hold more than twice the pixels they are shown at/],
      ['W-L17s', 'W-L17', /^1 picture is heavier than our size guide\.$/, /^2 pictures are heavier than our size guide\.$/],
      ['W-L18s', 'W-L18', /^1 style uses a layout method that/, /^2 styles use layout methods that/],
      ['W-L36s', 'W-L36', /^1 picture is animated\./, /^2 pictures are animated\./],
      ['W-LT1s', 'W-LT1', /^1 tracking picture was found \(from example\.com\)\..* leaves it in\.$/, /^2 tracking pictures were found \(from example\.com\)\..* leaves them in\.$/],
    ];
    for (const [one, other, singular, plural] of pairs) {
      expect(m.counted(1, one, other, { hosts: 'example.com' }), one).toMatch(singular);
      expect(m.counted(2, one, other, { hosts: 'example.com' }), other).toMatch(plural);
      expect(m.counted(0, one, other, { hosts: 'example.com' }), other).toMatch(new RegExp(plural.source.replace('2', '0')));
    }
  });

  it('the icon rows of the meter and of SHRINK (W-I20, W-I53) take the singular for 1 picture (PAG-6)', () => {
    const pictures = (n: number): string => m.counted(n, 'W-N15', 'W-N16');
    const at = (n: number, one: string, other: string): string => m.counted(n, one, other, { pictures: pictures(n), bytes: '308 bytes', host: 'linktocard.com' });
    expect(at(1, 'W-I20s', 'W-I20')).toBe("1 picture from our server, 308 bytes. Measured: this is the file's exact size. Each different picture is counted once.");
    for (const n of [0, 2]) expect(at(n, 'W-I20s', 'W-I20')).toMatch(new RegExp(`^${n} pictures from our server, 308 bytes together\\. Measured: these are the files' exact sizes\\.`));
    expect(at(1, 'W-I53s', 'W-I53')).toMatch(/^1 picture from Link To Card's server \(linktocard\.com\): 308 bytes\. .*If your mail app keeps the link, it is not inside your emails\.$/);
    for (const n of [0, 2]) expect(at(n, 'W-I53s', 'W-I53')).toMatch(new RegExp(`^${n} pictures from Link To Card's server \\(linktocard\\.com\\): 308 bytes together\\. .*they are not inside your emails\\.$`));
  });

  it('round 4: W-I81, W-I81s, W-I85 and W-I85s are their wording.md drafts ("Round 4"); one network takes the singular (spec-round4.md 1.2)', () => {
    // Copied verbatim from reports/email-signature-tool/wording.md, "Round 4".
    const ROUND4: Record<string, string> = {
      'W-I81': 'At this size, {names} would be smaller than the smallest sizes we use for them, which are based on their brand rules. Choose below how to show each one.',
      'W-I81s': 'At this size, {names} would be smaller than the smallest size we use for it, which is based on its brand rules. Choose below how to show it.',
      'W-I85': 'So that every logo stays the same size, all logos are shown at {px} instead of {slider}. To keep {slider}, show these as words below: {names}.',
      'W-I85s': 'So that every logo stays the same size, all logos are shown at {px} instead of {slider}. To keep {slider}, show {names} as a word below.',
    };
    for (const [id, draft] of Object.entries(ROUND4)) expect(m.MESSAGES[id], id).toBe(draft);
    const px = (n: number): string => m.counted(n, 'W-N11', 'W-N12');
    const raise = (names: string[]): string => m.counted(names.length, 'W-I85s', 'W-I85', { px: px(30), slider: px(16), names: names.join(', ') });
    expect(raise(['Instagram'])).toBe('So that every logo stays the same size, all logos are shown at 30 pixels instead of 16 pixels. To keep 16 pixels, show Instagram as a word below.');
    expect(raise(['LinkedIn', 'Instagram'])).toBe('So that every logo stays the same size, all logos are shown at 30 pixels instead of 16 pixels. To keep 16 pixels, show these as words below: LinkedIn, Instagram.');
    expect(m.counted(1, 'W-I81s', 'W-I81', { names: 'Instagram (at least 30 pixels)' })).toBe('At this size, Instagram (at least 30 pixels) would be smaller than the smallest size we use for it, which is based on its brand rules. Choose below how to show it.');
  });

  it('CODE_IDS.ruleOne gives every counting finding its singular sentence, and each is in MESSAGES', () => {
    const { rule, ruleOne } = m.CODE_IDS as { rule: Record<string, string>; ruleOne: Record<string, string> };
    for (const [key, id] of Object.entries(ruleOne)) {
      expect(rule[key], key).toBeDefined();
      expect(m.MESSAGES[id], id).toBeDefined();
      expect(m.MESSAGES[rule[key]!]).toMatch(/^\{n\} /);
      expect(m.MESSAGES[id]).toMatch(/^\{n\} /);
    }
    // Every finding sentence that starts with a count has a singular form; the rest count characters or list names.
    for (const [key, id] of Object.entries(rule)) if (/\{n\}/.test(m.MESSAGES[id]!)) expect(ruleOne[key], key).toBeDefined();
    expect(Object.keys(rule).filter((key) => !ruleOne[key]).sort()).toEqual(['L29', 'L30', 'L32', 'L9']);
  });

  it('no sentence writes a count word itself: "{n} characters", "{chars} characters", "{n} links" and the like are gone', () => {
    // A sentence that has a singular form of its own may write its count word (counted() picks the form). W-M15 is left
    // as it is: it counts the HTML of a signature with the whole picture stored in its code, which is never 1 character
    // (spec-round2.md 1.11, "left as they are").
    const { rule, ruleOne } = m.CODE_IDS as { rule: Record<string, string>; ruleOne: Record<string, string> };
    const paired = new Set(['W-M16', 'W-M16s', 'W-S38', 'W-S38s', 'W-M15']);
    for (const [key, id] of Object.entries(ruleOne)) paired.add(id).add(rule[key]!);
    for (const [id, text] of Object.entries(m.MESSAGES)) {
      if (/^W-N\d+$/.test(id) || paired.has(id)) continue;
      expect(text, id).not.toMatch(/\{(?:n|chars|saved|px|d)\} (?:characters?|links?|pixels?|parts?|style rules?|emails?|days?)\b/);
    }
  });
});

describe('bytesPart: "{bytes} of this file is" or "are" (W-N17, W-N18)', () => {
  it.each([
    [0, '0 bytes of this file are'],
    [1, '1 byte of this file is'],
    [2, '2 bytes of this file are'],
    [395, '395 bytes of this file are'],
    [1023, '1,023 bytes of this file are'],
    [1024, '1.0 KB of this file is'],
    [1229, '1.2 KB of this file is'],
    [41_000, '40.0 KB of this file is'],
    [3 * 1024 * 1024, '3.0 MB of this file is'],
  ])('%i bytes: "%s"', (bytes, text) => {
    expect(m.bytesPart(bytes)).toBe(text);
  });

  it('fills W-S62b as one sentence', () => {
    expect(m.message('W-S62b', { after: '2.0 KB', hidden: m.bytesPart(395) })).toContain('We give no before figure. 395 bytes of this file are hidden data from Word or Outlook, and');
    expect(m.message('W-S62b', { after: '2.0 KB', hidden: m.bytesPart(1229) })).toContain('1.2 KB of this file is hidden data');
  });
});
