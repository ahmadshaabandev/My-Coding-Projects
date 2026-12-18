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

## 2. Picture links (to follow)
