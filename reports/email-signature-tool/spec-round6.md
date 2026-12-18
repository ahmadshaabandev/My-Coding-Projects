# Email signature tool, round 6: addendum to the build spec (fixes, then picture links)

Written 2026-12-18 for branch `signature-1216` (head `388f65b` when the round started; round 5 is on staging as version
`c41d9d20` built from `8c3779a`), local branch only, nothing in production. It adds to `spec.md` and
`spec-round2.md` to `spec-round5.md` and wins where they differ. Paths are relative to `linktocard/` unless they start
with `reports/`. "R6" is the scratch folder
`/tmp/claude-0/-home-user-My-Coding-Projects/70f133a4-117f-556d-9972-d1c5365e2e92/scratchpad/sig-r6/` (outside the
repository); its scripts are the measurements quoted here: `bug1.mts` (bug 1 through `signature-core.js`, output
`bug1-before.txt`), `bug2.cjs` (bug 2 on the real page and in wide windows, output `bug2-before.json`), `rule.cjs` (the
width rule on 40 signatures, output `rule-results.json`, table in `matrix.md`), `fixtures-check.cjs` (SHRINK's paragraph
rule on the pasted fixtures) and `measure.cjs` (the round 5 alignment audit with the new target g.width, 1.5; its run on
the unfixed code is in `R6/before/`). Every test signature uses example data only (555 numbers, example.com, invented
street names). Every visitor-visible sentence named here is a draft in `reports/email-signature-tool/wording.md`,
section "Round 6"; none is approved.

**What the owner asked** (2026-12-18, verbatim): "Fix first. And i understand that the tool doesn't host photos, but the
user should be able to add logo on it, find a way. I remember that some tools allow google drive links gor logos".
"Fix first" is section 1: the two bugs the lead found while building a test signature on staging with the tool (divider
layout, picture 110 px wide, accent #8b6a3f, contact icons, three logos at 24 px). The picture links are section 2.

## 1. Fixes

What does not change in section 1: the signature HTML stays as it is apart from the commas of 1.1 (no new element,
attribute or style; email-safe as before), the layouts, sizes, colours, the look check (layer 2 at `lookFrameWidthPx`
600), `src/config.ts` (no new limit: 1.2 uses `maxWidthPx`), the meter's bands, W-P14, every class and every CSS rule
("Don't restyle anything").

### 1.1 Bug 1: a doubled comma or semicolon

**What the lead saw.** An address of four lines, the first and third ending with a comma (the shape of the owner's,
here with example words), gave the third row "Example Tower Building, 4th Floor,, Exampleton, Springfield/USA". The
plain-text version doubles the comma after every line that ends with one.

**Before** (R6 `bug1-before.txt`, `normalizeFields` then `buildSignature` and `buildPlainText`, current code):

| input | where | output today |
|---|---|---|
| address "Example Center 1, M Floor, The Example Hotel," / "Example Park, Springfield" / "Example Tower Building, 4th Floor," / "Exampleton, Springfield/USA" | `data.address`, third line (signature rows, preview) | `Example Tower Building, 4th Floor,, Exampleton, Springfield/USA` |
| the same | plain text | `Address: Example Center 1, M Floor, The Example Hotel,, Example Park, Springfield, Example Tower Building, 4th Floor,, Exampleton, Springfield/USA` |
| its first two lines only | plain text | `Address: Example Center 1, M Floor, The Example Hotel,, Example Park, Springfield` (the signature itself is right: two rows) |
| the four lines and a map address | the address link's words | the same two ",," as the plain text |
| title "Sales Manager," and company "Example Co" | signature and plain text | `Sales Manager,, Example Co` |

**Root cause.** `site/public/assets/js/signature-core.js` joins parts with `", "` without looking at what the visitor
typed at the end of a part, in five places:

1. line 724, `normalizeFields`: the lines after the second of an address of more than `maxAddressLines` (3) lines,
   `addressLines.slice(keep).join(', ')` (the lead's case);
2. line 1177, `assemble`, `body.address`: an address with a map link is one linked line, `street.replace(/\n/g, ', ')`;
3. line 1229, `assemble`: the role line, `[title, company].filter(Boolean).join(', ')` (spec.md 3.2 ROLE);
4. line 1403, `buildPlainText`: the same role line;
5. line 1412, `buildPlainText`: the address line, `.split('\n').filter(Boolean).join(', ')`.

Places 3 and 4 are not addresses but are the same defect ("never a doubled comma or semicolon"), so they get the same
fix. No other place joins typed text with a comma: the compact layout and the links line join with the bar (SEP), the
other contact lines are one value each, and SHRINK's plain text (`plainTextOf`) joins nothing the visitor typed.

**The change.** A new pure export of `signature-core.js`, used at the five places:

```js
/** The separators a typed part may already end or start with: comma and semicolon, Arabic (U+060C, U+061B), full width (U+FF0C, U+FF1B), ideographic (U+3001, U+FF64) and small forms (U+FE50, U+FE51, U+FE54). */
const SEPARATOR = '[,;\\u060C\\u061B\\uFF0C\\uFF1B\\u3001\\uFF64\\uFE50\\uFE51\\uFE54]';
/**
 * Typed parts joined with ", " (spec-round6.md 1.1): empty parts are skipped; a part that already ends with a separator
 * is followed by a space only; a next part that starts with one is joined without the comma (both: the next part's
 * leading separators and spaces are dropped). So no separator is ever doubled, and a part without one at its ends is
 * joined exactly as before.
 */
export function joinParts(parts) { ... }
```

Rules, with `A` = the text so far ends with a separator, white space after it allowed, and `B` = the next part starts
with one, white space before it allowed (parts are already trimmed by `cleanText`; a part that is empty, or empty once
its leading separators and spaces are dropped in case 4, is skipped). White space next to the separator is dropped where
the two parts meet (cases A and B below): `cleanText` trims only ASCII spaces at a line break, so a line can end with a
comma and a no-break, thin or ideographic space (U+00A0, U+2009, U+3000, pasted from Word or a web page; JS `\s`), and
without this rule "Floor,&nbsp;" + "Exampleton" gave "Floor,&nbsp;, Exampleton" (review finding R6-C1). The ideographic
comma (U+3001, the usual comma in Japanese and the enumeration comma in Chinese), its halfwidth form and the small forms
are separators too (R6-C2: "東京都、" + "丸の内" gave "東京都、, 丸の内"; now "東京都、 丸の内", a space after it as after
the full-width forms):

| case | joined as | example |
|---|---|---|
| neither | `out + ', ' + next` | "Example Park" + "Springfield" = "Example Park, Springfield" (as today) |
| A only | `out + ' ' + next` | "4th Floor," + "Exampleton" = "4th Floor, Exampleton" |
| B only | `out + next` | "Springfield" + "; USA" = "Springfield; USA" (the visitor's own separator kept) |
| A and B | `out + ' ' + next` without its leading separators and spaces | "Floor," + ", Exampleton" = "Floor, Exampleton" |

The five places become: (1) `joinParts(addressLines.slice(keep))`; (2) `joinParts(street.split('\n'))`; (3)
`muted(joinParts([title, companyRow ? '' : company]))`; (4) `joinParts([str(data.title), str(data.company)])`; (5)
`joinParts(str(data.address).split('\n'))`. Nothing else in the file changes. A full stop, colon or other mark at a
line's end is kept as typed and followed by ", " as today (the owner named commas and semicolons).

**After** (the same inputs): third line "Example Tower Building, 4th Floor, Exampleton, Springfield/USA"; plain text
"Address: Example Center 1, M Floor, The Example Hotel, Example Park, Springfield, Example Tower Building, 4th Floor,
Exampleton, Springfield/USA"; the link's words the same; "Sales Manager, Example Co". Every stored fixture of
`tests/node/fixtures/signature/core/` stays byte for byte (none has a separator at a part's end), and the existing
expectation "One\nTwo\nThree, Four" (signature-core.test.ts line 732) stays.

### 1.2 Bug 2: the width

**What the lead saw.** On staging the meter said "Width: 458 pixels ... Good" and the preview wrapped the name onto two
lines, while the downloaded .htm opened in a 900 px Chromium window was 612 px wide (address on three lines) or 701 px
(address on two long lines), above the 600 px guide, and wrapped only in windows narrower than about 735 px.

**Before**, reproduced locally with example data of the same shape (R6 `bug2.cjs`, desktop page 1280 px, BUILD box
inner width 482 px; divider, picture 110 px, accent #8b6a3f, contact icons, LinkedIn, Instagram and Facebook at 24 px,
phone and mobile, email, website):

| address | meter | preview | the .htm in a window of 600 / 700 / 900 / 1400 px | narrowest window with nothing wrapped |
|---|---|---|---|---|
| four lines, kept as three | "Width: 458 pixels" (Good), no note | name on two lines, scale 1 | 584 (name on 2 lines) / 681 / 681 / 681 | 698 px |
| two long lines | "Width: 458 pixels" (Good), no note | name on two lines, scale 1 | 584 (name on 2 lines) / 684 (name on 2 lines) / 766 / 766 | 782 px |

The audit's new target (1.5, R6 `before/`, WIDTHONLY QUICK run on the unfixed code) finds 21 of 22 width cases wrong,
for example the owner's kind of signature in divider: meter 458 on the desktop page and 417 on an iPhone 13, against
792 px in a 1400 px window; with a long disclaimer every desktop case says 458 (the box), whatever the signature.

**Root cause.** `site/public/assets/js/signature.js` `fitFrame` (lines 1071 to 1097) lets the frame be laid out as wide
as the preview box (`.sig-preview-frame { width: 100% }`, inner width 482 px on the desktop page) and then measures it
with `look.signatureWidth` (`signature-look.js` line 215). Every table of the signature has automatic layout and no
width, so a signature whose text can wrap is squeezed to the box before it is measured: `signatureWidth` measures the
squeezed signature correctly, and the result is at most the box (458 = 482 - 24 margin). `need` is then never more than
the box, so the frame is never scaled and W-P14 never shows for it: spec-round3.md 1.4 step 4 ("text may unwrap")
assumed the decision to scale was made on the unsqueezed width, and only content that cannot wrap (pictures, logo rows,
long words) ever reached it. The meter takes the same number: `drawPreview` (lines 1127 to 1133) stores it in
`state.widthPx` for W-M35, and SHRINK's after-frame (lines 1719 to 1722) in `ss.widthPx`. On a phone the box is
narrower and the number smaller again (254 to 417 px in the before run): the meter's width depended on the visitor's
screen.

**How each part of the signature is laid out** (spec-round4.md 2.1, `assemble`), which decides what "the width" can mean:

- Every table is `TABLE` with automatic layout and no width; picture, icon, flag, gap and bar cells have fixed widths
  (and min-width); everything else is text in cells with no width. In a window wider than the signature nothing wraps;
  in a narrower one the text cells wrap. So the signature has a natural width, the width it takes when nothing forces it
  narrower.
- The disclaimer is the one part made to wrap: free text up to `maxDisclaimerChars` (2,000), 11 px, in its own row below
  the layout, and since polish 3 (spec-round4.md 1.6) in a one-column wrapper so that it "wraps at the reading pane's
  width" and never widens the layout's columns. On one line it is far wider than any signature (1,507 px for the
  311-character test disclaimer). In a wide window it spans the window. It has no width of its own and must not set the
  signature's.
- Long words: an address, email or link without spaces cannot wrap anyway, so it is the same width in any window wider
  than it. A long word in the disclaimer can set the width too: it cannot wrap and widens the disclaimer's table (step 3
  below). Chromium breaks after hyphens, so a long hyphenated web address in the test disclaimer made the signature 185
  px wide where the rest was 137.
- The extra line (up to `maxLineChars`, 120 characters) is an ordinary text row of the name block, like the title: in a
  wide window it is one line, 689 px for 120 characters (side, stacked), 852 px with divider's other column. It is not
  made to wrap, so it counts, and the meter then rightly says it is above the guide. The same holds for an address
  with a map link (one linked line: 837 px for the test address in side) and the links line.
- Logo rows are planned to fit `LOGO_ROW_MAX_PX` (343) with the column beside them, rows of boxes hold `BOXES_PER_ROW`:
  they never set a width above the text's.

**The width rule** (round 6; replaces "the meter's width becomes `signatureWidth(frame)`" of spec-round3.md 1.4):

> The width the meter reports, and the width a preview frame needs, is the signature's **natural width**: its width
> when nothing forces it narrower, as in a mail window wider than the signature, with its **paragraphs** (text made to
> wrap) held to the width of the rest. In BUILD the only paragraph is the disclaimer. In SHRINK, which cannot know what
> a pasted signature's disclaimer is, a paragraph is a line of text (the text between two line breaks of a block) that
> alone is wider than `maxWidthPx` (600) on one line, in a block that spans the signature; the other lines of that
> block count with the rest. Text made to wrap never sets the width on one line: when the paragraphs are all there is,
> the rest is nothing and they are held to their longest word. The width does not depend on the preview box, the
> window, the device or the browser's scrollbars.

Measured in the loaded preview frame by `naturalWidth(frame, paragraphsOf, keepLinesPx = 0)` (new,
`signature-look.js`), with CSSOM changes only, all undone before it returns (in a `finally`), nothing changed in the
signature or the copied code. `keepLinesPx`: the lines of a paragraph's block (its text between `<br>`s) that are not
wider than this on one line are not paragraphs and count with the rest; BUILD passes 0 (the disclaimer is held whole),
SHRINK `maxWidthPx`.

0. Hide the root's overflow while measuring (`documentElement.style.setProperty('overflow', 'hidden', 'important')`,
   after saving its own value and priority): in a frame shorter than its content (the iframe's default 150 px on first
   load, or a frame whose content grew) a browser whose scrollbars take room (desktop Chrome and Edge on Windows, Chrome
   on Linux, Safari with a mouse) would otherwise lay the signature out 15 to 17 px narrower (review finding R6-W1).
1. Lay the frame's body out at `width: max-content` (`body.style.setProperty('width', 'max-content')`): every line of
   the signature on one line, as in an unlimited window, whatever the frame's own width. Then make the frame as wide as
   that body plus its margins (`frame.style.width = Math.ceil(body.getBoundingClientRect().width) + 2 *
   PREVIEW_MARGIN_PX` px), so that nothing overflows the frame and `signatureWidth`'s scroll-width lower bound plays no
   part (Chromium gave the same numbers without this in `rule.cjs`; an engine that counts the body's right margin in an
   overflowing document's scroll width would add 12 px). `all = signatureWidth(frame)`.
2. `paragraphs = paragraphsOf ? paragraphsOf(doc) : []`, found in that layout. If there are none, the result is
   `{ width: all, held: false }` (after restoring everything). Otherwise measure each paragraph's `kept` width, the
   widest of its lines not wider than `keepLinesPx` on one line (0 when `keepLinesPx` is 0 or no line is that narrow);
   hide the paragraphs (`el.style.setProperty('display', 'none', 'important')`, after saving each one's own `display`
   value and priority) and `rest = signatureWidth(frame)` (the body, still at max-content, shrinks to the rest; the
   frame stays wider). If a paragraph has a `kept` width, show it again as wide as that (`width: <kept, rounded up>px`
   and `box-sizing: content-box`, important, each saved first: its ordinary lines fit on one line, its wider lines wrap
   there, its padding and its cells' padding are laid out as they are) and `rest = max(rest, signatureWidth(frame))`
   (review findings R6-W2 and R6-W3: a block that holds a name and a contact line before the disclaimer is no longer
   held whole).
3. Restore the paragraphs (their saved values and priorities, or `removeProperty`) and lay the body out `rest` px wide
   (`body.style.setProperty('width', rest + 'px')`; the frame stays as wide as step 1 made it, or `rest + 2 *
   PREVIEW_MARGIN_PX` when that is wider), `width = signatureWidth(frame)`: `rest`, or more when a paragraph holds a
   word longer than `rest` (it cannot wrap and widens its table). Laying out the body rather than narrowing the frame
   gives the same layout and needs no viewport width (R6-W1). `rest` 0 (the paragraphs are all there is) is laid out
   too: the width is their longest word (R6-W3; it used to be their width on one line, 1,483 px for the test
   disclaimer).
4. Return `{ width, held: all > width }`: `held` says some paragraph would be wider than the signature on one line.

Paragraph finders (new, `signature-look.js`, both pure DOM reads):

- `lastRowCell(doc)`: the only cell of the last row (`rows[rows.length - 1]`, `cells`) of the first table in the body,
  as an array of one, or `[]` (no table, or that row has more than one cell). BUILD passes it only when the signature
  has a disclaimer (`str(norm.data.disclaimer) !== ''`): with a disclaimer that row is the disclaimer's, in all five
  layouts (spec-round4.md 2.1: rows of the layout's own table for one column, the wrapper's rows for several; tested,
  1.4).
- `wideTextBlocks(doc, minPx)`: every element matching `td,th,p,li,div,h1,h2,h3,h4,h5,h6,blockquote,pre` (the LEAF set
  of `snapshot`) that holds no such element and no `img`, that is not inside a `td` or `th` sharing its row with another
  `td` or `th` (its own cell included: holding text in a column would squeeze the columns beside it), and whose text's
  right edge (`range.selectNodeContents(el)`, client rects of width > 0) is more than `minPx` right of the element's own
  left edge. SHRINK passes `(doc) => look.wideTextBlocks(doc, limits.maxWidthPx)` for both of its frames, and
  `limits.maxWidthPx` as `keepLinesPx`: only the lines of such a block that are wider than that on one line are held.

Why SHRINK's rule differs: a pasted signature does not say which text is a disclaimer. Text that alone is wider than the
600 px guide on one line wraps in any window the guide speaks of, whatever the layout, so holding it is true; shorter
text, and text in a column beside other cells, counts as in BUILD. On SHRINK's seven pasted fixtures
(`tests/node/fixtures/signature/html/`, R6 `fixtures-check.cjs`) nothing is held. Consequence, said here so that nobody
reads it as a bug: our own signature pasted into SHRINK gives the same width as BUILD except in two cases, a disclaimer
wider than the rest but at most 600 px on one line (BUILD holds it, SHRINK counts it; both at most 600, so both Good)
and a one-column layout (stacked, compact, side without a picture) with a text line wider than 600 px (BUILD counts it,
SHRINK holds it).

**Checked** (R6 `rule.cjs`, `matrix.md`): the five layouts x eight field sets (base; picture 110 px; 120-character extra
line; three-line long address; two long address lines; the address with a map link; the owner's kind of signature;
links as text with the extra line) x four disclaimers (none; 56 characters; 311 characters; one with a long hyphenated
address), all with contact icons and three logos at 24 px: 160 signatures.

- Without a disclaimer the rule equals the outer table's width of the .htm in a 1400 px window, rounded up, in all 40.
- With the 311-character disclaimer it equals that width without the disclaimer, in all 40 (the disclaimer on one line
  is 1,507 px; in a 1400 px window the .htm is 1,384 px wide).
- In a frame of the natural width plus 24 nothing but the disclaimer wraps, in all 160 (line count of every text node
  outside the disclaimer, against the same frame 1,424 px wide).
- The 56-character disclaimer (277 px on one line) is held where the rest is narrower than 277 px (`held` true): side
  (137, and 259 with the picture), stacked (137) and, without the picture, bar (153) and divider (260); SHRINK's rule
  counts it there (277).
- The hyphenated address in the disclaimer makes side, stacked and bar 185 px instead of 137 or 153 (step 3).
- Examples (before = the box-limited measure, after = the rule): divider owner's kind 458 to 768; side 458 to 604; bar
  458 to 624; stacked and compact 458 to 482 and 484; divider with the 120-character extra line 458 to 852; side with
  a map link 458 to 837. Small signatures are unchanged (137, 259, 260, 286 ...).

**The page** (`site/public/assets/js/signature.js`):

- `mountFrame(container, previewHtml, background, note, onSize, paragraphsOf, keepLinesPx = 0)`: two more
  parameters, kept in the entry (`{ container, wrapper, frame, note, onSize, paragraphsOf, keepLinesPx, loaded }`);
  `fitFrame` calls `d.look.naturalWidth(frame, entry.paragraphsOf, entry.keepLinesPx)`.
- `fitFrame(entry)`, in place of the current body (keep the `try`/`catch`):

```js
frame.style.width = '';
frame.style.transform = '';
wrapper.style.width = '';
wrapper.style.height = '';
// The natural width (spec-round6.md 1.2): the signature's width when nothing forces it narrower, its paragraphs held.
const { width, held } = d.look.naturalWidth(frame, entry.paragraphsOf);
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
```

  The frame is measured on every fit (load and the debounced resize): no cache, so a frame that loaded while its box was
  not laid out is measured again. When the signature fits, the frame stays as wide as the box (a disclaimer there wraps
  at the box's width, as in a mail window that wide); when it does not, the frame is the natural width plus 24, so the
  signature is laid out as in a window wider than it (the disclaimer wraps at the signature's width), drawn at
  `scale = available / need` with W-P14, as spec-round3.md 1.4 intended.
- `drawPreview`: `mountFrame(ui.preview, previewHtml, background, ui.previewFitNote, onSize, norm.data.disclaimer ?
  d.look.lastRowCell : null)` with `onSize = (width, held) => { if (width !== state.widthPx || held !== state.widthHeld)
  { state.widthPx = width; state.widthHeld = held; renderBuildMeter(); } }`. `state` gains `widthHeld: false`; where
  `state.widthPx = null` is set (line 879), `state.widthHeld = false` too.
- SHRINK (`renderResult`, lines 1718 to 1722): both frames get `(doc) => d.look.wideTextBlocks(doc, limits.maxWidthPx)`
  and `keepLinesPx` `limits.maxWidthPx`;
  the after-frame's `onSize = (width, held) => { ss.widthPx = width; ss.widthHeld = held; renderShrinkMeter(); }`; `ss`
  gains `widthHeld: false`, reset wherever `ss.widthPx` is.
- `renderBuildMeter` (line 982) and `renderShrinkMeter` (line 1780) pass `widthHeld: state.widthHeld` /
  `ss.widthHeld` in `renderBudget`'s `extra`; `renderBudget` (line 362) says `message(extra.widthHeld ? 'W-M35b' :
  'W-M35', { px: ..., maxWidthPx: ... })` with the same values as today. `signature-meter.js` does not change (its
  `budget` ignores the extra field).
- The page no longer calls `look.signatureWidth` itself (only `naturalWidth` does).

**`signature-look.js`**: add `naturalWidth`, `lastRowCell`, `wideTextBlocks` (exports), with doc comments citing this
section; `frameContentSize` (whose height `fitFrame` sets on the frame) measures with the root's overflow hidden too,
saved and put back, so that the height is the one the frame shows once it is that tall (R6-W1); update the file's header comment (which functions need a page) and `signatureWidth`'s comment ("the
signature's own width in a loaded frame, as laid out there; `naturalWidth` lays it out first"). `signatureWidth`,
`fitScale`, `innerWidth`, `PREVIEW_MARGIN_PX`, `previewDocument` and `renderSnapshot` do not change. Page scripts must
still pass `tests/node/page-scripts-safari15.test.ts` (no syntax newer than Safari 15; `max-content` is CSS, supported
there).

### 1.3 Wording

One new sentence, drafted in `wording.md`, "Round 6", **NOT APPROVED**:

| id | where | draft |
|---|---|---|
| W-M35b | size guide row, width, when `held` (a paragraph would be wider than the signature on one line) | Width: {px}, not counting text that wraps to fit the mail window, such as a disclaimer. Above {maxWidthPx} pixels a signature may not fit a mail window or a phone. |

Why it is needed: with the rule of 1.2, a signature whose disclaimer is wider than the rest reports the rest; W-M35
alone would then not say why the preview shows a line longer than the reported width. Unchanged and still true (no new
draft): W-M35 (its number is now the natural width; its second sentence is the guide), W-P14 ("Shown at {percent} to fit
this box. The signature itself keeps its size."), the page's "Approximate preview." paragraph. No sentence of the page
or the FAQ describes how the width is measured. Bug 1 changes no sentence.

### 1.4 Tests

Add (each fails on the current code; checked by reading the code paths above, and bug 1's by `bug1.mts`):

- `tests/node/signature-core.test.ts`, new `describe('round 6: no doubled comma or semicolon (spec-round6.md 1.1)')`:
  - `joinParts`: `['a', 'b']` gives "a, b"; `['a,', 'b']` "a, b"; `['a;', 'b']` "a; b"; `['a', ', b']` "a, b"; `['a',
    '; b']` "a; b"; `['a,', ', b']` "a, b"; `['a\u060C', 'b']` "a\u060C b"; `['a\uFF1B', 'b']` "a\uFF1B b"; `['', 'a',
    '', 'b']` "a, b"; `['a,', ',']` "a,"; `[]` "". (Fails today: no such export.)
  - `normalizeFields` with the four-line example address of 1.1: `data.address` is "Example Center 1, M Floor, The
    Example Hotel,\nExample Park, Springfield\nExample Tower Building, 4th Floor, Exampleton, Springfield/USA". (Fails
    today: ",,".)
  - For the five layouts, `buildSignature` and `buildPreview` of it, with and without `map_url`
    'maps.example.com/?q=1': the text (tags removed, entities decoded) holds none of ",,", ";,", ",;", ";;", ", ,";
    with the map link the address link's words are the one-line form of 1.1's "After". (Fails today in every layout but
    compact, which leaves the address out.)
  - `buildPlainText` of it: the line "Address: Example Center 1, M Floor, The Example Hotel, Example Park, Springfield,
    Example Tower Building, 4th Floor, Exampleton, Springfield/USA"; of the first two lines only: "Address: Example
    Center 1, M Floor, The Example Hotel, Example Park, Springfield". (Fails today.)
  - Title "Sales Manager," and company "Example Co": the signature holds "Sales Manager, Example Co" and the plain
    text's second line is "Sales Manager, Example Co"; with title "Sales Manager" the output is byte for byte what it
    is today. (Fails today.)
  - The disclaimer's place (guards `lastRowCell`): for the five layouts, with and without a picture, `buildSignature`
    and `buildPreview` with a two-line disclaimer, parsed (htmlparser2, as the file already does): the outermost
    table's last `tr` has exactly one `td`, and its text is the disclaimer.
- `tests/node/signature-look.test.ts`, new `describe('round 6: the natural width (spec-round6.md 1.2)')`, with a small
  fake frame whose layout follows its state (body `style` width `max-content` = unlimited, else the frame's
  `style.width` or its default less 24; a paragraph element whose `style` display `none` drops out of its table; a
  table as wide as its widest shown content, a paragraph wrapping at the width it is given but never narrower than its
  longest word; `style` objects with `getPropertyValue`, `getPropertyPriority`, `setProperty`, `removeProperty`):
  - no paragraphs, a 500 px signature in a frame whose box leaves 300: `naturalWidth` gives `{ width: 500, held: false
    }`, where `signatureWidth` alone gives 300 (the bug). (Fails today: no such export.)
  - rest 500, a paragraph 1,500 px on one line with words up to 120 px: `{ width: 500, held: true }`;
  - rest 200, a paragraph 900 px with a word of 260 px: `{ width: 260, held: true }`;
  - rest 500, a paragraph 400 px: `{ width: 500, held: false }`;
  - only a paragraph (rest 0): `{ width: <its longest word>, held: true }` (R6-W3; was its one-line width);
  - a frame shorter than its content whose scrollbar takes 15 px while the root's overflow is not hidden: the same
    results, the root's overflow `hidden !important` while `paragraphsOf` runs and its own value put back after, also
    when `paragraphsOf` throws (R6-W1); `frameContentSize` measures its height with the root's overflow hidden and puts
    the root's own value back;
  - `keepLinesPx` 600: a block with lines 378, 375 and 1,483 px below a 150 px rest gives `{ width: 378, held: true }`
    (150 without `keepLinesPx`); lines 128, 297, 109 and 1,483 with no rest give 297; a 600 px line is kept, a 601 px
    one held; the paragraph's own `width` and `box-sizing` are put back (R6-W2, R6-W3);
  - afterwards the body's width, the frame's `style.width` and the paragraph's `display` are what they were, including
    a paragraph that had `display: block !important` of its own; a `paragraphsOf` that throws leaves them restored too;
  - `naturalWidth(null)` and a frame without a body: `{ width: 0, held: false }`.
  - `lastRowCell`: a table whose last row has one cell gives `[that cell]`; two cells `[]`; no table `[]`.
  - `wideTextBlocks` (fake elements and client rects): a leaf `div` with text 900 px wide is found; the same text in a
    `td` of a two-cell row is not; a leaf `p` of 500 px is not; a leaf `div` of 900 px holding an `img` is not; a `div`
    holding another `div` is not (its inner one may be).
- `tests/node/signature-page.test.ts` (the fake look gains `naturalWidth: vi.fn(() => ({ width: 412, held: false }))`,
  `lastRowCell: vi.fn(() => [])`, `wideTextBlocks: vi.fn(() => [])`):
  - "the preview and the meter use the natural width, not the squeezed one (spec-round6.md 1.2)": `signatureWidth`
    412, `naturalWidth` `{ width: 690, held: false }`, `innerWidth` 600: the frame's `style.width` is "714px", its
    transform `scale(0.8403...)` (600/714), the note is W-P14 with "84%", the meter's budget holds W-M35 with "690
    pixels". (Fails today: the page measures 412, no scale, no note, "412 pixels".)
  - with a disclaimer the BUILD frame's `naturalWidth` gets `look.lastRowCell` as its second argument, without one
    `null`, and 0 as its third; both SHRINK frames get a function that calls `look.wideTextBlocks(doc,
    SIGNATURE.maxWidthPx)` and `SIGNATURE.maxWidthPx` as the third.
  - `held: true` gives W-M35b in BUILD's and in SHRINK's budget; `held: false` W-M35.
  - a resize measures again (`naturalWidth` called once more) and fits again.
  - W-M35b in the "Round 6" drafts table of the file (as the round 3 to 5 tables), verbatim from `wording.md`.

Change:

- `tests/node/signature-page.test.ts`: the fake look's comment and fields of round 3 (line 245, `signatureWidth`) stay,
  but every test that sets the measured width through `signatureWidth.mockReturnValue(...)` (lines 1674 to 1737, and the
  meter expectations at lines 535 and 1692 that rely on the default 412 or 500) sets it through
  `naturalWidth.mockReturnValue({ width: ..., held: false })` instead, with the same numbers and the same expected
  percentages.
- `tests/node/signature-messages.test.ts`: if it lists the ids it expects, add W-M35b.
- Nothing else depends on the joins or on the measured width: `signature-meter.test.ts` (budget takes the number it is
  given), `signature-shrink.test.ts`, `signature-invariants.test.ts`, `signature-alignment.test.ts` (markup rules; the
  disclaimer row is unchanged) and the stored fixtures stay as they are; run them to confirm.

### 1.5 The audit change (done, in R6)

`R6/measure.cjs` is a copy of round 5's `measure.cjs` with one new target, every existing target unchanged:

- **g.width**: the meter's "Width" equals the signature's own width in a 1400 px window, computed from the code the
  page gives to copy (`#sig-source-code`) and independent of the page's measuring code: its .htm in a 1400 px iframe,
  the outer table's width rounded up; with a disclaimer (the outer table's last row is one 11 px text cell), the outer
  table's width after removing that row and the spacer row above it, then the .htm with its disclaimer laid out in a
  window that wide (so a long word may widen it); for SHRINK's after-frame the disclaimer is held only when the .htm is
  wider than `maxWidthPx` with it (1.2). The meter's line must be W-M35b exactly when the .htm with its disclaimer is
  wider than that in the 1400 px window, else W-M35 (compared on the fixed words between `{px}` and `{maxWidthPx}` of
  the page's own MESSAGES).
- Checked on every BUILD page case (sets A and B, light and dark, logo 16, 24, 36, desktop 1280 and iPhone 13), on
  SHRINK's after-frame for the pasted divider signature, and on two new page width cases, every layout, light, logo 24,
  desktop and phone: **W**, the owner's kind of signature (example data; picture 110 px, three logos, two long address
  lines, no disclaimer) and **LD**, set A with the 311-character disclaimer. `WIDTHONLY=1` runs only W, LD and SHRINK.
- Run on the unfixed code (R6 `before/`): `{"g.width":21}` of 22 width cases (W: meter 458 on desktop, 254 to 417 on
  the phone, against 482 to 792; LD: 458 against 204 to 461 and no W-M35b; SHRINK on the phone 343 against 432). After
  the fix: 0, and every round 5 target still 0 in the full run (`node measure.cjs`, then `SHOTS=1 PAGEONLY=1` for the
  screenshots of W and LD).

### 1.6 Work order (one builder)

Read first: this section; `spec-round3.md` 1.4; `spec-round4.md` 1.6 and 2.1 (the disclaimer's rows); `signature-core.js`
lines 640 to 870 and 1040 to 1420; `signature-look.js`; `signature.js` lines 340 to 370, 870 to 990, 1015 to 1140 and
1700 to 1790; the tests named in 1.4.

1. `export TMPDIR=/tmp/claude-0/t/sig-r6-build` (mkdir -p) in every shell; work in `linktocard/`.
2. Bug 1 (1.1): `joinParts` and its five call sites in `signature-core.js`; the core tests of 1.4. Run `npx vitest run
   -c vitest.node.config.ts tests/node/signature-core.test.ts tests/node/signature-alignment.test.ts
   tests/node/signature-invariants.test.ts`. Commit: "Email signature tool, round 6 fix 1: no doubled comma or semicolon
   in the address and role lines (spec-round6.md 1.1)".
3. Bug 2 (1.2, 1.3): `naturalWidth`, `lastRowCell`, `wideTextBlocks` in `signature-look.js`; `mountFrame`, `fitFrame`,
   `drawPreview`, SHRINK's `renderResult`, `state`/`ss`, `renderBudget` and the two meter renderers in `signature.js`;
   MESSAGES['W-M35b'] in `signature-messages.js`, verbatim from `wording.md` "Round 6"; the look and page tests of 1.4.
   Run `npx vitest run -c vitest.node.config.ts tests/node/signature-look.test.ts tests/node/signature-page.test.ts
   tests/node/signature-messages.test.ts tests/node/signature-meter.test.ts tests/node/signature-shrink.test.ts
   tests/node/page-scripts-safari15.test.ts`, then `npm run typecheck`.
4. Chromium: `SITE_FEATURES=previews,signature npm run dev` (it builds the site with those features; wrangler only as
   `npm run dev`, `NODE_USE_ENV_PROXY=1 WRANGLER_SEND_METRICS=false` on it), then in R6: `NODE_PATH=$(npm root -g)
   OUT=<R6>/after WIDTHONLY=1 QUICK=1 node measure.cjs` must report no issue; then `NODE_PATH=$(npm root -g) node
   bug2.cjs` (the meter must now say 682 and 766, the .htm's 681.44 and 765.94 rounded up, the name be on one line in
   the frame and W-P14 show under the preview). `rule.cjs` is the evidence for the rule (it carries its own copy of the
   steps of 1.2), not a check of the build. Stop the server.
5. Full suite once: `npm test`. Commit: "Email signature tool, round 6 fix 2: the meter and the previews use the
   signature's natural width (spec-round6.md 1.2)".
6. Leave `site/dist` with the production build: `rm -rf site/dist`, then `SITE_FEATURES=previews,localpdf,apidocs,whop,
   linkcards,charts,integrations,pdf,batch,toolkit,email,ai,office SITE_PDF=on SITE_AI_INDEX=on SITE_WEB_RISK=off
   SITE_AI_FREE_PREVIEWS=off npm run build:site`.

Owner rules that bind the builder: commit on `signature-1216` only, never push, deploy, rebase, reset --hard or force;
no `wrangler d1 migrations apply`; every commit message ends with a blank line and then exactly
`Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and
`Claude-Session: https://claude.ai/code/session_01ELhak22t3uEMRehWovJ1gy`; reuse existing classes, no CSS change; the
signature HTML stays email-safe (inline styles, tables, no web fonts, no SVG, no base64 except Thunderbird's inline
option); no headless-browser package or other payment processor in the repository; no migration; no localStorage;
limits only in `src/config.ts` (none added); test data example only; no model identifiers, secrets or personal email
addresses in files. Report: the commits, the tests run and their results, the audit's issue counts before and after,
and anything in this section that turned out wrong.

### 1.7 Review fixes (after the build commit `a49afc6`)

A review of the build found five defects, each reproduced by the reviewer and again by the fixer before the fix (R6
`review/` holds the reviewer's scripts; the fixer's extra check is R6 `fix/check-shrink.cjs`). The rules above are
updated in place; what each fix changed:

| id | what was wrong (before) | after |
|---|---|---|
| R6-C1 | A line ending with a comma and a no-break, thin or ideographic space gave ",&nbsp;, " (1.1). | `joinParts` counts that space with the separator: "Floor, Exampleton". |
| R6-C2 | The ideographic comma "、" was not a separator: "東京都、, 丸の内". | U+3001, U+FF64, U+FE50, U+FE51, U+FE54 are separators: "東京都、 丸の内". |
| R6-W1 | With scrollbars that take room (Chromium launched without `--hide-scrollbars`, 15 px), step 3 laid the body out 15 px narrower in a frame shorter than its content: side with the 311-character disclaimer 176 instead of 191; the owner's kind of signature in divider 631 instead of 646, its name wrapped in the scaled preview, and 646 after a resize. | Step 0 and step 3 above (no viewport width in the measure), `frameContentSize` without scrollbars: 191, 646 (W-P14 at 71%, nothing wrapped), the same after a resize (R6 `review/scrollbar.cjs`, classic scrollbars). |
| R6-W2 | SHRINK held a whole cell that held a name line, a contact line and the disclaimer: "Width: 148 pixels" where those lines are 378 and 375 px on one line; on a phone they wrapped with no W-P14. | `keepLinesPx`: 378 (W-M35b); on a 390 px phone the after-preview is 402 px at 82% with W-P14 and the lines on one line (R6 `review/shrink.cjs`, `shrink-phone.cjs`, `shrink-classic.cjs`). |
| R6-W3 | A pasted signature written as one div or one cell with `<br>` lines and a disclaimer gave the disclaimer's one-line width: "Width: 1,483 pixels" (W-M35, too wide), the after-preview at 34% (21% on a phone). | The widest other line: 258 px (one div), 257 px (one cell), W-M35b; a paste that is only a long paragraph gives its longest word (66 px for the test disclaimer). |

Measured by the fixer, not fixed (outside the five findings; said so that nobody reads them as fixed): (1)
`signatureWidth` does not count the right padding of a block element without a width of its own (round 3, OUT-1), so a
pasted `<div style="padding:0 15px">` reads 15 px short (393 for 408 in `fix/check-shrink.cjs`, case centred); (2) a pasted table whose disclaimer row is
one cell with `colspan` across a picture column and a text column: Chromium's table layout spreads the disclaimer's
one-line width over both columns, so at the reported width (205 px in `fix/check-shrink.cjs`, case twoCols) the name
and phone lines wrap; BUILD's own disclaimer is in a one-column wrapper (spec-round4.md 1.6) and is not affected; (3) a
preview taller than `maxPreviewHeightPx` (1,200) keeps a vertical scrollbar, which in such browsers takes 15 px from the
frame's layout (as before round 6).

The audit: `measure.cjs` reports g.width on every page case whose picture it uploads, the same cases and numbers in the
build's runs (R6 `after/`, `after-full/`) and in the fixer's (R6 `fix/width-quick/`, `fix/full/`): 12 in a `WIDTHONLY=1
QUICK=1` run, 84 in the full run (78 page cases of sets A and B, 6 of W). With the picture uploaded, the copied code
holds the mail-app marker "[Put your picture here]" where the preview shows the picture (checked: R6
`fix/marker.cjs`), so the .htm the audit measures is not the signature the preview and the meter measure: 2 px
narrower for W (602 against 604) and 28 to 29 px wider for the others (311 against 283, 325 against 296).
`measure-hosted.cjs` (the builder's copy that gives the picture as a web address, so that the copied code holds the
picture) reports g.width 0 and every other target 0 apart from the info items, in the full run on the fixed code (R6
`fix/full-hosted/`: info.position 300, info.baselines 34) and in the quick width run (R6 `fix/width-quick-hosted/`).

## 2. Picture links (Google Drive and Dropbox)

The owner's request is quoted at the top: "the tool doesn't host photos, but the user should be able to add logo on it,
find a way. I remember that some tools allow google drive links gor logos". The research is
`reports/email-signature-tool/research/picture-links.md` (2026-12-18); the lead adopted its conclusions, and this section
turns them into one build. In short: the "It is on a website" choice also takes a Google Drive or Dropbox share link and
rewrites its **text** into the picture's own address; links that can never show a picture (OneDrive, SharePoint, Google
Photos share links, iCloud Drive, Box, folders, Google Docs) are refused with a sentence that says what to do; every
other https address is kept exactly as today. "R6/links" is the scratch folder `R6` + `links/`; it holds this section's
prototype (`proto.mjs`, the converter of 2.2 as plain JavaScript; `run.mjs` prints every example and checks idempotence),
`before.mjs` (2.1, through the real core) and `fixture.mjs`, which wrote `picture-links.json`, the table of 2.2 as test
data (75 rows since the review fixes of 2.12: 25 Drive, 8 Dropbox, 30 refused, 12 kept; every typed address is already
in `safeUrl`'s form and every converted one converts to itself). Test data is example data only: made-up Drive ids, `example.com`, `alex_example_com`.

What does not change in section 2: the site's CSP (`site/public/_headers`: `img-src 'self' data: blob:
https://*.paddle.com`, unchanged); `src/` (no route, no proxy: the tool never hosts a picture); `src/config.ts` (no new
limit: the id lengths and link shapes are the providers' patterns and live in the converter); the page never fetches the
visitor's address and never draws it in an `img` (the preview keeps using the local picture the visitor chose, as
today: hosted mode already requires choosing the same file for the width and height); the signature HTML (the same
`IMG` with another `src`; email-safe as before); `pictureKind`, the meter, the look check, SHRINK; every class and CSS
rule; the field's typed value (the page never writes into it); every approved sentence (W-D3 item 5, W-F7, W-I71,
W-I96).

### 2.1 Before

R6/links `before.mjs`, the current `normalizeFields` and `buildSignature`, Gmail, hosted, example links:

| typed in "Address of the picture" | errors / notes | `src` in the copied signature |
|---|---|---|
| `https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456/view?usp=sharing` | none / none | the share link as typed: Drive's viewer page, not a picture |
| `https://www.dropbox.com/scl/fi/abc123def456ghi789jkl/logo-small.png?rlkey=a1b2c3d4e5f6g7h8i9j0k1l2m&st=abcd1234&dl=0` | none / none | as typed (`&amp;` in the attribute): Dropbox's preview page |
| `https://1drv.ms/i/c/0123456789abcdef/EaBcDeFgHiJkLmNoPqRsTuV` | none / none | as typed: a OneDrive page |
| `https://drive.google.com/drive/folders/1ZyXwVuTsRqPoNmLkJiHgFeDcBa9876543?usp=sharing` | none / none | as typed: a folder page |

`normalizeFields` (`signature-core.js` lines 882 to 889) passes any https address through `safeUrl` and uses
`url.href` as the picture's `src`; nothing looks at what the address is. Every such signature copies, the meter counts
it, and every reader sees a broken picture (or an empty box) because the address is a web page, not a picture.

### 2.2 The converter: `pictureLink`

A new pure export of `site/public/assets/js/signature-core.js`, placed after `ourPicture` under a new heading comment
"Picture links (spec-round6.md 2.2)". No DOM, no network, no storage; only `URL`, `URLSearchParams` and regular
expressions without lookbehind (Safari 15: `tests/node/page-scripts-safari15.test.ts`; esbuild's `safari15` target leaves
this code unchanged). R6/links `proto.mjs` is this code block, extracted verbatim, and `run.mjs` and `fixture.mjs` run it;
it is the behaviour, so build it as written:

```js
/** A Google Drive file id: Drive's characters, 20 to 100 of them (older ids have 28 characters, current ones 33, Docs 44). */
const DRIVE_ID = /^[A-Za-z0-9_-]{20,100}$/;
/** A resource key (Drive's 2021 link security update): the same characters, 1 to 100 of them. */
const DRIVE_KEY = /^[A-Za-z0-9_-]{1,100}$/;

/**
 * THE address a Google Drive file becomes in a signature (spec-round6.md 2.2, 2.7). This is the one place to change it
 * after the lead's live tests (research/picture-links.md section 8, T1 to T10): for example to
 * 'https://drive.google.com/thumbnail?id=' + id + '&sz=w1000' (+ '&resourcekey=' + key), or with a size suffix
 * ('=w1000' after the id). Every such form is one pictureLink reads back, so the output stays idempotent; then update
 * the "direct" values of tests/node/fixtures/signature/picture-links.json. Never 'uc?export=view' (broken since 2024).
 * The resource key is kept: PENDING THE LEAD'S LIVE TEST T7.
 */
function driveAddress(id, resourceKey) {
  return 'https://lh3.googleusercontent.com/d/' + id + (resourceKey ? '?resourcekey=' + resourceKey : '');
}

const hostIs = (url, ...names) => names.indexOf(url.hostname) !== -1;
/** The host is `domain` or one of its subdomains. */
const hostUnder = (url, domain) => url.hostname === domain || url.hostname.endsWith('.' + domain);
const refusedLink = (service, reason) => ({ kind: 'refused', service, reason });
/** A Drive file from its id (null when there is none) and the link's resourcekey parameter. */
function driveFile(id, params) {
  if (typeof id !== 'string' || !DRIVE_ID.test(id)) return refusedLink('drive', 'not-file');
  const key = params.get('resourcekey');
  return { kind: 'drive', direct: driveAddress(id, key && DRIVE_KEY.test(key) ? key : '') };
}

/**
 * A picture's https address as safeUrl returns it, read by its text only (spec-round6.md 2.2):
 * - { kind: 'drive', direct }: a Google Drive file link, as driveAddress gives it;
 * - { kind: 'dropbox', direct }: a Dropbox file link, on www.dropbox.com with raw=1, dl removed, every other parameter
 *   kept in its order, no fragment;
 * - { kind: 'refused', service, reason }: a link no mail app can show as a picture. service: 'drive', 'dropbox',
 *   'onedrive', 'sharepoint', 'photos', 'icloud' or 'box'; reason: 'unusable' (the service's share links are pages),
 *   'folder' (a Drive or Dropbox folder) or 'not-file' (a Drive address that names no picture file);
 * - { kind: 'other', direct }: any other address, `direct` the same string, unchanged.
 * Idempotent: pictureLink(r.direct) gives r again for every kind but 'refused'. Nothing is requested.
 */
export function pictureLink(href) {
  const text = href == null ? '' : String(href);
  let url;
  try {
    url = new URL(text);
  } catch {
    return { kind: 'other', direct: text };
  }
  if (url.protocol !== 'https:') return { kind: 'other', direct: text };
  const path = url.pathname;
  const params = url.searchParams;
  // Services whose share links open a page, never the picture (research 3 and 5; iCloud Drive and Box: 2.7).
  if (hostIs(url, '1drv.ms', 'onedrive.live.com') || hostUnder(url, 'onedrive.com')) return refusedLink('onedrive', 'unusable');
  if (hostUnder(url, 'sharepoint.com')) return refusedLink('sharepoint', 'unusable');
  if (hostIs(url, 'photos.app.goo.gl', 'photos.google.com') || (hostIs(url, 'goo.gl') && /^\/photos\//.test(path))) return refusedLink('photos', 'unusable');
  if (hostIs(url, 'www.icloud.com', 'icloud.com') && /^\/iclouddrive\//.test(path)) return refusedLink('icloud', 'unusable');
  if (hostUnder(url, 'box.com') && /^\/s\//.test(path)) return refusedLink('box', 'unusable');
  // Google Drive (research 2.1): an older Workspace prefix /a/<domain> and an account prefix /u/<n> are skipped.
  if (hostIs(url, 'drive.google.com', 'docs.google.com')) {
    const rest = /^(?:\/a\/[^/]+)?(?:\/u\/\d+)?(\/.*)$/.exec(path)[1];
    const docs = url.hostname === 'docs.google.com';
    if (docs && /^\/(?:document|spreadsheets|presentation|forms)(?:\/|$)/.test(rest)) {
      // A Docs, Sheets, Slides or Forms file is not a picture; a chart published as a picture, or a slide exported as one
      // (export/png, export/jpeg, export/svg), is one (kept).
      return /\/(?:pubchart|export\/(?:png|jpeg|svg))$/.test(rest) ? { kind: 'other', direct: text } : refusedLink('drive', 'not-file');
    }
    if (/\/folders(?:\/|$)/.test(rest) || /^\/(?:folderview|embeddedfolderview)\/?$/.test(rest)) return refusedLink('drive', 'folder');
    const file = /^\/file\/(?:u\/\d+\/)?d\/([^/]+)/.exec(rest);
    if (file) return driveFile(file[1], params);
    if (/^\/(?:open|uc|thumbnail)\/?$/.test(rest)) return driveFile(params.get('id'), params);
    // Any other page of drive.google.com names no file; docs.google.com's other addresses (a published drawing ...) are kept.
    return docs ? { kind: 'other', direct: text } : refusedLink('drive', 'not-file');
  }
  if (hostIs(url, 'drive.usercontent.google.com')) return driveFile(params.get('id'), params);
  if (hostIs(url, 'lh3.googleusercontent.com') && /^\/d\//.test(path)) {
    // Already converted, with or without a size suffix (=w600, =w600-h200, =s200); other lh3 paths are kept.
    const found = /^\/d\/([^/=]+)(?:=[^/]*)?\/?$/.exec(path);
    return driveFile(found ? found[1] : null, params);
  }
  // Dropbox (research 4): file links /s/<key>/<name> and /scl/fi/<id>/<name>; folder links /scl/fo/ and /sh/.
  if (hostIs(url, 'www.dropbox.com', 'dropbox.com')) {
    if (/^\/(?:scl\/fo|sh)(?:\/|$)/.test(path)) return refusedLink('dropbox', 'folder');
    if (/^\/(?:s|scl\/fi)\/[^/]+\/[^/]+$/.test(path)) {
      const kept = url.search.slice(1).split('&').filter((pair) => {
        const name = pair.split('=')[0];
        return pair !== '' && name !== 'dl' && name !== 'raw';
      });
      kept.push('raw=1');
      return { kind: 'dropbox', direct: 'https://www.dropbox.com' + path + '?' + kept.join('&') };
    }
  }
  return { kind: 'other', direct: text };
}
```

Hosts are compared with `url.hostname` (the parser lowercases it), exactly or as a subdomain where `hostUnder` says so,
so `drive.google.com.example.com` and a path that contains "drive.google.com" are other addresses (O8, O9). The query of
a Dropbox link is rebuilt from `url.search` as the parser gives it, pair by pair, so `rlkey`, `st`, `e` and anything else
keep their exact text and order; only `dl` and `raw` are taken out, then `raw=1` is added at the end. `driveAddress`
is not exported; `pictureLink` is.

**Every form, one example each** (the ids are those of `picture-links.json`; `ID` = `1AbCdEfGhIjKlMnOpQrStUvWxYz0123456`,
`KEY` = `0-AbCdEfGhIjKlMnOpQrStUv`, `FI` = `https://www.dropbox.com/scl/fi/abc123def456ghi789jkl`, `RL` =
`a1b2c3d4e5f6g7h8i9j0k1l2m`, `LH3` = `https://lh3.googleusercontent.com/d/`):

Google Drive, converted (`kind: 'drive'`):

| ids | typed (one example) | direct |
|---|---|---|
| D1 to D5 | `https://drive.google.com/file/d/ID/view?usp=sharing` (also `usp=drive_link`, `/edit`, `/preview`, nothing after the id) | `LH3` + `ID`, that is `https://lh3.googleusercontent.com/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456` |
| D6 | `https://drive.google.com/file/u/0/d/ID/view` | `LH3` + `ID` |
| D7 | `https://drive.google.com/u/1/file/d/ID/view` | `LH3` + `ID` |
| D8 | `https://drive.google.com/a/example.com/file/d/ID/view?usp=sharing` (older Workspace links) | `LH3` + `ID` |
| D9, D10 | `https://drive.google.com/open?id=ID` (D10: an older 28-character id `0BxAbCdEfGhIjKlMnOpQrStUvWxY`) | `LH3` + the id |
| D11, D12 | `https://drive.google.com/uc?export=view&id=ID` (also `uc?id=ID&export=download`) | `LH3` + `ID` |
| D13 | `https://drive.google.com/u/0/uc?id=ID&export=download` | `LH3` + `ID` |
| D14 | `https://docs.google.com/uc?id=ID` | `LH3` + `ID` |
| D15 | `https://docs.google.com/file/d/ID/edit` | `LH3` + `ID` |
| D16, D17 | `https://drive.usercontent.google.com/download?id=ID&export=view` (also `/u/0/uc?id=ID`) | `LH3` + `ID` |
| D18 | `https://drive.google.com/thumbnail?id=ID&sz=w1000` | `LH3` + `ID` (the `sz` is dropped) |
| D19, D20 | `https://lh3.googleusercontent.com/d/ID=w600-h200` (D19 without the suffix) | `LH3` + `ID` (the suffix is dropped) |
| D21 to D23 | `https://drive.google.com/file/d/ID/view?usp=sharing&resourcekey=KEY` (also on `open?id=`, on `LH3`) | `LH3` + `ID` + `?resourcekey=KEY` |
| D24 | `https://drive.google.com/file/d/ID/view?resourcekey=bad%20key` | `LH3` + `ID` (a key that is not one is left out) |
| D25 | `https://drive.google.com/file/d/ID/view#heading` | `LH3` + `ID` |

Dropbox, converted (`kind: 'dropbox'`):

| id | typed | direct |
|---|---|---|
| X1 | `FI/logo-small.png?rlkey=RL&st=abcd1234&dl=0` | `FI/logo-small.png?rlkey=RL&st=abcd1234&raw=1` |
| X2 | `FI/logo-small.png?rlkey=RL&dl=1` | `FI/logo-small.png?rlkey=RL&raw=1` |
| X3 | `https://dropbox.com/scl/fi/abc123def456ghi789jkl/logo-small.png?rlkey=RL&e=1&dl=0` | `FI/logo-small.png?rlkey=RL&e=1&raw=1` (on `www.`) |
| X4 | `https://www.dropbox.com/s/a1b2c3d4e5f6g7h/logo-small.png?dl=0` | `https://www.dropbox.com/s/a1b2c3d4e5f6g7h/logo-small.png?raw=1` |
| X5 | the same without a query | the same, `?raw=1` |
| X6 | `FI/logo-small.png?raw=1&rlkey=RL` | `FI/logo-small.png?rlkey=RL&raw=1` (raw moves to the end once; stable after) |
| X7 | `FI/Example%20logo.png?rlkey=RL&dl=0#x` | `FI/Example%20logo.png?rlkey=RL&raw=1` (no fragment) |
| X8 | `FI/logo.svg?rlkey=RL&dl=0` | `FI/logo.svg?rlkey=RL&raw=1`, and the W-B76 note as today (its path ends in `.svg`) |

Refused (`kind: 'refused'`; the error and its sentence are in 2.3 and 2.4):

| ids | typed (one example) | service, reason |
|---|---|---|
| R1 to R4 | `https://drive.google.com/drive/folders/1ZyXwVuTsRqPoNmLkJiHgFeDcBa9876543?usp=sharing` (also `/drive/u/0/folders/...`, `folderview?id=`, `embeddedfolderview?id=`) | drive, folder |
| R5 to R8 | `https://docs.google.com/document/d/<44-character id>/edit?usp=sharing` (also `/spreadsheets/`, `/presentation/`, `/forms/`) | drive, not-file |
| R9, R10 | `https://drive.google.com/drive/my-drive`, `https://drive.google.com/` | drive, not-file |
| R11 to R14 | `https://drive.google.com/open?id=abc` (id too short), `uc?export=view` without an id, `drive.usercontent.google.com/download?export=view`, `https://lh3.googleusercontent.com/d/` | drive, not-file |
| R15, R16 | `https://www.dropbox.com/scl/fo/abc123def456ghi789jkl/AbCdEfGhIjKlMnOp?rlkey=RL&dl=0`, `https://www.dropbox.com/sh/a1b2c3d4e5f6g7h/AAAbCdEfGhIjKlMnOp?dl=0` | dropbox, folder |
| R17 to R21 | `https://1drv.ms/i/c/0123456789abcdef/EaBcDeFgHiJkLmNoPqRsTuV` (also `1drv.ms/i/s!...`, `onedrive.live.com/?cid=...`, `onedrive.live.com/embed?...`, `www.onedrive.com/...`) | onedrive, unusable |
| R22, R23 | `https://example.sharepoint.com/:i:/s/Marketing/EaBcDeFgHiJkLmNo?e=AbC123` (also `example-my.sharepoint.com`) | sharepoint, unusable |
| R24 to R26 | `https://photos.app.goo.gl/AbCdEfGhIjKlMnOp1` (also `photos.google.com/share/...`, `goo.gl/photos/...`) | photos, unusable |
| R27 | `https://www.icloud.com/iclouddrive/0aBcDeFgHiJkLmNoPqRsTuVwX#logo` | icloud, unusable |
| R28, R29 | `https://app.box.com/s/abcdefghijklmnopqrstuvwxyz012345` (also `example.app.box.com/s/...`) | box, unusable |
| R30 | `https://docs.google.com/presentation/d/<44-character id>/export/pdf` (a Slides file exported as a PDF, not a picture; 2.12) | drive, not-file |

Kept exactly as today (`kind: 'other'`, `direct` is the typed address):

| id | typed | why it is kept |
|---|---|---|
| O1 | `https://example.com/logo-128.png` | any other address (the lead's rule) |
| O2 | `https://docs.google.com/spreadsheets/d/e/2PACX-1vAbCdEf/pubchart?oid=123456789&format=image` | a Sheets chart published as a picture is a picture |
| O3 | `https://docs.google.com/drawings/d/e/2PACX-1vAbCdEf/pub?w=480&h=160` | a published Google Drawing is a picture |
| O4 | `https://lh3.googleusercontent.com/pw/AP1GczAbCdEf=w600-h315-no` | a Google Photos picture's own address (research 3), not a share link |
| O5 | `https://www.dropbox.com/home/Logos?preview=logo-small.png` | not a share link; kept by the lead's rule (open question 5) |
| O6 | `https://dl.dropboxusercontent.com/scl/fi/abc123def456ghi789jkl/logo-small.png?rlkey=RL` | Dropbox's content host, already direct (research 4, forum-report) |
| O7 | `https://app.box.com/shared/static/abcdefghijklmnopqrstuvwxyz012345.png` | Box's direct link form |
| O8, O9 | `https://www.example.com/drive.google.com/file/d/ID/view`, `https://drive.google.com.example.com/file/d/ID/view` | not Google's hosts |
| O10 to O12 | `https://docs.google.com/presentation/d/<44-character id>/export/png?id=<the same id>&pageid=p` (also `/export/jpeg?pageid=g1`, `/export/svg?pageid=p`) | a Google Slides slide exported as a picture is a picture, like O2 (review finding LC-1, 2.12) |

**Idempotence.** For every row of kind drive, dropbox or other, `pictureLink(r.direct)` equals `r` (checked by `run.mjs`
and `fixture.mjs` on all 45 such rows, and by `run.mjs` again with `driveAddress` switched to the thumbnail form and
to the lh3 form with `=w1000`: still 0 failures). Why it holds: `LH3` + id (+ `?resourcekey=`) is form D19/D23, which
gives the same id and key; a thumbnail address is D18 with `resourcekey` read from the query; a Dropbox output is on
`www.dropbox.com` with the same file path, its kept pairs in the same order and `raw=1` last, which the rule rebuilds
unchanged; an other address is returned as it came.

### 2.3 `normalizeFields`

The hosted branch (lines 882 to 889, from `if (delivery === 'hosted') {` to the line before `} else if (delivery ===
'inline'`, which stays) becomes:

```js
    if (delivery === 'hosted') {
      const url = cleanText(picture.url);
      if (url === '') fail('image_url', 'required');
      else {
        const href = safeUrl(url, { https: true }, limits);
        if (!href) fail('image_url', safeUrl(url, { https: false }, limits) ? 'needs-https' : 'bad-url');
        else {
          // A Google Drive or Dropbox share link becomes the picture's own address; a link that can never show a picture
          // is refused; any other address is used as it is (spec-round6.md 2.2, 2.3).
          const link = pictureLink(href);
          if (link.kind === 'refused') errors.push({ field: 'image_url', code: `link-${link.reason}`, service: link.service });
          else if (link.direct.length > limits.maxUrlChars) fail('image_url', 'too-long');
          else {
            src = link.direct;
            if (/\.(?:svg|webp|avif)$/i.test(new URL(src).pathname)) notes.push({ field: 'image_url', code: 'image-address-type' });
          }
        }
      }
    } else if (delivery === 'inline' /* ... unchanged */
```

So: an http Drive link still gets `needs-https` (W-B14) and a link without `https://` still gets `bad-url`, as today
(`withScheme` is still not applied); a refused link gets one of three new error codes, `link-unusable`, `link-folder`,
`link-not-file`, with the `service` beside the code; its `src` stays null, so the signature holds the marker as it
does today for a refused address, and the copy and download buttons stay off (`renderActions`' `hostedMissing`,
W-B70 in the status line, unchanged). For kind other, `src` is `href`, byte for byte today's value. The `too-long`
branch can only be reached by a Dropbox link within 10 characters of `maxUrlChars` (2,000): the rewrite adds at most
`www.` and `?raw=1`. `data.image` keeps its shape (`{ src, width, height, alt, linkHref }`): the page reads the service
back from `src` (2.4), so no stored expectation of `data.image` changes.

The file's header comment gets one sentence for round 6 part 2 (`pictureLink`: a Drive or Dropbox share link becomes the
picture's own address, by its text only; nothing is requested), and line 18 ("every link address has passed safeUrl,
emailAddress or telHref first") adds "and a picture's address pictureLink".

### 2.4 The page

**Page file** (`site/pages/tools/email-signature-generator.html`), text only plus one empty container, no class or
style added:

- Option `hosted` (line 204): the `span` holds W-B61 (changed).
- The hosted explanation (line 214): W-B62 (changed).
- The field (line 215): the hint `#sig-h-image_url` holds W-B62b (changed); the input's `aria-describedby` becomes
  `"sig-h-image_url sig-image-link"`.
- Right after that field's `</div>`, still inside `<div class="stack" data-delivery="hosted" hidden>`, a new empty
  container, the same element and class as `#sig-colour-note`: `<div class="stack" id="sig-image-link" hidden></div>`.
  The field's error and note slots stay inside `.field` (they are appended there by `slot()`), so the order under the
  input is: hint, error, W-B76 note, then this container.
- "What it does not do", first item: W-D3 (changed), item 1. The privacy text: W-D5 (changed), one sentence. The
  trademark line after the list: W-D8 (changed).

**`site/public/assets/js/signature.js`:**

- Constants next to `DELIVERY_WORD`:

```js
/** The service names of W-B96, by the service pictureLink names (spec-round6.md 2.4). */
const SERVICE_WORD = { drive: 0, dropbox: 1, onedrive: 2, sharepoint: 3, photos: 4, icloud: 5, box: 6 };
/** The warnings under a converted picture link, in order: sharing, (Drive) not documented, deleting, the small picture. */
const LINK_WARNINGS = { drive: ['W-B86', 'W-B88', 'W-B89', 'W-B90'], dropbox: ['W-B87', 'W-B89', 'W-B90'] };
```

- `ui.imageLink: $('sig-image-link')`; `state` gains `linkNote: ''`; in `start`, `const serviceName = (service) =>
  part('W-B96', SERVICE_WORD[service]);`.
- `errorText` gains three cases: `case 'link-unusable': return message('W-B93', { service: serviceName(error.service) });`,
  `case 'link-folder': return message('W-B94', { service: serviceName(error.service) });`, `case 'link-not-file': return
  message('W-B95');`. They show like every field error (`p.field-error` in the field, after blur or change).
- A new `renderPictureLink(norm)`, called in `update` right after `renderFieldMessages(norm, kind)`:

```js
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
```

- The header comment: after "there is no request in this file", one sentence: the one link the page writes from what was
  typed is "Open the picture address" under a converted Google Drive or Dropbox address (spec-round6.md 2.4); the visitor
  opens it, in a new tab, with `rel="noopener noreferrer"`; the page itself never loads it.

**What shows when** (BUILD, a picture chosen, "It is on a website ..." chosen):

| the address typed | under the field | `#sig-image-link` | copy and download buttons |
|---|---|---|---|
| empty | as today (W-B70 in the status line) | hidden, empty | off |
| a Drive file link (D1 to D25) | hint only | shown: (1) W-B85 with "Google Drive" and the converted address in a `code`; (2) W-B86 W-B88 W-B89 W-B90 as one paragraph; (3) the link W-B91 then W-B92 | on |
| a Dropbox file link (X1 to X8) | hint; X8 also the W-B76 note | shown: W-B85 with "Dropbox"; W-B87 W-B89 W-B90; the link | on |
| a refused link (R1 to R30) | after blur or change: W-B93 (unusable), W-B94 (folder) or W-B95 (not-file) as the field's error | hidden, empty | off, W-B70 in the status line |
| any other https address | as today | hidden, empty | on, as today |
| http, or no scheme | W-B14 for both (as today) | hidden, empty | off |
| the choice changed to "I add it in my mail app" | the hosted block is hidden (as today) | emptied and hidden (no `src`) | as today |

The note's three paragraphs are `p.hint` in a `div.stack`, like `#sig-colour-note`; the address is a `code` element, so
it is selectable and wraps on a phone (site.css already gives inline `code` `overflow-wrap: anywhere`, line 248); the
link is a plain `a` (the site's link style). The link's `href` is always the converted https address, never the typed
one. Nothing is announced (the note is in reading order after the field and is part of the field's description).

### 2.5 Which outputs use the converted address

All of them come from `state.html = buildSignature(norm.data, ...)`, whose `image.src` is the converted address:

| output | address |
|---|---|
| Copy (rendered), Copy the HTML, the .htm download, the HTML in `#sig-source-code` | the converted address; in the HTML attribute `&` is `&amp;` (`escapeAttr`, as today), for example `src="https://www.dropbox.com/scl/fi/abc123def456ghi789jkl/logo-small.png?rlkey=a1b2c3d4e5f6g7h8i9j0k1l2m&amp;st=abcd1234&amp;raw=1"` |
| the note's `code` and the link's `href` | the converted address, plain text |
| the plain-text version | no picture, as today |
| the preview | the local picture (`blob:`), as today |
| the meter | unchanged: `pictureKind('hosted', ...)`, W-M7b ("This page cannot check which file is at your address") |
| the field | the typed text, never rewritten |

### 2.6 Wording

Drafted in `wording.md`, "Round 6", sub-part "Round 6 part 2: picture links", **NOT APPROVED**, with **VERIFY AT
SOURCE** on every claim about Google, Dropbox or Microsoft (the full table, with sources, is there):

| id | where | draft |
|---|---|---|
| W-B61 (changed) | option "hosted" | It is on a website, in Google Drive or in Dropbox |
| W-B62 (changed) | hosted explanation, first sentence (the rest unchanged) | Put the small picture on a website you control, in Google Drive or in Dropbox, and paste its address here. |
| W-B62b (changed) | field hint, one sentence added before the last | For a picture in Google Drive or Dropbox, paste its share link. |
| W-B85 | note, line 1, then the address in `code` | Recognised as a {service} link. The signature uses this address for the picture: |
| W-B86 | note, Drive | In Google Drive, share the file with "Anyone with the link". |
| W-B87 | note, Dropbox | In Dropbox, set the link so that anyone who has it can see the file. |
| W-B88 | note, Drive | Google does not document this address for pictures in emails, so it may stop working without notice. |
| W-B89 | note, both | If you delete the file or stop sharing it, the picture can stop showing, also in emails you have already sent. (changed in the review fixes, 2.12; the build's draft said "the picture stops showing") |
| W-B90 | note, both | Upload the small picture from "Download the small picture" above, not your original file. |
| W-B91 | note, the link's words | Open the picture address |
| W-B92 | note, after the link (one sentence with W-B91) | and check it in a private window: if you see the picture there, anyone with the address can see it. |
| W-B93 | error, OneDrive, SharePoint, Google Photos, iCloud Drive, Box | Mail apps cannot show pictures from {service} share links. Put the picture on your website, in Google Drive or in Dropbox, and paste its address here. |
| W-B94 | error, a Drive or Dropbox folder | This is a {service} folder link. Open the picture itself in {service} and copy its link. |
| W-B95 | error, a Drive address that names no picture file | This link does not lead to a picture file in Google Drive. Open the picture itself in Google Drive and copy its link. |
| W-B96 | {service} names, by SERVICE_WORD | Google Drive / Dropbox / OneDrive / SharePoint / Google Photos / iCloud Drive / Box |
| W-D3 (changed), item 1 | "What it does not do" | It does not host your picture. You add it in your mail app, or you give the address of a picture on your own website, in Google Drive or in Dropbox. |
| W-D5 (changed), one sentence | privacy text | It leaves the page only when you copy or download it yourself, or open the picture address the page shows you. |
| W-D8 (changed) | trademark line | adds Google Drive, Google Photos, Dropbox, OneDrive, SharePoint, iCloud Drive and Box |
| W-G13 (changed, review fixes, 2.12) | install guide, Thunderbird, the note | A picture that is linked from a website stays a link unless you changed Thunderbird's settings. A picture inside the signature's code is sent by Thunderbird as an attachment in every message. ("your website" became "a website": a Drive or Dropbox address is not the visitor's own site) |

The ids W-B85 to W-B96 are new (W-B84 was the last one used; none of these was used or retired before). Unchanged and still
true: W-B63 (the label: share links start with https://), W-B14, W-B70 (also for a refused link: the error under the
field says why), W-B76, W-M7b, W-M12 and W-M12b ("a picture from a website": Google's and Dropbox's servers are
websites), W-F1 (the page sends nothing; only the visitor opens the link), W-P2. W-G13 said "your website" and changed in
the review fixes (2.12).

### 2.7 Decisions and what is pending

- **The Drive output form: `https://lh3.googleusercontent.com/d/ID`, PENDING THE LEAD'S LIVE TEST** (research section 8,
  T1 to T10; neither lh3 nor thumbnail is documented by Google). A switch to the thumbnail form, or a size suffix, is the
  one line of `driveAddress` plus the `direct` values of the fixture (2.8); idempotence holds for both (2.2). Never
  `uc?export=view`.
- **The resource key: kept, as `?resourcekey=KEY` after the lh3 address, PENDING THE LEAD'S LIVE TEST T7.** Why this is
  the least surprising: the visitor's link carries the key because Drive asks for it for that file (the 2021 link
  security update), so dropping it could break exactly those files, while a key the server ignores costs nothing. A key
  that is not 1 to 100 of Drive's characters is left out rather than refusing the link.
- **No check that loads the address** (owner decision, recorded here as the proposal): the page cannot tell whether the
  file is shared without a request, and a request from the visitor's browser would carry their Google or Dropbox cookies
  and could show a private file as working (research 9). The proposal is the manual check of W-B91 and W-B92: open the
  address in a private window. The CSP stays as it is.
- **iCloud Drive and Box are refused, by the form of their links** (not in the research; inferred, VERIFY AT SOURCE in
  W-B93): an iCloud Drive share link `www.icloud.com/iclouddrive/<token>#<name>` carries the file's name in the fragment,
  which a browser never sends to a server, so the address is the iCloud web page that reads it, not a file; Box's
  `/s/<token>` links open Box's preview page, and Box's own direct form is a different path (`/shared/static/`, kept as
  O7). Without them, those links would be kept and every reader would see a broken picture.
- **Kept on purpose (other):** a published Sheets chart or Drawing (O2, O3: pictures); a Google Slides slide exported
  as a picture, `/export/png`, `/export/jpeg` or `/export/svg` (O10 to O12, review fixes 2.12; the same presentation's
  other exports, such as `/export/pdf`, stay refused: R30); a Google Photos picture address (O4);
  `dl.dropboxusercontent.com` (O6); Dropbox pages that are not share links (O5, open question 5); Box's direct links (O7).
- **Not in this part:** SHRINK does not rewrite the picture addresses of a pasted signature (a Drive `uc?export=view`
  picture there stays as it is); no size suffix; no note for a Drive file whose type the page cannot see (a Drive
  address has no file name, so W-B76 cannot fire for an SVG or WebP in Drive).
- **Before production:** GO-LIVE.md section 22, the manual checks table, gets check 18 (2.10, step 4): the research's
  tests T1 to T19 decide the output form, the resource key and the VERIFY AT SOURCE marks of W-B61, W-B62, W-B62b, W-D3
  item 1, W-B86 to W-B89, W-B92 to W-B95 (W-B61 and W-D3 item 1 added in the review fixes, 2.12).

### 2.8 Tests

Add (each fails on the current code: no `pictureLink` export, no conversion, no note, no new message):

- `tests/node/fixtures/signature/picture-links.json`: a copy of R6/links `picture-links.json` (71 rows, 75 after the
  review fixes of 2.12, `{ form, typed, kind, direct }` or `{ form, typed, kind: 'refused', service, reason }`), checked
  row by row against the tables of 2.2 before it is committed.
- `tests/node/signature-core.test.ts`, new `describe('round 6: picture links (spec-round6.md 2)')`:
  - every fixture row: `core.pictureLink(typed)` equals `{ kind, direct }` or `{ kind: 'refused', service, reason }`;
    every row of kind other has `direct === typed`;
  - idempotence: for every row that is not refused, `core.pictureLink(direct)` deep-equals the row's result;
  - the function is total and pure: `null`, `undefined`, `''`, `'not an address'`, `'http://drive.google.com/file/d/' +
    ID + '/view'`, `'data:image/png;base64,AAAA'` give `{ kind: 'other', direct: <the input as a string, '' for null and
    undefined> }`; the same input twice gives equal results; `globalThis.fetch` (a `vi.fn`) is never called;
  - every converted `direct` passes `core.safeUrl(direct, { https: true }, limits)` unchanged;
  - `normalizeFields` (hosted, Gmail, website example.com): D1 gives `data.image.src` = `LH3` + `ID`, no error, no note;
    X1 gives X1's `direct`; X8 gives its `direct` and the `image-address-type` note; R17 gives errors `[{ field:
    'image_url', code: 'link-unusable', service: 'onedrive' }]` and `src` null; R1 `link-folder` with `drive`; R15
    `link-folder` with `dropbox`; R5 and R9 `link-not-file` with `drive`; R27 and R28 `link-unusable` with `icloud` and
    `box`; O1 gives exactly today's `src`; D1 with `http://` instead of `https://` still gives `needs-https`, and D1
    without its scheme `bad-url`; `https://dropbox.com/s/a1b2c3d4e5f6g7h/` + a name padded to 1,995 characters in all (no
    `www.`, no query) gives `too-long` (its converted form has 2,005);
  - `buildSignature` and `htmDocument` of D1's and X1's normalized data: the `img` `src` is the converted address (`&`
    as `&amp;`), and neither holds `drive.google.com/file`, `dl=0` or `usp=sharing`; for R17 the signature holds the
    marker and no `img` from 1drv.ms; `buildPlainText` is the same as with O1's address;
  - the stored fixtures of `tests/node/fixtures/signature/core/` stay byte for byte (none has a Drive or Dropbox address).
- `tests/node/signature-page.test.ts`, new `describe('round 6: picture links (spec-round6.md 2.4)')`:
  - a Drive link (D1): after `pickPicture`, `choose('image_delivery', 'hosted')` and `set('image_url', D1)`,
    `#sig-image-link` is shown with three `p.hint`; the first's text is `say('W-B85', { service: 'Google Drive' }) + ' '
    + direct` and its `code`'s text is `direct`; the second's is W-B86, W-B88, W-B89, W-B90 joined with spaces; the
    third's is W-B91 + ' ' + W-B92 and its `a` has `href` = `direct`, `target` `_blank`, `rel` `noopener noreferrer`;
    `#sig-source-code` holds `src="` + `direct` + `"` and not the typed link; the copy buttons are on; the field's value is
    still D1; Copy the HTML hands the fake clipboard that HTML; the .htm download holds it;
  - a Dropbox link (X1): "Dropbox" in the first line, `code` = X1's `direct`; the second paragraph is W-B87, W-B89,
    W-B90 (no W-B86, no W-B88); the source code holds X1's `direct` with `&amp;`;
  - refused: R17, after blur, `#sig-error-image_url` is W-B93 with "OneDrive"; R1 W-B94 with "Google Drive"; R15 W-B94
    with "Dropbox"; R5 W-B95; each time `#sig-image-link` is hidden and empty, the copy buttons are off and the status
    line is W-B70;
  - O1: `#sig-image-link` hidden and empty, the source code as today;
  - back to "I add it in my mail app": `#sig-image-link` hidden and empty;
  - typing in another field leaves the note's nodes as they were (the same first `p`): it is not built again while the
    address is the same;
  - the page loads nothing from the address: no `img` in the page document has an `http(s)` `src` outside this site, and
    the fake page's stubbed fetch is not called;
  - the page file: W-B61, W-B62, W-B62b, W-D3 item 1, the changed W-D5 sentence and W-D8 verbatim (as the round 3 to 5
    checks do), `<div class="stack" id="sig-image-link" hidden></div>` right after the image_url field, and the input's
    `aria-describedby="sig-h-image_url sig-image-link"`;
  - a `ROUND6B` table (beside `ROUND6`): W-B85 to W-B96 verbatim from `wording.md`, equal to `messages.MESSAGES`.
- `tests/node/signature-messages.test.ts`: W-B93 and W-B94 filled with each of the seven names of W-B96 read as
  sentences ("Mail apps cannot show pictures from iCloud Drive share links."); W-B96 has exactly seven parts. Its other
  tests (no literal numbers, no boasting, every id used) run unchanged and must pass: none of the drafts holds a digit or
  "best".
- `tests/node/page-scripts-safari15.test.ts`: no change; it must pass (the converter uses nothing newer than Safari 15).

Change: wherever an existing page or core test sets `image_url` it uses example.com addresses (O1's kind), which keep
their behaviour; no existing expectation changes. If the builder finds one that does, it is reported, not edited to fit.

### 2.9 Scratch checks (R6/links, outside the repository)

Chromium and Playwright are global (`NODE_PATH=$(npm root -g)`); nothing is added to the repository. The dev server:
`SITE_FEATURES=previews,signature npm run build:site`, then `NODE_USE_ENV_PROXY=1 WRANGLER_SEND_METRICS=false npm run
dev` in the background (port 8787), stopped by its own pid at the end. A new `links.cjs`, writing `links-results.json`
and screenshots in `R6/links/shots/`:

1. For D1, D21, X1, X4, X8, R1, R5, R15, R17, R27 and O1 (from `picture-links.json`): BUILD, Gmail, the picture
   `R6/test-picture.png`, "It is on a website ...", type the address, blur. Record the error text, the note's three
   paragraphs, the `code` text, the link's `href`, `target` and `rel`, the buttons' `disabled`, the image tag in
   `#sig-source-code`, and the field's value. Expected: as 2.4 and 2.5.
2. Network: every request the page makes from load to the end (`page.on('request')`) goes to the dev server; none to
   `*.google.com`, `*.googleusercontent.com`, `*.dropbox.com`, `*.dropboxusercontent.com`, `1drv.ms`, `*.live.com`,
   `*.sharepoint.com`, `*.icloud.com`, `*.box.com`; no CSP violation in the console. **The check never clicks "Open the
   picture address"** (that would load Google's or Dropbox's page).
3. CSP: the page's `Content-Security-Policy` header holds `img-src 'self' data: blob: https://*.paddle.com`, and `git
   diff d5701b7 -- site/public/_headers src/` is empty.
4. Copy and download: with clipboard permissions, "Copy the HTML" for D1 and X1; `navigator.clipboard.readText()` holds
   the converted `src` (`&amp;` for X1); the .htm download (Playwright's download event) holds the same.
5. Layout: desktop 1280 and iPhone 13 (390 px): with X7's link (the longest example) the page does not scroll sideways
   (`documentElement.scrollWidth <= innerWidth`) and the `code` stays inside the field's column; Tab from the field reaches
   the link. Screenshots of the hosted block for D1, X1 and R17, light, desktop and phone, for the lead.
6. Regression of "any other address", in R6: `NODE_PATH=$(npm root -g) OUT=<R6>/links/hosted-quick WIDTHONLY=1 QUICK=1
   node measure-hosted.cjs` (it types `https://example.com/me.png`) reports g.width 0, as in 1.7.

### 2.10 Work order (one builder)

Read first: this section; `research/picture-links.md` sections 1, 2.1, 4, 5 and 9; `signature-core.js` lines 300 to 345
and 556 to 640 and 860 to 900; `signature.js` lines 380 to 480, 540 to 560, 690 to 710, 850 to 1010; the page file lines
195 to 225 and 548 to 600; the tests named in 2.8.

1. `export TMPDIR=/tmp/claude-0/-home-user-My-Coding-Projects/70f133a4-117f-556d-9972-d1c5365e2e92/scratchpad/t/r6b-build`
   (mkdir -p) in every shell; work in `linktocard/`.
2. Core: `pictureLink` (2.2) and the hosted branch (2.3) in `signature-core.js`; the fixture and the core tests of 2.8.
   Run `npx vitest run -c vitest.node.config.ts tests/node/signature-core.test.ts tests/node/signature-alignment.test.ts
   tests/node/signature-invariants.test.ts tests/node/page-scripts-safari15.test.ts`. Commit: "Email signature tool,
   round 6 part 2, core: Google Drive and Dropbox share links become picture addresses, links that cannot show a picture
   are refused (spec-round6.md 2.2, 2.3)".
3. Page: the page file (2.4), MESSAGES W-B85 to W-B96 in `signature-messages.js`, verbatim from `wording.md` "Round 6
   part 2" (BUILD's field messages group; W-B96 with the other " / " lists), `signature.js` (2.4); the page and message
   tests of 2.8. Run `npx vitest run -c vitest.node.config.ts tests/node/signature-page.test.ts
   tests/node/signature-messages.test.ts tests/node/page-scripts-safari15.test.ts`, then `npm run typecheck`.
4. GO-LIVE.md section 22, the manual checks table: add row 18, "18. Picture links (Google Drive, Dropbox) | the Drive
   output form and the resource key (`driveAddress`), W-B61, W-B62, W-B62b, W-D3 item 1, W-B86 to W-B89, W-B92 to
   W-B95; research `reports/email-signature-tool/research/picture-links.md` section 8, tests T1 to T19 | none
   (`driveAddress` in `signature-core.js`)" (W-B61 and W-D3 item 1 added in the review fixes, 2.12). Nothing else in
   GO-LIVE.md or README.md changes (the lead records staging).
5. Chromium: the checks of 2.9 (dev server as there; stop it by its pid).
6. Full suite once: `npm test`. Commit: "Email signature tool, round 6 part 2, page: the note under a converted picture
   link, the three refusals, the changed hosted sentences (spec-round6.md 2.4 to 2.6)".
7. Leave `site/dist` with the production build: `rm -rf site/dist`, then `SITE_FEATURES=previews,localpdf,apidocs,whop,
   linkcards,charts,integrations,pdf,batch,toolkit,email,ai,office SITE_PDF=on SITE_AI_INDEX=on SITE_WEB_RISK=off
   SITE_AI_FREE_PREVIEWS=off npm run build:site` (64 pages).

Owner rules that bind the builder are those of 1.6, and: the page never fetches or draws the visitor's address (no
`fetch`, no `img`, no server route, no proxy); no CSP change; no hosting; new text only from `wording.md` by id; no new
class, colour, font or layout style; no new npm dependency and no headless-browser package in the repository; test data
example only (made-up Drive ids, `example.com`, 555 numbers). Report: the commits, the tests run and their results, the
`links-results.json` summary, the screenshots' paths, and anything in this section that turned out wrong.

### 2.11 Open questions for the lead

1. The Drive output form (`LH3` + id) and the resource key (kept as `?resourcekey=`) wait for the live tests (research
   section 8, T1 to T10 and T7). A switch is the one line of `driveAddress` plus the fixture's `direct` values.
2. W-B92 says "anyone with the address can see it" instead of the brief's "your recipients will too": readers' mail apps
   and mail services that fetch pictures through their own servers were not tested with these addresses, and one forum
   reports a service that cannot load Drive pictures (research 2.3). Accept, or take the brief's wording?
3. W-B89 names deleting and unsharing but not moving: moving a Drive file to another folder keeps its address (inferred),
   and deleting covers the bin. Add "move" anyway?
4. Besides the option label and the field hint, four page sentences change so the page stays true: W-B62 (its first
   sentence said "a website you control"), W-D3 item 1 ("a picture on your own website"), W-D5 (the privacy text said
   what you type leaves the page only when you copy or download it; the new link opens the converted address) and W-D8
   (seven more product names). Keep all four?
5. Dropbox addresses that are not share links (`/home/...`, `/preview/...`, O5) and Dropbox's temporary redirect target
   (`uc....dl.dropboxusercontent.com/cd/0/inline/...`) stay as typed, by the rule that every other https address keeps
   today's behaviour, so they still give a broken picture. Refuse them (W-B95 would then take `{service}`)?
6. iCloud Drive and Box links are refused on the form of their links, without a source (2.7). Keep, or leave them as
   other addresses?
7. `open?id=`, `uc?id=` and `drive.usercontent.google.com` links cannot tell a file from a folder by their text; a folder
   id there is converted, and only the private-window check shows that it fails. Acceptable?
8. For a refused link the status line under the buttons stays W-B70 ("Paste the picture's https address to switch on
   the copy buttons, or choose another way to add the picture."), with the reason in the field's error. Enough, or a
   sentence of its own?
9. A Drive address carries no file name, so W-B76 (SVG, WebP or AVIF) cannot warn for a Drive file, and whether lh3
   re-encodes a PNG (T3) is unknown. A sentence for Drive pictures, after T3?
10. SHRINK keeps a pasted signature's Drive or Dropbox picture addresses as they are (for example the broken
    `uc?export=view`). A later round could flag or convert them with `pictureLink`.
11. The builder adds check 18 to GO-LIVE.md section 22 (2.10, step 4). Edit GO-LIVE in this round, or leave it to the
    lead's staging record?
12. W-B89 now says the picture "can stop showing" (review fixes, 2.12), where the brief and the research say deleting or
    unsharing "breaks the picture in every email already sent": the same screen says that some mail apps copy the
    picture into each email (W-B62, W-M12), and those emails keep their copy. Keep the hedge, or another wording such as
    "the picture stops showing in mail apps that keep the link, also in emails you have already sent"?
13. On docs.google.com the converter refuses every Docs, Sheets, Slides or Forms address except the forms it knows are
    pictures (`pubchart`, and since the review fixes a slide's `/export/png`, `/export/jpeg`, `/export/svg`). Another
    picture form of those files that nobody listed would get W-B95, which would then be untrue for it. The reverse rule
    (refuse only the known page forms: `/edit`, `/view`, `/preview`, `/pub`, `/viewform` and the bare `/d/<id>`; keep
    every other address as today) is a larger change and was not made. Keep the list, or switch to the reverse rule?
    (`/export/svg` is kept on Slides' list of picture exports as we know it, not checked at the source: keeping it is
    today's behaviour, so a wrong guess costs nothing.)

### 2.12 Review fixes (after the build commit `905f6f6`)

A review of the part 2 build found four defects, each reproduced by the reviewer and again by the fixer before the fix
(R6/links `review-converter/` and `review-page/` hold the reviewer's scripts; the fixer's copy of `words.cjs`, pointed at
the dev server on port 8787, is R6/links `fix/words.cjs`, its outputs `fix/words-before.json` and `fix/words-after.json`;
the fixer's page check of LC-1 is `fix/slides.cjs`, output `fix/slides-after.json`: O10 and O11 give no error, no note,
the copy buttons on and the typed address in the `img`; R30 and R7 give W-B95; no request leaves the dev server).
The sections above are updated in place; R6/links `proto.mjs` and `fixture.mjs` carry the same change (their state at
`905f6f6` is kept as `proto-905f6f6.mjs` and `fixture-905f6f6.mjs`), and `fixture.mjs` writes the committed fixture byte
for byte. What each fix changed:

| id | what was wrong (before) | after |
|---|---|---|
| LC-1 | A Google Slides slide exported as a picture (`docs.google.com/presentation/d/ID/export/png?pageid=p`, also `/export/jpeg`) was refused with W-B95 ("This link does not lead to a picture file"), `src` null, the copy buttons off; at `d5701b7` it went into the signature as typed. | Kept as an other address, as typed, like the published Sheets chart (O2): the Docs rule keeps `/pubchart` and `/export/png`, `/export/jpeg`, `/export/svg`. Fixture rows O10 to O12 (kept) and R30 (the same presentation's `/export/pdf`: still refused, not a picture); 75 rows. |
| R6B-PW1 | W-B89 said the picture "stops showing, also in emails you have already sent", while W-B62 on the same screen says some mail apps copy the picture into each email and W-M12 says we have not confirmed which mail apps do: in those, sent emails keep their copy. | W-B89 (changed, a draft, NOT APPROVED): "If you delete the file or stop sharing it, the picture can stop showing, also in emails you have already sent." The lead's call stays open (2.11, question 12). |
| R6B-PW2 | W-G13, the Thunderbird guide's note, said "A picture that is linked from your website", also when the picture's address is a Google Drive or Dropbox address; 2.6 listed W-G13 as unchanged and true. | W-G13 (changed, a draft, NOT APPROVED): "linked from a website", like W-M12b's "a picture from a website"; the rest of the sentence is unchanged. |
| R6B-PW3 | GO-LIVE.md check 18 (and 2.7, 2.10 step 4) named W-B62, W-B62b, W-B86 to W-B89, W-B92 to W-B95, but not W-B61 and W-D3 item 1, which wording.md marks VERIFY AT SOURCE on the same fact (the live tests T1 to T19). | Check 18, 2.7 and 2.10 step 4 name W-B61 and W-D3 item 1 too. |

Tests (each failed on `905f6f6` before its fix): `signature-core.test.ts` ("round 6: picture links"): the fixture's 75
rows and counts (25, 8, 30, 12), O2 and O10 to O12 kept by `normalizeFields` with no error and no note, R30
`link-not-file`; `signature-page.test.ts`: ROUND6B's W-B89, a new test "W-G13 (changed)" (the Thunderbird note for
every delivery, no "your website"), the start of W-G13 in the test "guideFor: the general steps ...", and a new test
that GO-LIVE.md's row 18 names every sentence of this part marked VERIFY AT SOURCE (W-B61, W-B62, W-B62b, W-D3 item 1,
W-B86 to W-B89, W-B92 to W-B95; ranges such as "W-B86 to W-B89" count as their ids).

### 2.13 Release (2026-12-18)

On 2026-12-18 at 12:54 UTC, after looking at the tool on staging (`d7e595e0`), the owner wrote: "Everything looks ok,
deploy it". Before that, the owner's main chat had told the owner it would take the round 6 decisions' defaults
(2.11, the approval page's step 18), except decision 5, where the tool refuses Dropbox addresses that are not share
links. The release carries that out; nothing else in this section changes.

- **The rule** (`pictureLink`): on `www.dropbox.com` and `dropbox.com`, a path that is neither a folder link (`/scl/fo/`,
  `/sh/`) nor a file link (`/s/<key>/<name>`, `/scl/fi/<id>/<name>`) and does not start with `/s/` or `/scl/fi/` is
  refused (`/home/...`, `/preview/...`, `/work/...`, the bare site); so is every address on
  `uc<letters and digits>.dl.dropboxusercontent.com`, the short-lived address a `raw=1` or `dl=1` link redirects to
  (`/cd/0/inline/...`, `/cd/0/get/...`: a new host and token on every request, research/picture-links-live.md section
  3). Refused as `{ kind: 'refused', service: 'dropbox', reason: 'not-share' }`; `normalizeFields` gives the error
  `link-not-share` with `service: 'dropbox'`; the page shows W-B97 under the field (`wording.md`, "Round 6 part 2"),
  and, as for every refused link, the copy buttons stay off with W-B70 in the status line. As decision 5 is worded, a
  path under `/s/` or `/scl/fi/` that is not a whole file link (`/s/<key>` with no name) is not refused and stays as
  typed, as before.
- **Kept as typed, unchanged:** `dl.dropboxusercontent.com/scl/fi/ID/name?rlkey=KEY` (O6) and
  `dl.dropboxusercontent.com/s/...` (O13, new), which served the picture directly in the live tests; `dl.dropbox.com`;
  every address that is not Dropbox's.
- **Fixture** (`picture-links.json`, 80 rows: 25 Drive, 8 Dropbox, 35 refused, 12 kept): O5 (`/home/`, kept until
  now) is R31; R32 `/preview/`, R33 `/work/` without `www.`, R34 `uc....dl.dropboxusercontent.com/cd/0/inline/`, R35
  `/cd/0/get/` are new, as is O13. The ids of 2.2's tables are otherwise unchanged; O5 there is R31 now.
- **Tests** (each failed on `435849e`): `signature-core.test.ts`, the fixture's rows and counts and "round 6 decision 5"
  (R31 to R35 refused with `link-not-share`, the marker in the signature, O6 and O13 kept, other paths of the website
  refused, `dl.dropbox.com` and look-alike hosts kept); `signature-page.test.ts`, "round 6 decision 5" (W-B97 as the
  field's error, no note, the copy buttons off, W-B70, O6 and O13 kept with the buttons on) and "W-B97 is its
  wording.md text", and check 18 names W-B97; `signature-messages.test.ts`, W-B97 holds no digit and does not boast.
  Idempotence holds as before: no kept or converted row changed.
- **W-B97** was added at release to carry out decision 5; its text was not shown to the owner. It is marked VERIFY AT
  SOURCE like W-B94 and W-B95 (the links' forms) and named in GO-LIVE.md's check 18.
- **Release review (2026-12-18, after `7fe54ce`).** W-B97's first text said the address "can stop working", which is
  untrue for a page of Dropbox's website (R31 to R33): it never shows the picture (2.11, question 5: "a broken
  picture"). It now says "so the picture may not show in emails", true for both groups. `signature-core.test.ts`,
  "round 6 decision 5", also keeps two look-alike uc hosts (`xuc....dl.dropboxusercontent.com` and
  `uc....dl.dropboxusercontent.com.example.com`), so the rule's `^` and `$` are pinned. Out of this rule's scope, and
  pinned by no test: `m.dropbox.com` (neither refused nor converted; the rule names `www.dropbox.com` and
  `dropbox.com` only), and paths typed in capitals (`/S/...`, `/SCL/FI/...`, `/SCL/FO/...`): the host is lowercased by
  the address parser but the path is compared as typed, so these are refused as `not-share` (until this release they
  were kept as typed); Dropbox's own links are lowercase.

### 2.14 Release (2026-12-18): the "Made with Link To Card" line, and the featured tool

The owner's words of 2026-12-18, verbatim: "Make the signature the featured tool", and "Ok add it as you said", the
answer to this proposal: a small "Made with Link To Card" line, switched on by default, easy to untick, one short grey
line at the bottom, no logo or banner, linking to linktocard.com; both copy buttons, the .htm download and the
plain-text version follow the tick box; the wording that says signatures carry no branding is updated. Shrink is left
out. This replaces the owner's decision of 2026-12-16 (no line, no link of ours; `owner-decisions.md` 1 and 2) and
spec.md's decision 15. The sentences are in `wording.md`, "Release, 2026-12-18: the featured tool and the "Made with
Link To Card" line" (W-A7, W-A7b and W-F11 changed, W-B98 and W-B99 new); W-A7, W-A7b, W-F11 and W-B98, and W-B99's
plain-text form and address, were not shown to the owner before release.

**The featured tool.** `featuredTool` in `site/site.config.json` is `email-signature` (the catalogue id of
`site/tools.catalog.ts`). `DEFAULT_FEATURED_TOOL` in `scripts/tools-site.ts` stays `card-builder`: a build without the
feature `signature` that is not a deploy build (the plain build of `npm run build:site`, `npm test`, `npm run dev`) shows
`card-builder` and prints its note; the deploy builds (`deploy:staging`, `deploy:production`) feature the tool, and
would stop if they did not list it. Nothing else of the grid changes: the production build's home page is byte for byte
the one of `bae000c` outside the "Featured" column (33 tiles in both).

**The line** (`site/public/assets/js/signature-core.js`):

- `MADE_WITH = { text: 'Made with Link To Card', href: 'https://linktocard.com/', colour: '#666666' }`. The link is the
  site's address and nothing else: no path, no query string, no tracking, no picture. It is written with its "/",
  as a browser resolves `https://linktocard.com` and as the builder writes every other address
  (`https://example.com/`): the HTML engine of SHRINK writes addresses that way, and the builder invariant
  (`serialize(sanitize(buildSignature(...)))` is the builder's output, `signature-invariants.test.ts`) holds only so;
  without the "/" the tool's own signature pasted into SHRINK would come back one character longer. The grey is the
  tool's existing grey, the default text colour (`DEFAULT_OPTIONS.text`, decision 8 of the approval page).
- The option `madeWith` (`DEFAULT_OPTIONS.madeWith: true`; `settings()` keeps it on unless it is `false`) and the form
  field `made_with` (`normalizeFields`: only `'off'` turns it off, so a form without the field keeps the line).
- The signature's last row, below everything, the disclaimer included, in all five layouts, with its spacer above it:
  one gap V below the disclaimer; without a disclaimer, the gap the disclaimer would have (max(V, G) below a logo row,
  else V). The row is the disclaimer's small print (the tool's smallest text, 11 px on a 15 px line,
  `mso-line-height-rule:exactly`, the signature's font) in its own grey, set on the cell, on the link and on its span
  (LINK of spec 3.2), so that mail apps do not draw a blue link; no underline. In a layout of several columns (side with
  its picture, divider, bar) the line is a row of the one-column wrapper of polish 3, as the disclaimer is, so it never
  spans the layout's columns; such a layout without a disclaimer gains the wrapper. At Arial, medium:

  `<tr><td height="9" style="height:9px;font-size:1px;line-height:1px">&nbsp;</td></tr><tr><td style="padding:0;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:15px;mso-line-height-rule:exactly;color:#666666"><a href="https://linktocard.com/" target="_blank" rel="noopener" style="color:#666666;text-decoration:none"><span style="color:#666666;text-decoration:none">Made with Link To Card</span></a></td></tr>`

  In the preview the link is `href="#" tabindex="-1"`, like every link there.
- The plain text's last line, after an empty line (as the disclaimer), in the form of the plain text's other links
  ("Name: address"): `Made with Link To Card: https://linktocard.com/`.
- Not changed: SHRINK (`signature-shrink.js` and the HTML engine add no line; a pasted signature that has the line keeps
  it; W-A7b now names the step, "Shrinking adds no link to us, no "made with" line and no tracking picture.", since
  BUILD on the same page adds the line), the picture code, the icons, the CSS (the tick box uses the page's
  `label.check`), storage (the page keeps no form state, so every visit starts ticked), `src/`, `wrangler.toml`,
  `package.json`. The tool has no other export of the whole signature: its copies, the plain text and the .htm file all
  follow the tick box.

**The page** (`site/pages/tools/email-signature-generator.html`, `signature.js`): the tick box
`<label class="check"><input type="checkbox" name="made_with" checked> Add a "Made with Link To Card" line</label>`
(W-B98), the last item of the Look group, the form's last group. It is one of `CHECK_FIELDS` (sent as `'on'` or
`'off'`); a change rebuilds the HTML and plain-text blocks, the meter and the copy buttons' and the download's strings at
once, and the preview after its pause. "Clear the form" ticks it again (its `checked` attribute); "Fill in an example"
leaves it as it is. W-A7 and W-F11 say what the signature now holds; W-A7 says where the box is ("to leave it out,
untick the last box under Look": it is far below W-A7, which sits under the copy buttons).

**The width (1.2).** The line is not held: it is short (115 px at Arial in Chromium) and counts with the rest of the
signature. With a disclaimer, BUILD's held paragraph is then the only cell of the third row from the end of the
signature's table (`look.cellAboveMadeWith`; the line's spacer and row follow the disclaimer), and `look.lastRowCell`
when the line is off. Measured on the built site in Chromium (scratch scripts outside the repository, not kept; every
request to another origin aborted): for 32 signatures of the existing tests (the example, the core tests' SMALL and
FULL, round 4's examples, two alignment sets, each in the five layouts, and the round 6 width case), the meter's natural
width and the .htm file's width in a 1,400 px window are the same with and without the line; only the height grows (23
to 27 px). **The line widens every signature narrower than itself** to its own width, 115 px at Arial (110 px at
Georgia): of the release review's 50 cases (ten signatures in each of the five layouts, line on and off), all 18 that
are narrower than 115 px grew to 115 px, and every one 115 px or wider kept its width. Not only a name alone ("Al": 74
to 100 px wider): "Jo Li" with the phone "+1 555 0100" (side, stacked and compact 73 to 115 px, bar 89 to 115) and "Jo
Li" with the title "CEO" (side 36 to 115, divider 62 to 115). The meter and the .htm file agree (115 = 115), and the
review saw no visual change (the outer table is left-aligned and has no background). No mail-safe markup keeps the
line from setting the width: `width:1px` on its cell, tried in the review, collapses a one-column signature to its
longest word (29 px) and breaks the line over five lines. Open for the owner: while the line is on, a signature
narrower than about 115 px becomes 115 px wide.

**Size.** The meter measures what the buttons copy, so it counts the line while it is on. The line adds, at Arial: 424
bytes of HTML to a layout of one column (side without its picture, stacked, compact) and to every layout with a
disclaimer; 643 to a layout of several columns without a disclaimer (the wrapper, 219); 2 more where its spacer is
10 px or more (the large text size, or a logo row's wider gap above it); a few bytes more or less with another font
(422 to 456 in the example, side). The plain text
gains 49 bytes. The tool's example ("Fill in an example", side): 1,551 to 1,975 bytes of HTML, 111 to 160 of plain text,
about 1.7 KB to 2.2 KB in each email. Every size sentence of the wording was checked (`wording.md`, the release section):
none rests on the default signature's size.

**Tests** (each failed before the change, or pins the default): `signature-core.test.ts`, "the "Made with Link To Card"
line" (MADE_WITH and its address; in every layout, picture or not, disclaimer or not, at three sizes and three fonts:
the last row after its spacer, off gives the signature of before byte for byte, one link of ours, no picture added, the
plain text's last line, the preview's "#"; the gap below logos; the grey whatever the colours; the third row from the
end is the disclaimer; `normalizeFields` and `madeWith`); the stored fixtures stay byte for byte (their inputs pass the
line off: `OPTIONS.madeWith: false`, `made_with: 'off'` in round 4's fields); `signature-alignment.test.ts` (the checker
knows the line: exactly one when on, the only cell of the outer table's last row, its grey link, its spacer, the wrapper
of the layout, the disclaimer and the line; each broken form is found); `signature-page.test.ts` (the tick box, the
wording verbatim, the default, unticking and ticking again: the blocks, the preview, both copy buttons, "Copy as plain
text", the .htm file and the meter, which differs by exactly the line's 424 and 49 bytes; "Clear the form"; no stored
state; no other export); `signature-shrink.test.ts` (the line comes back from every SHRINK step; SHRINK adds no line);
`signature-look.test.ts` (`cellAboveMadeWith`); `signature-meter.test.ts` (the meter's difference). The featured tool:
`home-tools.test.ts` (both deploy builds feature the tool, the page otherwise unchanged; the plain build shows
`card-builder` with its note), `signature-site.test.ts` and `production-site.test.ts`.

**Release review (2026-12-18, before the deploy).** Five findings; no code change. (1) The width, left as it is and open
for the owner: the line widens a signature narrower than itself (above). The README and this section said it changed no
width but for a name alone, and the line's commit message that it added no width; they now say what was measured. (2)
W-A7b said "This page adds no link to us, no "made with" line ...", untrue once BUILD adds the line; it now names the
step, "Shrinking adds ...". (3) W-A7 said "untick it to leave it out" without saying where: it now says "to leave it
out, untick the last box under Look". (4) `wording.md` marks W-B99's plain-text form and address as not shown to the
owner before release. (5) GO-LIVE.md section 22, step 5, says the plain build's note about the featured tool (printed by
`check:golive`, `npm test`, `build:dry` and the `check:golive` of `deploy:production`) is expected. Tests, each failed
before: `signature-page.test.ts` ("the wording: W-A7, W-A7b and W-F11 changed ...": both sentences verbatim, W-A7b in
the SHRINK panel and the old text gone, the box the last item under Look) and `signature-site.test.ts` ("GO-LIVE.md
section 22, step 5 ..."). The width has no test: it needs a layout engine, and no headless browser may be added.
