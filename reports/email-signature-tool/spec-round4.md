# Email signature tool, round 4: addendum to the build spec

Written 2026-12-17 for branch `signature-1216` (head `8bd462b` when the round started), staging only. It adds to
`spec.md` (version 1), `spec-round2.md` (round 2) and `spec-round3.md` (round 3) and wins where they differ. Paths are
relative to `linktocard/` unless they start with `reports/`. "AUD" is
`/tmp/claude-0/-home-user-My-Coding-Projects/70f133a4-117f-556d-9972-d1c5365e2e92/scratchpad/sig-r4/audit/` (the round 4
audit: `brand.md`, `mail-rules.md` with rules M1 to M16, `issues.md`, `results.json`, `measure.cjs`); "PROTO" is
`/tmp/claude-0/-home-user-My-Coding-Projects/70f133a4-117f-556d-9972-d1c5365e2e92/scratchpad/sig-r4/spec/` (the scripts
behind the measurements of this addendum: `li.mts` the LinkedIn crop, `plate.mts` the two-tone fix, `proto/` a prototype
of section 2's HTML with its Chromium checks `proto/measure2.cjs` and `proto/compact.cjs`). Every visitor-visible
sentence named here is a draft in `reports/email-signature-tool/wording.md`, "Added during the build", subsection
"Round 4"; none is approved.

What the owner asked (2026-12-17, "Round 3 is good", staging only, no push, production waits for the owner):
1. LinkedIn: at signature sizes the registered-trademark sign of `LI-In-Bug.png` shows as a blue dot after the logo
   and makes it about 18% wider than the other logos. Use only the "in" square, cropped from the official file with
   shape, colour and proportions exactly the same; the same for the black and white files; put it on the same square
   grid as the other logos; check whether the 22 px minimum should now be 21 px.
2. Below a minimum, do not make one logo bigger than the rest: by default raise the whole logo row to the highest
   minimum needed (21 or 22 for LinkedIn, 30 for Instagram), with a note, so every logo stays the same size. "As a word"
   stays the second choice.
3. Instagram tile: none, as it is. 4. Scaled preview: keep it, with its "Shown at X%" note.
5. Make it look perfect: every logo the same visual size, centred on one line, with even gaps; logos and contact icons
   lined up with the text lines with no 1-2 px jumps in Gmail, Outlook and Apple Mail; crisp 2x pictures with no blurry
   edges or halos on white or #121212; consistent spacing between name, title, contact lines and logos; every layout
   checked at 100% zoom. Screenshots light and dark, 16, 24 and 36 px, desktop and phone.
6. The round 3 wording as a short list to approve.

What this round reverses:
- spec-round3.md 1.1 (LinkedIn drawn from the whole files, registered mark included, wider than tall, glyphs
  `linkedin`, `linkedinblack`, `linkedinwhite`, minimum 22, clear space one [in]): the [in] square only, glyphs `li`,
  `liblack`, `liwhite`, square, minimum 21, clear space 0.3 of the height (1.1).
- spec-round3.md 1.2 "below a minimum: drawn at its own minimum, taller than the rest": the whole row is raised (1.2).
- spec-round3.md 2.2 (gaps from each pair's clear space, LEAD, TRAIL, LinkedIn spacers): one size E, one gap G, one
  left edge, balanced rows (1.6, 2).
- spec-round2.md 1.1 and GO-LIVE.md section 22 "s1 never changes": the icon set moves to `/i/s2/` because the audit
  found a visible halo in three logos (1.5). `s1` was only ever served on staging; it is retired before production.
- spec-round2.md 2 (the text column is one cell with the exact line height, holding the lines and the nested tables;
  the name inline with its flag): every block in its own row, text only in text cells, one vertical spacing scale (1.6,
  2).

---

## 1. Decisions

### 1.1 LinkedIn: the [in] square (owner item 1, ruling R1)

**The files stay byte-identical** (`scripts/signature-icons/linkedin/`, sha256 as spec-round3.md 1.1). Measured here
(PROTO `li.mts` with the generator's own `decodeRgbaPng`, and Pillow; 8-connected components of the pixels with
alpha > 0; "edge alpha" is the highest alpha in the box's outermost column or row):

| File | Parts | Largest part (the square): box | Size | Square? | Edge alpha left / right / top / bottom | Ink, coverage-weighted | Other parts (dropped) |
|---|---|---|---|---|---|---|---|
| `LI-In-Bug.png` (635 x 540) | 3 | x 0-536, y 0-535 | 537 x 536 | no, 1 column wider | 64 / 64 / 192 / 192 | 535.5 x 535.5 | ring x 560-634, y 466-539 (1,180 px) and "R" x 584-613, y 483-522 (669 px): 1,849 |
| `InBug-Black.png` (840 x 779) | 3 | x 0-779, y 0-778 | 780 x 779 | no, 1 column wider | 64 / 128 / 192 / 255 | 778.75 x 778.75 | ring x 798-839, y 627-668 (499) and "R" x 811-828, y 636-658 (251): 750 |
| `InBug-White.png` (840 x 779) | 3 | x 0-779, y 0-778 | 780 x 779 | no, 1 column wider | 128 / 64 / 192 / 255 | 778.75 x 778.75 | ring (498) and "R" (249), same boxes: 747 |

Nothing else lies outside the square: the two dropped parts are exactly the registered mark. The boxes are one column
wider than tall only through anti-aliasing (the ink itself is square to within 0.25 px). As ruling R1 asks, the canvas
is the smallest square that holds the box, cutting nothing: side **S = 537** (blue) and **S = 780** (black, white). The
box goes at the canvas's top left (offset 0, 0: one row of transparency is left over and cannot be split in whole
pixels), so the shape sits half a source row above the centre: 0.07 device px at 40 px (blue), 0.05 (black and white).
Measured on the scaled results (21 to 40 px): ink off centre at most 0.10 device px, larger ink dimension 0.996 to
0.999 of the square (Simple Icons glyphs: 1.0), no halo, no blur pixel (AUD `measure.cjs` checks, run on the renders).

**Recipe** (replaces spec-round3.md 1.1 steps 4 and 5; steps 1 to 3 stay: sha256, 8-bit RGBA, one colour):
1. Alpha of the file; label its 8-connected parts of alpha > 0; keep the part with the most pixels, set every other
   pixel to 0 (the registered mark goes; nothing is recoloured).
2. Its bounding box must equal the catalogue's `art.crop` (`{ x: 0, y: 0, w: 537, h: 536 }` blue, `{ x: 0, y: 0, w: 780,
   h: 779 }` black and white) and the canvas side `art.side` = max(w, h): otherwise the run stops.
3. Copy the box into an S x S canvas of zeros at offset (floor((S - w) / 2), floor((S - h) / 2)) = (0, 0).
4. Scale the canvas with the existing exact-area box filter `scaleArt(square, S, S, 2px, 2px)`: one factor on both
   axes, so shape and proportions are the file's own. Then the 16 coverage levels of every glyph.
5. Palette PNG and recipe as for every glyph: `2px x 2px`, served as `px x px`, like every other logo.

**Glyphs** (ids are in every URL; new ids so that no cache can hold round 3's artwork under them):

| id | Source file | Colour (its `brand`, the only one) | `versions` | `art` |
|---|---|---|---|---|
| `li` | `LI-In-Bug.png` | `2867b2` | `{ black: 'liblack', white: 'liwhite' }` | `{ width: 635, height: 540, sha256: '3c01...b600', crop: { x: 0, y: 0, w: 537, h: 536 }, side: 537 }` |
| `liblack` | `InBug-Black.png` | `000000` | `{}` | `{ width: 840, height: 779, sha256: 'b80a...93ca', crop: { x: 0, y: 0, w: 780, h: 779 }, side: 780 }` |
| `liwhite` | `InBug-White.png` | `ffffff` | `{}` | `{ width: 840, height: 779, sha256: 'ed22...8791', crop: { x: 0, y: 0, w: 780, h: 779 }, side: 780 }` |

Each: kind `social`, network `linkedin`, `anyColour` false, `variants` `{}`, `plate` null, `tile` `forbidden`, source set
`linkedin` (file, version and licence strings as round 3). Round 3's `linkedin`, `linkedinblack` and `linkedinwhite`
are removed from the catalogue, the recipes and the pins; their URLs answer like any unknown image (404), under `/i/s1/`
and `/i/s2/` alike. The colour table of spec-round3.md 1.1 stands with the new ids (Brand colours, Main colour, Grey,
Your own: `li`; Black: `liblack`; White and the dark choice "white": `liwhite`).

**Minimum: 21 px** (`logoNetworkMinPx.linkedin = 21`). LinkedIn's minimum is "21px on screen ... measured by the height
of the [in]" (brand.md 2, official page via search). The picture is now the [in] square: its box fills 536 of 537 rows
(blue) and 779 of 780 (black, white), so at 21 px the [in] is 20.96 and 20.97 px tall (coverage-weighted 20.94 and
20.97): less than a tenth of a device pixel short at 2x, within anti-aliasing. Round 3's 22 existed only because the
whole file was 540 rows for a 536-row [in]. The owner is told these numbers (7.1).

**Clear space: 0.3 of the height** (`logoNetworkClearRatio.linkedin = 0.3`). LinkedIn's logo page and policies page give
"2x", x being the width of the vertical stroke of the letter "i" (brand.md 2, **official via search**; defined on the
full "Linked[in]" logo, applied to the [in] alone by inference). Measured on the owner's files: the i-stroke is 79 of
536 px (blue) and 115 of 779 px (black, white), x = 0.147 of the side, 2x = 0.295, rounded up to 0.3. The third-party
"one [in]" of round 3 is dropped: ruling R5b, an official statement wins. LinkedIn's 0.3 is below the 0.5 that every
logo gets (1.6), so LinkedIn no longer widens any gap; the lead and trail cells and the LinkedIn spacers of round 3 go.

**What LinkedIn's guidelines say about the registered mark** (brand.md 1; no page could be opened, all via search):
- The logo should carry the ® or ™ symbol, except when "the logo already appears once in the design ... with trademark
  displayed" or "The logo is reduced to a size where the trademark symbol would no longer be visible or legible"
  (official via search, the same wording in three searches). Measured: the "R" is at most 2.7 CSS px tall in the blue
  file and 1.1 px in the black and white files at 36 px; at no slider size can it be read. LinkedIn's own exception
  therefore covers showing the logo without it.
- Which symbol (official via search, the same page): the ® version is for "digital materials served on product
  microsites and ads", the ™ version for "print and digital materials not served on sites like emails, case studies, and
  presentations". On a plain reading emails fall under the ™ version (the sentence can be read more than one way); the
  [in] files the owner supplied carry the ®. With the crop neither symbol is shown, which the exception above allows; if
  a symbol is ever wanted in emails it would be the ™ artwork (ask LinkedIn), not the ® file (BRA-1).
- Not found: any LinkedIn text that forbids removing the symbol or cropping the file. Found: "never attempt to recreate
  the logo - always use the artwork provided"; "never be redrawn, distorted, rotated, or added to"; "may not modify the
  color or the shape of the [in] Logo" (official via search). "Do not crop" appears only on a third-party page.
- **Conflict, stated plainly:** the exception allows the logo without the symbol, but no LinkedIn text says that the
  artwork LinkedIn provides may be edited to remove it; whether LinkedIn's kit has an [in] file without it could not
  be checked. Cropping changes no shape, colour or proportion of the [in]; the remaining risk is that LinkedIn counts
  any edit of its file as an alteration. Confirmation would come from LinkedIn (trademarkrequest@linkedin.com). The
  owner has decided: it is built.

**Files that say what we do with the artwork** (order A; texts in 3.6): `linkedin/NOTICE`, `SOURCES.md` (LinkedIn
section and its rules table), README "Licences and attribution", the served licence file section 3a (W-I71 changed).
Each says that the files are unmodified in the repository, that the generator uses only the [in] square, that the
registered mark is cropped off at the owner's decision of 2026-12-17 because it cannot be read at signature sizes, and
that nothing else is changed (shape, colour and proportions are LinkedIn's, scaled down).

### 1.2 One size for the whole logo row (owner item 2, ruling R2)

**Size E.** Every picture and word of the logo row stands at one size

    E = max(s, minPx(n) for every network n drawn as a logo whose minPx(n) > s and whose choice is "raise")

where `s` is the slider's value (`logoPx`, 16 to 40) and `minPx` its network's minimum (Instagram 30, LinkedIn 21,
Facebook 16; `glyphMinPx`). Every logo (LinkedIn included), our link icon (Website, Other) and every word cell of the
row is E high; every logo is E x E. The slider keeps the visitor's value; nothing else changes with E (contact icons
follow the text size).

**The choice** `logo_min_<id>` for each network that can be below a minimum (LinkedIn, Instagram; the groups are
static as in round 3): `raise` (default) or `word`. The value `min` of round 3 is renamed `raise` (anything else reads
as `raise`). The choice applies while the slider is below that network's minimum (the group is shown then), and
decides only whether that network is a word: `word` makes it a word cell at E (round 2's word); `raise` keeps it a
logo, and E is raised. A network that is a word through its dark choice (spec-round3.md 1.3) does not raise E, and
`belowMinimum` does not list it (no group, no W-I81 mention: neither option would change anything; PAG-1); one shown as
a word through this choice stays listed, so the choice can be changed back. A
network the visitor shows as a word stays a word even when another network raises E above its minimum (the visitor
chose it for this slider value).

**Notes** (in `#sig-logo-min`, shown while `belowMinimum` is not empty, as round 3):
- W-I81 / W-I81s (changed): which networks are below their smallest sizes, each with W-I82 ("Instagram (at least 30
  pixels)"), and "Choose below how to show each one." Round 3's "the other logos keep your size" is dropped (no longer
  true).
- W-I85 / W-I85s (new), in `<p class="hint" id="sig-logo-raise-note">`, shown while E > s: "So that every logo stays the
  same size, all logos are shown at {px} instead of {slider}. To keep {slider}, show ..." naming every network that
  raises (in the order of the links; W-I85s when there is one). {px} and {slider} are W-N11/W-N12 fragments.
- W-I84 (changed): the two options read "All logos at least {px}" (that network's minimum, printed from tokens) and
  "As a word".

**Examples** (medium text; "raise" is the default):

| Slider | Networks (choice) | E | G | Notes shown |
|---|---|---|---|---|
| 36 | LinkedIn, X, Instagram | 36 | 18 | none |
| 24 | LinkedIn, X, Instagram (raise) | 30 | 15 | W-I81s (Instagram), W-I85s (Instagram) |
| 24 | LinkedIn, X, Instagram (word) | 24 | 12 | W-I81s |
| 16 | LinkedIn (raise), Instagram (raise) | 30 | 15 | W-I81 (LinkedIn, Instagram), W-I85 (LinkedIn, Instagram) |
| 16 | LinkedIn (raise), Instagram (word) | 21 | 11 | W-I81, W-I85s (LinkedIn) |
| 16 | LinkedIn (word), Instagram (word) | 16 | 8 | W-I81 |
| 20 | Facebook, X, GitHub | 20 | 10 | none |

**What counts E:** the HTML (2), `signaturePictures` and so the meter and the size guide, SHRINK's recognition of our
own pictures, the look check (it reads the HTML). The plain text is unchanged (one "Name: address" line per link).
LinkedIn's rule that the [in] "should never be the most prominent feature" and WhatsApp's "not the most ... prominent
feature" (brand.md 2 and 3, official via search) are met: every logo is the same size.

### 1.3 Instagram tile (owner item 3, ruling R3)

No change: no tile; W-I96 stays as it is.

### 1.4 Scaled preview (owner item 4, ruling R4)

No change to the behaviour of spec-round3.md 1.4. Order B adds a page test for the two SHRINK frames (BUILD's exists):
whenever a frame is drawn below 100%, its own W-P14 note is shown with that percent; when it fits, the note is hidden.
AUD measured 22 scaled frames on the real page (76.6% to 92.2%), each with its note.

### 1.5 The icon set moves to `/i/s2/` (ruling R5e), then to `/i/s3/` (polish 3)

**The defect** (AUD `issues.md` e.halo, reproduced here byte for byte from the committed recipes with PROTO
`plate.mts`): on `#121212` the outer rim of Facebook (all 26 sizes, 1,124 of 4,713 edge pixels, worst distance 102 of
441), Pinterest in red and in black (all 26 sizes, 1,733 pixels, worst 135 and 158) and Telegram (7 sizes, 14 pixels)
is drawn in the brand colour mixed with white (Facebook `5a99ff` instead of `0866ff`, fully opaque, on the top and left
rim): a pale ring around a dark-blue or red disc. It is visible zoomed in and on a 2x screen as a light edge; on white
it does not show. Cause: the white share of a two-tone pixel is plate coverage minus glyph coverage, and the plate (a
circle, centre 12, 12, radius 12) is not exactly the logo's own outline (Facebook's circle is centred at 12, 12.044 and
its lower left is not a circular arc; Pinterest's radius is 11.97), so rim pixels where the plate covers a little more
than the logo get a share of white. Owner item 5 asks for no halo on `#121212`: this is the visible defect of ruling
R5e, so the whole set moves to `s2`. Nothing of `s1` is in production.

**What `s2` draws differently from `s1`** (everything else is rasterised exactly as `s1`):
1. Two-tone logos (Facebook, Telegram, Pinterest): at 2x, P is the plate's coverage and G the glyph's (both as today).
   A pixel is *interior* when P = 255 at it and at its 8 neighbours (outside the canvas counts as 0). Interior: alpha
   255, white share (P - G) / P, as today. Any other pixel (the rim): when one of its 4 neighbours is interior with a
   white share of at least 1/2 and here 2G < P, it is the white mark reaching the rim (Facebook's stem, Pinterest's
   "P"): alpha P, white share (P - G) / P; otherwise alpha G, white share 0: the logo's own outline in its own colour.
   Then the 16 alpha and 4 white levels as today. Measured with AUD's checks at every size 16 to 40: no halo pixel on
   white or `#121212`, no blur pixel, for all three (before: 1,124, 1,733 and 14 halo pixels).
2. LinkedIn: the square glyphs of 1.1.
3. Our link icon: `scripts/signature-icons/own/link.svg` gets `viewBox="1 1 22 22"` (was `0 0 24 24`): the two links
   of the chain spanned 22 of 24 units (fill 0.91 of the square, AUD a.ink); now they fill the square in their larger
   dimension like every Simple Icons glyph, centred, scaled uniformly by 24/22. Nothing else of the drawing changes.
4. Sizes: logos and our link icon 16 to 40 only (spec-round3.md 1.2's rule without `socialIconPx`; 42 was only for
   round 2 signatures, which were never in production); contact glyphs 14, 16, 18 as before.

**Recipes**: 27 contact (9 x 3) + 25 link + 8 networks x 25 (X, Facebook, GitHub, TikTok, WhatsApp, Telegram,
Pinterest, Threads) + 11 Instagram (30 to 40) + 60 LinkedIn (3 x 21 to 40) = **323** (round 3: 333). The `s1` recipes
leave `icon-data.ts`. The route answers `GET|HEAD /i/s2/{glyph}-{rrggbb}-{px}.png`; `/i/s1/...` answers like any
unknown image (the `s1` route is no longer registered). ETags become `"s2-{glyph}-{hex}-{px}"`.

**Pins**: `tests/node/fixtures/signature/icons-s1-sha256.json` and `icons-s1-r3-sha256.json` are deleted (git keeps
them); `tests/node/fixtures/signature/icons-s2-sha256.json` pins every glyph, size and pin colour (round 2's rule:
`000000`, `ffffff`, `2563eb` where the glyph may be drawn in it, and the brand colour): 560 keys (81 contact, 75 link,
X 50, Facebook 25, Instagram 44, GitHub 50, TikTok 50, WhatsApp 25, Telegram 25, Pinterest 50, Threads 25, LinkedIn
60). From now on **`s2` never changes**, with every rule round 2 gave `s1` (a redraw goes to `s3`; a failing pin is
never "fixed" by updating it). The flag set `v1` is unchanged and its pins too.

**Polish 3 (changed): the set `s3`.** Looked at on `#121212` at device pixel ratio 2, Facebook's white stem stopped one
device pixel short of the disc's bottom edge, with a nub of white two device pixels wide in the middle (rows
`,bb,.WWWW` and `...WW...` at 36 px; at 16 px the stem's last row was transparent), and Pinterest's "P" likewise where
it leaves the disc. Cause: item 1's rim rule asks a rim pixel for an *interior* neighbour (P = 255 at it and its 8
neighbours), and the last row of a white mark has none, because the row below it is the rim. `s3` asks for a neighbour
fully covered by the plate (P = 255) with a white share of at least 1/2; everything else of item 1 stays. Measured with
AUD's checks in a PROTO-style scratch (`polish-3/rim/rim2.mts`: no halo pixel on white or `#121212`, no blur pixel, for
Facebook, Pinterest and Telegram at every size; 5 to 14 pixels change per Facebook size, 1 to 4 per Pinterest size,
none for Telegram) and on the generator's own output (test A5, the port of those checks: 0 halo and 0 blur pixels for
all 560 pinned renders): 75 of the 560 pinned renders change (Facebook 25, Pinterest red and black 25 each), the other
485 are byte-identical to `s2`, Telegram included. `s2` was never served (round 4 had not been deployed), so the set moves to `s3` by the rule
above: `ICON_SET = 's3'`, the route on `/s3/:file` (ETags `"s3-..."`), `/i/s2/...` not registered and answering like
any unknown image, `icons-s2-sha256.json` deleted and `icons-s3-sha256.json` pinning the same 560 keys. From now on
**`s3` never changes** (a redraw goes to `s4`). Where sections 2 to 6 name `s2` as the current set, read `s3`; the
examples of 2.2 and 2.3 are written with `/i/s3/`. A Node test checks the class: every row and column of a two-tone
logo's picture is one run of visible pixels (a disc is convex), at every size and pin colour, and the rule on a small
synthetic disc.

### 1.6 Alignment and spacing (owner item 5, rulings R5a to R5d, R5f)

All of it is the signature's HTML (order B); the exact markup is section 2. Prototype measured in Chromium (PROTO
`proto/measure2.cjs`: five layouts, three text sizes, logo sizes 16, 24 and 36, device pixel ratio 1 and 2, the five
font stacks Arial, Georgia, Verdana, Courier New and the system stack, with picture, name flag, contact flag, a two-line
address and a disclaimer: 450 renders): every text line box exactly its line height, every picture at a whole pixel
top, every contact icon and flag centred on the first line of its text (0.00 px), every word cell's line centred on the
logos (0.00 px), every gap cell of a row the same width.

**The vertical scale** (core constant `SPACING`, from the text size; every layout uses it):

| Text size | Text: font / line L | Name: font / line L1 = L + 1 | Block gap V = L / 2 | Compact name span line height L - 4 | Contact icon | Contact flag 16 x 12 offset | Name flag 20 x 15 offset |
|---|---|---|---|---|---|---|---|
| small | 12 / 16 | 14 / 17 | 8 | 12 | 14 (offset 1) | 2 | 1 |
| medium | 13 / 18 | 15 / 19 | 9 | 14 | 16 (offset 1) | 3 | 2 |
| large | 14 / 20 | 16 / 21 | 10 | 16 | 18 (offset 1) | 4 | 3 |

Every line height minus the height of the picture centred on it is even (16 - 14, 18 - 12, 19 - 15 ...), so every
picture sits on whole pixels. The name line is L + 1 (odd) for the 15 px tall name flag; in browsers it was already 1
px taller than L (AUD B1: 17, 19, 21 with Arial), so the name looks as it did, and now every mail app draws it the same.

**Gaps between blocks** (CSS px; equal in every layout for the same settings; spacer rows, never padding or margins):

| Between | Gap |
|---|---|
| name and title, title and the extra line, company and extra (divider's left column) | 0 |
| contact line and contact line (pitch L) | 0 |
| the name block (name, title, extra) and the contact block (side, stacked, bar) | V |
| contact block and the links line (social links as text, or the call to action as a link) | V |
| what precedes and the button / the first row of boxes | V |
| row of boxes and row of boxes | 6 (the boxes' own horizontal gap, round 2) |
| what precedes and the first logo row | max(V, G) |
| logo row and logo row | G |
| the layout and the disclaimer | max(V, G) when the signature has a logo row, else V |
| the picture and the name (stacked) | V |

A gap is written only between two blocks of the same column; the first block of a column has none above it. In
divider the right column starts with its first block at the top, level with the name (f.lines). **Polish 3
(changed):** below a layout of several columns (side with its picture, divider, bar) the disclaimer is no longer a row
of the layout's own table spanning its columns: the layout table is the only content of the first row of a one-column
wrapper table, then the spacer and the disclaimer are the wrapper's next rows (2.1). A row spanning the columns takes
part in their widths, so a disclaimer wider than the signature (legal text usually is; up to `maxDisclaimerChars`,
2,000) widened every column it spanned: measured in Chromium with a 231-character disclaimer (polish 3 scratch
`gaps.cjs`), side's contact column 271 px from the picture instead of 12, divider's line 217 px from the name column
instead of 13 (12 of padding and half the 2 px line), bar's picture 542 px from the column instead of 16; with Courier New even the audit's 56-character disclaimer widened side's picture column by 6.16 px and put the
whole text column off the pixel grid (AUD `f.columns`, set L, `F-courier`). Rounds 1 to 3 had the same row. In the
wrapper the layout keeps its own width and the disclaimer wraps at the reading pane's width as before. The gap above the
disclaimer is unchanged (max(V, G) with a logo row, else V). One-column layouts (stacked, compact, side without a
picture) keep the disclaimer as a row of their own table: nothing there can be widened. Cost: 195 characters (the
wrapper's table and its holding cell), only with a disclaimer and several columns. Outlook for Windows may add its
paragraph after the nested layout table (F13), about 1 px more above the disclaimer there only. **Polish 2
(changed):** when that first block holds text lines (the contact block, or the links line when there is no contact
block), its own cell gets `padding:{L1-L}px 0 0 0` (1 px at every text size). The name line is L1 = L + 1, so before
this every line of the left column (title, company, extra) sat exactly 1 px below the line beside it on the right
(measured in Chromium: baselines 44 against 43, 62 against 61; AUD `f.baselines`, 216 lines in 540 renders); with the
pixel they share their baselines (0 px). The name line itself, a larger font, is within 1 px of the first line beside
it (Chromium rounds its ascent to whole device pixels: +1 at medium and DPR 1, -1 at large and DPR 2, 0 elsewhere; no
whole-pixel padding matches both, reported as information). The cell is alone in its row (each block of a column is
its own row), so Outlook pads no other cell (F11); the divider line, the picture and the left column stay level with the
name's top. A button, boxes or logos first in the right column get no padding (no text line to align).

**Logo row** (R5a, R5b):
- Every logo cell and picture is E x E (`LOGOCELL`, 2); every word cell `height="E"` with `line-height:Epx` and the
  exact rule (M12), so a row is E tall with or without words, and a word's line is centred on the logos.
- One gap G between every two neighbours, words included: `G = max(ceil(E x logoClearRatio), ceil(E x r) for every
  logo's network ratio r)` = ceil(E / 2) with today's config (Instagram "half the glyph", Facebook half its width in
  the strictest reading, Threads a quarter, LinkedIn 0.295 E, the others no figure: brand.md 3). Never below round 3's
  base gap ceil(E / 2). Vertical gap between rows: G too.
- No lead or trail cell: every row starts on the column's left edge, under the text and the contact icons.
- Rows: at most `ICONS_PER_ROW` (7) items and at most `343 - beside` px wide (round 3's `beside`, without LEAD and
  TRAIL). With n items, the number of rows r starts at ceil(n / 7); the items are split in link order into r rows of
  floor(n / r) items, the first (n mod r) rows one more; if any row is wider than the room, r grows by one and the split
  is made again (at r = n every item has its own row). So counts differ by at most 1 and earlier rows are never
  shorter.
- Not done: clear space between a logo and the picture, bar or divider line beside the column (12 px of padding, as in
  rounds 2 and 3). It meets LinkedIn's 0.3 E at every size up to 40 and Instagram's and Facebook's 0.5 E up to 24;
  above 24 those two would need more (owner note 7.2).

**Text lines and pictures** (R5c; AUD mail-rules.md M1 to M16 adopted, with the decisions below):
- M1, M14: text lives only in text cells: px font size, px line height, `mso-line-height-rule:exactly`, no picture and
  no table inside. The name is its own cell (font L1 as above); the name flag is a picture cell beside it in a nested
  one-row table. Compact keeps name and title on one line (its design): the name span gets `line-height:{L-4}px`, which
  keeps that line exactly L in all ten font stacks of the form with all three name fonts tested, at device pixel ratio
  1, 2 and 3 (PROTO `proto/compact.cjs`; L - 2, AUD's proposal, failed in two cases). **Polish 1 (changed):** that first
  line is its own text cell with `padding:1px 0 0 0`, the rest of compact's lines a second text cell below it (no
  spacer). With the line exactly L at the top of its cell, the 15 px name shares the baseline of 13 px text, so its text
  box reached 1 px above the cell (small and medium, Arial) and accented capitals (É, Å) inked 1 px above it (AUD
  `f.clip`, 48 renders); no line height keeps the line L and the name inside. The padding keeps the line box exactly L
  and makes the first line L + 1 = L1, the height of the name line in every other layout; the cell is alone in its row,
  so Outlook pads no other cell (F11). Checked in Chromium (`/tmp/claude-0/-home-user-My-Coding-Projects/70f133a4-117f-556d-9972-d1c5365e2e92/scratchpad/sig-r4/polish-1/scripts/compact-lines.cjs`) with the ten font stacks, three name fonts, two names and
  device pixel ratio 1, 2 and 3 (540 renders): first cell exactly L + 1, second exactly 2L, the name's text box inside
  its cell in every stack but the two Segoe UI stacks with the same name font (1 px; Segoe UI is not installed here, the
  fallback's ascent is taller; the ink stays inside).
- M2, M3: every cell that holds a table holds only that table and has `font-size:1px;line-height:1px` without the exact
  rule (no picture has an ancestor with the exact rule or a line height above 1 px); no two tables follow each other in
  one cell: every block is its own row of the column's table.
- M4: vertical gaps are spacer rows `<tr><td height="N" style="height:Npx;font-size:1px;line-height:1px">&nbsp;</td></tr>`.
- Narrow windows (polish 1, added): every cell with a `width` attribute that its content does not fill (mark, flag and
  name-flag picture cells, empty cells, gap cells, the box gap, the bar) also has `min-width` of that width. On a phone
  the table is wider than the window and a browser shrinks such a cell to what it holds: the mark and flag columns
  lost their 6 px to the text (divider on iPhone 13: 22 px cells drawn 16.59 px) and below about 260 px the bar
  disappeared (0.28 px). Outlook for Windows ignores `min-width` and does not shrink cells that way (F12).
- Separators (polish 1, changed): round 2's `<span style="color:{muted}">&nbsp;|&nbsp;</span>` becomes
  `<span style="color:{muted}">&nbsp;| </span>`. A line that wraps on a phone broke after the bar, before the no-break
  space, so the next line started one space in; with a plain space after the bar the line breaks there and the next
  line starts at the column's edge.
- M5, M7: every picture cell `valign="middle"` with `vertical-align:middle;font-size:1px;line-height:1px`, the picture
  with `width`, `height` and `border="0"` attributes and `display:block;border:0;...;width:..px;height:..px`, no margin.
  **1 px, not 0**: ruling R5c's example says 0; the mail-rules audit found nothing that shows 0 is better anywhere and
  Word floors font sizes at 1 pt, so the round 2 pattern (1 px) stays. The main picture's cell gets the same
  `font-size:1px;line-height:1px` (M7; AUD B5).
- M8: line height minus picture height is even (table above).
- M9: an address written on several lines (no map link) becomes one row per line; the icon and the flag are in the
  first row, the later rows have empty cells of the same widths, so every picture is centred on its first line.
- M15: unchanged (everything linkable is linked). M16: px only.

**Not tested, and why** (R5c): Outlook for Windows (Word engine), Outlook.com and new Outlook, Outlook for Mac, Apple
Mail (macOS, iOS) and the Gmail apps cannot run here, and no WebKit is installed; Chromium stands in for Gmail on the
web and the new Outlook in a Chromium browser only. What the markup does for the others rests on caniemail data,
Cerberus and search summaries (AUD mail-rules.md F1 to F18), never on a test. Two Word risks remain and cannot be
removed by the markup: Word keeps a paragraph after a nested table at the end of a cell (F13: about 1 px after each
nested block in Outlook classic); and 120 DPI scaling rounds by up to 1 px (F9). The report says so. **With a name flag**
(EMA-1, review of polish 3) that paragraph also falls inside the name block: the name and its flag are a nested one-row
table, so in Outlook classic the title starts about 1 px lower than without a flag, and in divider the left column's
title, company and extra lines sit about 1 px below the lines beside them (inferred from F13, not measured). Not removed:
the only structure that puts the title in the name's table (title rows spanning the name, gap and flag columns) moves the
flag away from the name in every browser whenever a line below is wider than the name and flag (Chromium's table layout
gives the extra width to the name's column: a 47-character title put the flag 259 px from the column's edge instead of
104; scratch `sig-r4/fix/colspan.cjs`); only a name that never wraps avoids that, and on a phone a long name would then
overflow the screen. A visible defect in Gmail, Apple Mail and the preview for an inferred 1 px in one client was not
traded.

**Pixel grid** (R5e "every PNG exactly 2x"; R5f): every picture's top is a whole CSS pixel at device pixel ratio 1 and a
whole device pixel at 2 (all heights and gaps are whole numbers). Left edges are whole pixels too, except where a
picture follows text in the reader's font: divider's right column (after the left column, as wide as its text, for
example 263.19), the name flag (after the name cell, as wide as the name: for example 201.06; **polish 1**, the AUD
run found it, this addendum had missed it) and a logo after a word of the logo row (after the word's cell, as wide as
the word; polish 1 likewise). No email-safe markup can make those widths whole without a fixed width that would wrap
or pad the text; browsers snap pictures to device pixels when they paint. The audit reports them as information.

---

## 2. Exact HTML

### 2.1 Building blocks

Notation as spec-round2.md 2 and spec-round3.md 2 (`{stack}`, `{text}`, `{accent}`, `{muted}`, LINK, WRAP, TABLE, alt
style ALT = `font-family:{stack};font-size:12px;line-height:14px;color:{muted}`). From 1.6: `{fs}`, `{L}`, `{L1}`,
`{V}`, `{ip}` (contact icon), `{E}`, `{G}`. One line, no white space between tags, style attributes without a final
semicolon. `FS(c)` = `font-family:{stack};font-size:{fs}px;line-height:{L}px;mso-line-height-rule:exactly;color:{c}`.

```
SPACER(N[, n])  = <tr><td[ colspan="n"] height="N" style="height:Npx;font-size:1px;line-height:1px">&nbsp;</td></tr>
HOLD(table)     = <tr><td style="padding:0;font-size:1px;line-height:1px">table</td></tr>
COLUMN(rows)    = TABLE rows </table>                        (one per layout column; holds every block of 1.6)
TEXTROW(html)   = <tr><td style="padding:0;FS({text})">html</td></tr>
NAMECELL        = <td style="padding:0;font-family:{namestack};font-size:{fs+2}px;line-height:{L1}px;mso-line-height-rule:exactly;font-weight:{bold|normal};color:{accent}">{name}</td>
                  ({namestack}: the name's own font when it has one, else {stack})
NAME            = <tr>NAMECELL</tr>                                                          (no name flag)
                | HOLD(TABLE<tr>NAMECELL GAPCELL(6) PICCELL(20, NAMEFLAGIMG)</tr></table>)   (with the name flag)
PICCELL(w, img) = <td width="w" valign="middle" style="width:wpx;min-width:wpx;padding:0;vertical-align:middle;font-size:1px;line-height:1px">img</td>
IMG(src, w, h, alt) = <img src="src" width="w" height="h" alt="alt" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:wpx;height:hpx;ALT">
NAMEFLAGIMG     = IMG(flag 20, 20, 15, country name)       (display:block now; no vertical-align, not inline)
GAPCELL(n)      = <td width="n" style="width:npx;min-width:npx;font-size:1px;line-height:1px">&nbsp;</td>
EMPTYCELL(w)    = <td width="w" style="width:wpx;min-width:wpx;padding:0;font-size:1px;line-height:1px">&nbsp;</td>
SEP             = <span style="color:{muted}">&nbsp;| </span>                (round 2's separator; polish 1: a plain space after the bar)
```

Blocks of a column, in this order (each only when present; SPACERs per 1.6):
- Name block: NAME, TEXTROW(role) (round 2's `role`: title, and company unless it has its own contact row, as a muted
  span), TEXTROW(extra) (muted span). In divider the left column holds NAME, TEXTROW(muted title), TEXTROW(muted
  company) unless it has a contact row, TEXTROW(muted extra).
- Contact block, icons or flags (round 2's DETAILS): HOLD(TABLE rows </table>), each contact line one row:
  `<tr>MARK FLAG <td[ colspan="2"] valign="middle" style="padding:0;vertical-align:middle;FS({text})">content</td></tr>`
  with MARK = PICCELL({ip}+6, WRAP(href, IMG(icon, {ip}, {ip}, word))) in icons mode (round 2's label cell and empty
  cell in the other modes, unchanged), FLAG = PICCELL(22, WRAP(href, IMG(flag 16, 16, 12, country name))) on a row
  with a flag, `colspan="2"` on the text cell of a row without a flag when any row has one (round 2). An address
  without a map link has one row per line: the first as above, each later row `EMPTYCELL({ip}+6)[EMPTYCELL(22)]` and
  its text cell with the same colspan as the first.
- Contact block, text only (no icons, no flags): TEXTROW(the round 2 lines joined with `<br>`: the numbers and email on
  one line with the separator, then website, booking, address).
- Links line: TEXTROW(social links as text and the call-to-action link, joined with `<br>`).
- Button: HOLD(TABLE<tr><td bgcolor="{accent}" style="background-color:{accent};padding:6px 12px;FS-without-colour;font-weight:bold">LINK(href, text, #ffffff)</td></tr></table>)
  (round 2's cell, unchanged; only its own spacer goes).
- Boxes: one HOLD(TABLE<tr>box GAP6 box ...</tr></table>) per row of boxes (round 2's cells), GAP6 =
  `<td width="6" style="width:6px;min-width:6px;font-size:1px;line-height:1px">&nbsp;</td>` (polish 1: min-width).
- Logo rows: one HOLD(TABLE<tr>CELL GAPCELL({G}) CELL ...</tr></table>) per row (1.6), with
  ```
  LOGOCELL = <td width="{E}" height="{E}" valign="middle" style="width:{E}px;height:{E}px;padding:0;vertical-align:middle;font-size:1px;line-height:1px">WRAP(href, IMG(/i/s3/{glyph}-{hex}-{E}.png, {E}, {E}, name))</td>
  WORDCELL = <td height="{E}" valign="middle" style="height:{E}px;padding:0;vertical-align:middle;font-family:{stack};font-size:{fs}px;line-height:{E}px;mso-line-height-rule:exactly;color:{text}">LINK(href, name, {accent}, none)</td>
  ```

Layout frames (the outer TABLE; `n` its number of columns):
```
side     <tr>[<td valign="top" style="padding:0 12px 0 0;vertical-align:top;font-size:1px;line-height:1px">PICTURE</td>]<td valign="top" style="padding:0;vertical-align:top;font-size:1px;line-height:1px">COLUMN</td></tr>
stacked  [<tr><td style="padding:0;font-size:1px;line-height:1px">PICTURE</td></tr>SPACER({V})]<tr><td style="padding:0;font-size:1px;line-height:1px">COLUMN</td></tr>
divider  <tr>[picture cell as side]<td valign="top" style="padding:0 12px 0 0;vertical-align:top;font-size:1px;line-height:1px">LEFT COLUMN</td><td valign="top" style="padding:0 0 0 12px;vertical-align:top;border-left:2px solid {accent};font-size:1px;line-height:1px">RIGHT COLUMN</td></tr>
         (polish 2: RIGHT COLUMN's first block, when it is the contact block or the links line, has padding:1px 0 0 0
         in place of padding:0 on its own cell, 1.6)
bar      <tr><td width="4" bgcolor="{accent}" style="width:4px;min-width:4px;background-color:{accent};font-size:1px;line-height:1px">&nbsp;</td><td valign="top" style="padding:0 0 0 12px;vertical-align:top;font-size:1px;line-height:1px">COLUMN</td>[<td valign="top" style="padding:0 0 0 16px;vertical-align:top;font-size:1px;line-height:1px">PICTURE</td>]</tr>
compact  <tr><td style="padding:1px 0 0 0;FS({text})">first line</td></tr>[<tr><td style="padding:0;FS({text})">second line[<br>links]</td></tr>]
         (round 2's lines; the name span gains line-height:{L-4}px; polish 1: the first line in its own padded cell, 1.6)
then, with a disclaimer: SPACER(gap) DISCLAIMER, where DISCLAIMER = <tr><td style="padding:0;font-family:{stack};font-size:11px;line-height:15px;mso-line-height-rule:exactly;color:{muted}">disclaimer</td></tr>
         n = 1: as rows of the layout's own table, before its </table>
         n > 1 (polish 3, changed): TABLE HOLD(the layout's table, complete) SPACER(gap) DISCLAIMER </table>
         (rounds 1 to 3 and polish 1 and 2: SPACER(gap, n) and the disclaimer's cell with colspan="n" in the layout's table)
```
PICTURE is round 2's picture (an `<img>`, linked or not). The marker that stands in for a missing picture keeps its
span and gets `line-height:15px` (no exact rule: it sits in a picture cell).

### 2.2 Examples, logo size 24 (exact; tests B1 compare them byte for byte)

Fields for all five (`normalizeFields`, then as AUD `build-examples.mts` does): `name` "Alex Example", `title` "Sales
Manager", `company` "Example Co", `phone` "+1 555 0100", `email` "alex@example.com", `website` "example.com",
`social_linkedin` "https://www.linkedin.com/in/alex", `social_x` "https://x.com/alex", `social_youtube`
"https://www.youtube.com/@alex", `social_github` "https://github.com/alex", `social_style` "icons", `social_icon_px`
"24", `contact_marks` "icons", `icon_colour` "brand", `disclaimer` "This email is confidential.", `size` "medium",
`template` as named; then `data.flags = { name: 'gb', phone: 'us' }`, options `iconBase` "https://linktocard.com"; side
only: `data.image = { src: 'https://example.com/alex.png', width: 80, height: 80, alt: 'Alex Example' }`. So E = 24,
G = 12, V = 9, max(V, G) = 12. Lengths in characters (polish 3, changed): side 8,852 (round 3, same fields: 7,714),
stacked 8,237, divider 8,702, bar 8,627, compact 2,321 (polish 3 added the one-column wrapper to side, divider and bar:
195 characters each; before it 8,657, 8,237, 8,507, 8,432, 2,321; polish 2: divider 8,499 before the right column's 1
px; before polish 1: 8,567, 8,147, 8,409, 8,328, 2,197).

**side**, with the picture:
```html
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td style="padding:0;font-size:1px;line-height:1px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td valign="top" style="padding:0 12px 0 0;vertical-align:top;font-size:1px;line-height:1px"><img src="https://example.com/alex.png" width="80" height="80" alt="Alex Example" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:80px;height:80px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></td><td valign="top" style="padding:0;vertical-align:top;font-size:1px;line-height:1px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td style="padding:0;font-size:1px;line-height:1px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td style="padding:0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:19px;mso-line-height-rule:exactly;font-weight:bold;color:#2563eb">Alex Example</td><td width="6" style="width:6px;min-width:6px;font-size:1px;line-height:1px">&nbsp;</td><td width="20" valign="middle" style="width:20px;min-width:20px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><img src="https://linktocard.com/assets/signature-flags/v1/gb-20.png" width="20" height="15" alt="United Kingdom" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:20px;height:15px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></td></tr></table></td></tr><tr><td style="padding:0;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><span style="color:#767676">Sales Manager</span></td></tr><tr><td height="9" style="height:9px;font-size:1px;line-height:1px">&nbsp;</td></tr><tr><td style="padding:0;font-size:1px;line-height:1px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td width="22" valign="middle" style="width:22px;min-width:22px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><img src="https://linktocard.com/i/s3/office-2563eb-16.png" width="16" height="16" alt="Company" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:16px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></td><td colspan="2" valign="middle" style="padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><span style="color:#767676">Example Co</span></td></tr><tr><td width="22" valign="middle" style="width:22px;min-width:22px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="tel:+15550100" style="text-decoration:none"><img src="https://linktocard.com/i/s3/phone-2563eb-16.png" width="16" height="16" alt="Phone" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:16px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="22" valign="middle" style="width:22px;min-width:22px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="tel:+15550100" style="text-decoration:none"><img src="https://linktocard.com/assets/signature-flags/v1/us-16.png" width="16" height="12" alt="United States of America" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:12px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td valign="middle" style="padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><a href="tel:+15550100" style="color:#666666;text-decoration:none"><span style="color:#666666;text-decoration:none">+1 555 0100</span></a></td></tr><tr><td width="22" valign="middle" style="width:22px;min-width:22px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="mailto:alex@example.com" style="text-decoration:none"><img src="https://linktocard.com/i/s3/email-2563eb-16.png" width="16" height="16" alt="Email" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:16px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td colspan="2" valign="middle" style="padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><a href="mailto:alex@example.com" style="color:#666666;text-decoration:none"><span style="color:#666666;text-decoration:none">alex@example.com</span></a></td></tr><tr><td width="22" valign="middle" style="width:22px;min-width:22px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://example.com/" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/web-2563eb-16.png" width="16" height="16" alt="Website" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:16px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td colspan="2" valign="middle" style="padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><a href="https://example.com/" target="_blank" rel="noopener" style="color:#2563eb;text-decoration:underline"><span style="color:#2563eb;text-decoration:underline">example.com</span></a></td></tr></table></td></tr><tr><td height="12" style="height:12px;font-size:1px;line-height:1px">&nbsp;</td></tr><tr><td style="padding:0;font-size:1px;line-height:1px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td width="24" height="24" valign="middle" style="width:24px;height:24px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://www.linkedin.com/in/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/li-2867b2-24.png" width="24" height="24" alt="LinkedIn" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:24px;height:24px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="12" style="width:12px;min-width:12px;font-size:1px;line-height:1px">&nbsp;</td><td width="24" height="24" valign="middle" style="width:24px;height:24px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://x.com/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/x-000000-24.png" width="24" height="24" alt="X" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:24px;height:24px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="12" style="width:12px;min-width:12px;font-size:1px;line-height:1px">&nbsp;</td><td height="24" valign="middle" style="height:24px;padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:24px;mso-line-height-rule:exactly;color:#666666"><a href="https://www.youtube.com/@alex" target="_blank" rel="noopener" style="color:#2563eb;text-decoration:none"><span style="color:#2563eb;text-decoration:none">YouTube</span></a></td><td width="12" style="width:12px;min-width:12px;font-size:1px;line-height:1px">&nbsp;</td><td width="24" height="24" valign="middle" style="width:24px;height:24px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://github.com/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/github-181717-24.png" width="24" height="24" alt="GitHub" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:24px;height:24px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td></tr></table></td></tr></table></td></tr></table></td></tr><tr><td height="12" style="height:12px;font-size:1px;line-height:1px">&nbsp;</td></tr><tr><td style="padding:0;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:15px;mso-line-height-rule:exactly;color:#767676">This email is confidential.</td></tr></table>
```

**stacked**:
```html
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td style="padding:0;font-size:1px;line-height:1px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td style="padding:0;font-size:1px;line-height:1px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td style="padding:0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:19px;mso-line-height-rule:exactly;font-weight:bold;color:#2563eb">Alex Example</td><td width="6" style="width:6px;min-width:6px;font-size:1px;line-height:1px">&nbsp;</td><td width="20" valign="middle" style="width:20px;min-width:20px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><img src="https://linktocard.com/assets/signature-flags/v1/gb-20.png" width="20" height="15" alt="United Kingdom" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:20px;height:15px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></td></tr></table></td></tr><tr><td style="padding:0;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><span style="color:#767676">Sales Manager</span></td></tr><tr><td height="9" style="height:9px;font-size:1px;line-height:1px">&nbsp;</td></tr><tr><td style="padding:0;font-size:1px;line-height:1px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td width="22" valign="middle" style="width:22px;min-width:22px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><img src="https://linktocard.com/i/s3/office-2563eb-16.png" width="16" height="16" alt="Company" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:16px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></td><td colspan="2" valign="middle" style="padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><span style="color:#767676">Example Co</span></td></tr><tr><td width="22" valign="middle" style="width:22px;min-width:22px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="tel:+15550100" style="text-decoration:none"><img src="https://linktocard.com/i/s3/phone-2563eb-16.png" width="16" height="16" alt="Phone" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:16px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="22" valign="middle" style="width:22px;min-width:22px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="tel:+15550100" style="text-decoration:none"><img src="https://linktocard.com/assets/signature-flags/v1/us-16.png" width="16" height="12" alt="United States of America" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:12px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td valign="middle" style="padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><a href="tel:+15550100" style="color:#666666;text-decoration:none"><span style="color:#666666;text-decoration:none">+1 555 0100</span></a></td></tr><tr><td width="22" valign="middle" style="width:22px;min-width:22px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="mailto:alex@example.com" style="text-decoration:none"><img src="https://linktocard.com/i/s3/email-2563eb-16.png" width="16" height="16" alt="Email" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:16px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td colspan="2" valign="middle" style="padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><a href="mailto:alex@example.com" style="color:#666666;text-decoration:none"><span style="color:#666666;text-decoration:none">alex@example.com</span></a></td></tr><tr><td width="22" valign="middle" style="width:22px;min-width:22px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://example.com/" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/web-2563eb-16.png" width="16" height="16" alt="Website" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:16px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td colspan="2" valign="middle" style="padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><a href="https://example.com/" target="_blank" rel="noopener" style="color:#2563eb;text-decoration:underline"><span style="color:#2563eb;text-decoration:underline">example.com</span></a></td></tr></table></td></tr><tr><td height="12" style="height:12px;font-size:1px;line-height:1px">&nbsp;</td></tr><tr><td style="padding:0;font-size:1px;line-height:1px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td width="24" height="24" valign="middle" style="width:24px;height:24px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://www.linkedin.com/in/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/li-2867b2-24.png" width="24" height="24" alt="LinkedIn" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:24px;height:24px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="12" style="width:12px;min-width:12px;font-size:1px;line-height:1px">&nbsp;</td><td width="24" height="24" valign="middle" style="width:24px;height:24px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://x.com/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/x-000000-24.png" width="24" height="24" alt="X" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:24px;height:24px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="12" style="width:12px;min-width:12px;font-size:1px;line-height:1px">&nbsp;</td><td height="24" valign="middle" style="height:24px;padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:24px;mso-line-height-rule:exactly;color:#666666"><a href="https://www.youtube.com/@alex" target="_blank" rel="noopener" style="color:#2563eb;text-decoration:none"><span style="color:#2563eb;text-decoration:none">YouTube</span></a></td><td width="12" style="width:12px;min-width:12px;font-size:1px;line-height:1px">&nbsp;</td><td width="24" height="24" valign="middle" style="width:24px;height:24px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://github.com/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/github-181717-24.png" width="24" height="24" alt="GitHub" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:24px;height:24px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td></tr></table></td></tr></table></td></tr><tr><td height="12" style="height:12px;font-size:1px;line-height:1px">&nbsp;</td></tr><tr><td style="padding:0;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:15px;mso-line-height-rule:exactly;color:#767676">This email is confidential.</td></tr></table>
```

**divider**:
```html
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td style="padding:0;font-size:1px;line-height:1px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td valign="top" style="padding:0 12px 0 0;vertical-align:top;font-size:1px;line-height:1px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td style="padding:0;font-size:1px;line-height:1px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td style="padding:0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:19px;mso-line-height-rule:exactly;font-weight:bold;color:#2563eb">Alex Example</td><td width="6" style="width:6px;min-width:6px;font-size:1px;line-height:1px">&nbsp;</td><td width="20" valign="middle" style="width:20px;min-width:20px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><img src="https://linktocard.com/assets/signature-flags/v1/gb-20.png" width="20" height="15" alt="United Kingdom" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:20px;height:15px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></td></tr></table></td></tr><tr><td style="padding:0;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><span style="color:#767676">Sales Manager</span></td></tr></table></td><td valign="top" style="padding:0 0 0 12px;vertical-align:top;border-left:2px solid #2563eb;font-size:1px;line-height:1px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td style="padding:1px 0 0 0;font-size:1px;line-height:1px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td width="22" valign="middle" style="width:22px;min-width:22px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><img src="https://linktocard.com/i/s3/office-2563eb-16.png" width="16" height="16" alt="Company" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:16px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></td><td colspan="2" valign="middle" style="padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><span style="color:#767676">Example Co</span></td></tr><tr><td width="22" valign="middle" style="width:22px;min-width:22px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="tel:+15550100" style="text-decoration:none"><img src="https://linktocard.com/i/s3/phone-2563eb-16.png" width="16" height="16" alt="Phone" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:16px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="22" valign="middle" style="width:22px;min-width:22px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="tel:+15550100" style="text-decoration:none"><img src="https://linktocard.com/assets/signature-flags/v1/us-16.png" width="16" height="12" alt="United States of America" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:12px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td valign="middle" style="padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><a href="tel:+15550100" style="color:#666666;text-decoration:none"><span style="color:#666666;text-decoration:none">+1 555 0100</span></a></td></tr><tr><td width="22" valign="middle" style="width:22px;min-width:22px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="mailto:alex@example.com" style="text-decoration:none"><img src="https://linktocard.com/i/s3/email-2563eb-16.png" width="16" height="16" alt="Email" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:16px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td colspan="2" valign="middle" style="padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><a href="mailto:alex@example.com" style="color:#666666;text-decoration:none"><span style="color:#666666;text-decoration:none">alex@example.com</span></a></td></tr><tr><td width="22" valign="middle" style="width:22px;min-width:22px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://example.com/" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/web-2563eb-16.png" width="16" height="16" alt="Website" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:16px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td colspan="2" valign="middle" style="padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><a href="https://example.com/" target="_blank" rel="noopener" style="color:#2563eb;text-decoration:underline"><span style="color:#2563eb;text-decoration:underline">example.com</span></a></td></tr></table></td></tr><tr><td height="12" style="height:12px;font-size:1px;line-height:1px">&nbsp;</td></tr><tr><td style="padding:0;font-size:1px;line-height:1px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td width="24" height="24" valign="middle" style="width:24px;height:24px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://www.linkedin.com/in/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/li-2867b2-24.png" width="24" height="24" alt="LinkedIn" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:24px;height:24px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="12" style="width:12px;min-width:12px;font-size:1px;line-height:1px">&nbsp;</td><td width="24" height="24" valign="middle" style="width:24px;height:24px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://x.com/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/x-000000-24.png" width="24" height="24" alt="X" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:24px;height:24px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="12" style="width:12px;min-width:12px;font-size:1px;line-height:1px">&nbsp;</td><td height="24" valign="middle" style="height:24px;padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:24px;mso-line-height-rule:exactly;color:#666666"><a href="https://www.youtube.com/@alex" target="_blank" rel="noopener" style="color:#2563eb;text-decoration:none"><span style="color:#2563eb;text-decoration:none">YouTube</span></a></td><td width="12" style="width:12px;min-width:12px;font-size:1px;line-height:1px">&nbsp;</td><td width="24" height="24" valign="middle" style="width:24px;height:24px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://github.com/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/github-181717-24.png" width="24" height="24" alt="GitHub" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:24px;height:24px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td></tr></table></td></tr></table></td></tr></table></td></tr><tr><td height="12" style="height:12px;font-size:1px;line-height:1px">&nbsp;</td></tr><tr><td style="padding:0;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:15px;mso-line-height-rule:exactly;color:#767676">This email is confidential.</td></tr></table>
```

**bar**:
```html
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td style="padding:0;font-size:1px;line-height:1px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td width="4" bgcolor="#2563eb" style="width:4px;min-width:4px;background-color:#2563eb;font-size:1px;line-height:1px">&nbsp;</td><td valign="top" style="padding:0 0 0 12px;vertical-align:top;font-size:1px;line-height:1px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td style="padding:0;font-size:1px;line-height:1px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td style="padding:0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:19px;mso-line-height-rule:exactly;font-weight:bold;color:#2563eb">Alex Example</td><td width="6" style="width:6px;min-width:6px;font-size:1px;line-height:1px">&nbsp;</td><td width="20" valign="middle" style="width:20px;min-width:20px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><img src="https://linktocard.com/assets/signature-flags/v1/gb-20.png" width="20" height="15" alt="United Kingdom" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:20px;height:15px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></td></tr></table></td></tr><tr><td style="padding:0;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><span style="color:#767676">Sales Manager</span></td></tr><tr><td height="9" style="height:9px;font-size:1px;line-height:1px">&nbsp;</td></tr><tr><td style="padding:0;font-size:1px;line-height:1px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td width="22" valign="middle" style="width:22px;min-width:22px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><img src="https://linktocard.com/i/s3/office-2563eb-16.png" width="16" height="16" alt="Company" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:16px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></td><td colspan="2" valign="middle" style="padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><span style="color:#767676">Example Co</span></td></tr><tr><td width="22" valign="middle" style="width:22px;min-width:22px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="tel:+15550100" style="text-decoration:none"><img src="https://linktocard.com/i/s3/phone-2563eb-16.png" width="16" height="16" alt="Phone" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:16px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="22" valign="middle" style="width:22px;min-width:22px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="tel:+15550100" style="text-decoration:none"><img src="https://linktocard.com/assets/signature-flags/v1/us-16.png" width="16" height="12" alt="United States of America" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:12px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td valign="middle" style="padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><a href="tel:+15550100" style="color:#666666;text-decoration:none"><span style="color:#666666;text-decoration:none">+1 555 0100</span></a></td></tr><tr><td width="22" valign="middle" style="width:22px;min-width:22px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="mailto:alex@example.com" style="text-decoration:none"><img src="https://linktocard.com/i/s3/email-2563eb-16.png" width="16" height="16" alt="Email" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:16px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td colspan="2" valign="middle" style="padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><a href="mailto:alex@example.com" style="color:#666666;text-decoration:none"><span style="color:#666666;text-decoration:none">alex@example.com</span></a></td></tr><tr><td width="22" valign="middle" style="width:22px;min-width:22px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://example.com/" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/web-2563eb-16.png" width="16" height="16" alt="Website" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:16px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td colspan="2" valign="middle" style="padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><a href="https://example.com/" target="_blank" rel="noopener" style="color:#2563eb;text-decoration:underline"><span style="color:#2563eb;text-decoration:underline">example.com</span></a></td></tr></table></td></tr><tr><td height="12" style="height:12px;font-size:1px;line-height:1px">&nbsp;</td></tr><tr><td style="padding:0;font-size:1px;line-height:1px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td width="24" height="24" valign="middle" style="width:24px;height:24px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://www.linkedin.com/in/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/li-2867b2-24.png" width="24" height="24" alt="LinkedIn" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:24px;height:24px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="12" style="width:12px;min-width:12px;font-size:1px;line-height:1px">&nbsp;</td><td width="24" height="24" valign="middle" style="width:24px;height:24px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://x.com/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/x-000000-24.png" width="24" height="24" alt="X" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:24px;height:24px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="12" style="width:12px;min-width:12px;font-size:1px;line-height:1px">&nbsp;</td><td height="24" valign="middle" style="height:24px;padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:24px;mso-line-height-rule:exactly;color:#666666"><a href="https://www.youtube.com/@alex" target="_blank" rel="noopener" style="color:#2563eb;text-decoration:none"><span style="color:#2563eb;text-decoration:none">YouTube</span></a></td><td width="12" style="width:12px;min-width:12px;font-size:1px;line-height:1px">&nbsp;</td><td width="24" height="24" valign="middle" style="width:24px;height:24px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://github.com/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/github-181717-24.png" width="24" height="24" alt="GitHub" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:24px;height:24px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td></tr></table></td></tr></table></td></tr></table></td></tr><tr><td height="12" style="height:12px;font-size:1px;line-height:1px">&nbsp;</td></tr><tr><td style="padding:0;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:15px;mso-line-height-rule:exactly;color:#767676">This email is confidential.</td></tr></table>
```

**compact** (no logo row: compact writes links as text, round 2):
```html
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td style="padding:1px 0 0 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><span style="font-size:15px;line-height:14px;font-weight:bold;color:#2563eb">Alex Example</span><span style="color:#767676">&nbsp;| </span><span style="color:#767676">Sales Manager, Example Co</span></td></tr><tr><td style="padding:0;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><a href="tel:+15550100" style="color:#666666;text-decoration:none"><span style="color:#666666;text-decoration:none">+1 555 0100</span></a><span style="color:#767676">&nbsp;| </span><a href="mailto:alex@example.com" style="color:#666666;text-decoration:none"><span style="color:#666666;text-decoration:none">alex@example.com</span></a><span style="color:#767676">&nbsp;| </span><a href="https://example.com/" target="_blank" rel="noopener" style="color:#2563eb;text-decoration:underline"><span style="color:#2563eb;text-decoration:underline">example.com</span></a><br><a href="https://www.linkedin.com/in/alex" target="_blank" rel="noopener" style="color:#2563eb;text-decoration:none"><span style="color:#2563eb;text-decoration:none">LinkedIn</span></a><span style="color:#767676">&nbsp;| </span><a href="https://x.com/alex" target="_blank" rel="noopener" style="color:#2563eb;text-decoration:none"><span style="color:#2563eb;text-decoration:none">X</span></a><span style="color:#767676">&nbsp;| </span><a href="https://www.youtube.com/@alex" target="_blank" rel="noopener" style="color:#2563eb;text-decoration:none"><span style="color:#2563eb;text-decoration:none">YouTube</span></a><span style="color:#767676">&nbsp;| </span><a href="https://github.com/alex" target="_blank" rel="noopener" style="color:#2563eb;text-decoration:none"><span style="color:#2563eb;text-decoration:none">GitHub</span></a></td></tr><tr><td height="9" style="height:9px;font-size:1px;line-height:1px">&nbsp;</td></tr><tr><td style="padding:0;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:15px;mso-line-height-rule:exactly;color:#767676">This email is confidential.</td></tr></table>
```

### 2.3 The raise and the word (logo block only; side, medium, slider 24, LinkedIn, X and Instagram)

Default (`logo_min_instagram` = `raise`): E = 30, G = 15, max(V, G) = 15:
```html
<tr><td height="15" style="height:15px;font-size:1px;line-height:1px">&nbsp;</td></tr><tr><td style="padding:0;font-size:1px;line-height:1px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td width="30" height="30" valign="middle" style="width:30px;height:30px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://www.linkedin.com/in/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/li-2867b2-30.png" width="30" height="30" alt="LinkedIn" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:30px;height:30px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="15" style="width:15px;min-width:15px;font-size:1px;line-height:1px">&nbsp;</td><td width="30" height="30" valign="middle" style="width:30px;height:30px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://x.com/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/x-000000-30.png" width="30" height="30" alt="X" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:30px;height:30px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="15" style="width:15px;min-width:15px;font-size:1px;line-height:1px">&nbsp;</td><td width="30" height="30" valign="middle" style="width:30px;height:30px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://www.instagram.com/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/instagram-ff0069-30.png" width="30" height="30" alt="Instagram" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:30px;height:30px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td></tr></table></td></tr>
```

With `logo_min_instagram` = `word`: E = 24, G = 12:
```html
<tr><td height="12" style="height:12px;font-size:1px;line-height:1px">&nbsp;</td></tr><tr><td style="padding:0;font-size:1px;line-height:1px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td width="24" height="24" valign="middle" style="width:24px;height:24px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://www.linkedin.com/in/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/li-2867b2-24.png" width="24" height="24" alt="LinkedIn" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:24px;height:24px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="12" style="width:12px;min-width:12px;font-size:1px;line-height:1px">&nbsp;</td><td width="24" height="24" valign="middle" style="width:24px;height:24px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://x.com/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/x-000000-24.png" width="24" height="24" alt="X" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:24px;height:24px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="12" style="width:12px;min-width:12px;font-size:1px;line-height:1px">&nbsp;</td><td height="24" valign="middle" style="height:24px;padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:24px;mso-line-height-rule:exactly;color:#666666"><a href="https://www.instagram.com/alex" target="_blank" rel="noopener" style="color:#2563eb;text-decoration:none"><span style="color:#2563eb;text-decoration:none">Instagram</span></a></td></tr></table></td></tr>
```

---

## 3. Interfaces

### 3.1 `src/config.ts` (order A)

In `SIGNATURE`: `socialIconPx` is removed (with its comment; nothing serves 42 any more); `logoNetworkMinPx` becomes
`{ instagram: 30, linkedin: 21, facebook: 16 }`; `logoNetworkClearRatio` becomes `{ linkedin: 0.3 }`; comments:
```ts
  // the smallest logo height a network's rules allow (spec-round4.md 1.1, 1.2): LinkedIn 21 px on its [in] square,
  // Instagram the owner's 30, Facebook 16; below it the whole logo row is raised, or that network is a word
  logoNetworkMinPx: { instagram: 30, linkedin: 21, facebook: 16 },
  // clear space around a logo as a share of its height: half by default; LinkedIn "2x the i-stroke" (official via
  // search; measured 0.295 on its files, spec-round4.md 1.1). The gap between logos is the largest of these.
  logoClearRatio: 0.5, logoNetworkClearRatio: { linkedin: 0.3 },
  // LinkedIn's logo from LinkedIn's own files, the [in] square only (owner, 2026-12-17); false: a word, and
  // /i/s2/li* answers 404
  linkedinLogo: true,
```
and every `/i/s1/` in comments of `src/config.ts`, `src/types.ts` and `wrangler.toml` becomes `/i/s2/`.

### 3.2 `src/signature/icon-catalog.ts` (order A)

- `ICON_SET = 's2'`; the header comment says that `s2` replaced `s1` before production (spec-round4.md 1.5) and never
  changes.
- `art` gains `crop: { x, y, w, h }` and `side` (1.1). Glyphs: round 2's 19 in their order (the link icon's file now
  has the fitted viewBox), then `li`, `liblack`, `liwhite` (1.1). The `linkedin*` ids are gone.
- `glyphSizes(glyph)`: contact `contactIconPx`; others every whole size from max(`logoMinPx`, `glyphMinPx(glyph)`) to
  `logoMaxPx`.
- `glyphWidth` is removed (every glyph is square). `glyphServed`, `glyphMinPx`, `glyphClearRatio`, `colourAllowed`
  unchanged.

### 3.3 Generator and generated modules (order A)

`scripts/build-signature-icons.ts`: `artAlpha` becomes `artSquare(glyph)` (1.1 steps 1 to 3, cached per file);
`rasterGlyph` draws art glyphs from it (square), two-tone glyphs with 1.5's rim rule; the committed-recipe check of
`--check` and of a run applies to `s2` from now on (the first run writes all 323). `icon-data.ts`: `ICON_RECIPES` and
`ICON_BYTES` for exactly the glyphs and sizes of 3.2. `site/public/assets/js/signature-icon-data.js`:
`iconSet: 's2'`; `logos` as before; each glyph as before **without `widths`**; LinkedIn's three under their new ids.

### 3.4 The route (order A)

`src/routes/images.ts` registers `signatureIconHandler` on `/s2/:file` (no longer on `/s1/:file`); `parseIconFile`
unchanged apart from the catalogue; ETag `"s2-..."`; everything else as round 2.

### 3.5 Page modules (order B)

`signature-core.js`:
- `SPACING` (exported, frozen): `{ small: { fs: 12, line: 16, nameFs: 14, nameLine: 17, block: 8, compactNameLine: 12 },
  medium: { fs: 13, line: 18, nameFs: 15, nameLine: 19, block: 9, compactNameLine: 14 }, large: { fs: 14, line: 20,
  nameFs: 16, nameLine: 21, block: 10, compactNameLine: 16 } }`; `BOX_ROW_GAP = 6`. A test checks it against `SIZES`
  (nameLine = line + 1, block = line / 2, compactNameLine = line - 4, nameFs = fs + 2).
- `socialNetworks(iconData)`: LinkedIn's logo is `'li'` while `logos.linkedinLogo`.
- `LOGO_MIN_CHOICES = ['raise', 'word']` (default `raise`; anything else `raise`).
- `logoEntries` per 1.2: words decided first (no logo; below the slider's minimum with `word`; dark `word`), then E,
  then every entry at E (`px = w = E` for logos; words `w` as round 2), then G. No `glyph.widths` (gone).
- New export `logoRowSize(data, options) -> { px, slider, raisedBy: [{ id, name, minPx }] }`: E, the slider value, and
  the networks that raise E (below the slider's minimum, drawn as logos), in link order; `{ px: slider, slider,
  raisedBy: [] }` when no logo row is drawn.
- `belowMinimum`, `darkLogos`, `whiteVersion`, `resolveLogo`, `officialColourNetworks`, `signaturePictures`,
  `buildPlainText`: unchanged contracts (LinkedIn's ids per 1.1).
- `assemble` per section 2. Removed: `COLUMN_LEFT_PADDING`, `PICTURE_RIGHT_PADDING`, `DISCLAIMER_TOP_PADDING`,
  `FIRST_ROW_SPACER`, LEAD, TRAIL and the LinkedIn spacers. `LOGO_ROW_MAX_PX`, `ICONS_PER_ROW`, `WORD_EM` and the
  `beside` widths stay; rows per 1.6.

`signature-messages.js`: W-I81, W-I81s (changed), W-I85, W-I85s (new), exactly as wording.md "Round 4".

`signature.js`: after the W-I81 note, `#sig-logo-raise-note` shows W-I85s / W-I85 (`counted(raisedBy.length, ...)`)
with `px = many(E, COUNT.px)`, `slider = many(s, COUNT.px)`, `names` = the raisers' names joined with ", " (as
W-I90), while `px > slider`; hidden otherwise. Nothing else in the script changes for round 4 (the fit of 1.4 stays).

`signature-look.js`: unchanged unless its tests need the new HTML.

### 3.6 Page markup, tokens (order B) and the texts about LinkedIn's files (order A)

Page (`site/pages/tools/email-signature-generator.html`), in `#sig-logo-min`, after `#sig-logo-min-note`:
```html
<p class="hint" id="sig-logo-raise-note" hidden></p>
```
and in each of its two fieldsets the radios become (LinkedIn shown; Instagram the same with its token):
```html
<label><input type="radio" name="logo_min_linkedin" value="raise" checked><span>All logos at least [[signature.raw.logoNetworkMinPx.linkedin]] pixels</span></label><label><input type="radio" name="logo_min_linkedin" value="word"><span>As a word</span></label>
```
W-D3 item 5 and W-F7 as changed in wording.md "Round 4". No CSS change (the note uses `hint`). New raw tokens in
`scripts/signature-site-tokens.ts`: `signature.raw.logoNetworkMinPx.linkedin` and `signature.raw.logoNetworkMinPx.instagram`.

`scripts/signature-icons/linkedin/NOTICE` (order A), exactly:
```
LinkedIn logo files

LI-In-Bug.png, InBug-Black.png and InBug-White.png are LinkedIn's trademark artwork, unmodified, from LinkedIn's
brand kit. The owner of this repository downloaded them after accepting LinkedIn's brand terms and provided them on
2026-12-17. They are used under those terms, only to draw the LinkedIn logo of the email signature tool
(scripts/build-signature-icons.ts). The licence of this repository does not cover them.

The files here are kept unmodified. The generator uses only the [in] square of each: at the owner's decision of
2026-12-17 the registered-trademark sign beside the square is cropped off, because it cannot be read at email
signature sizes. Nothing else is changed: the square keeps LinkedIn's shape, colour and proportions, scaled down.
```

`SOURCES.md` LinkedIn section: the table gets the crop box, the canvas side and the dropped pixels of 1.1; the
sentence on scaling becomes the recipe of 1.1 (the registered mark cropped off at the owner's decision, nothing else
changed); the rules table: minimum row "21 px, the [in] square is the whole picture"; clear-space row "2x the i-stroke
(official via search): `logoNetworkClearRatio.linkedin` 0.3, measured 0.295"; "not the most prominent" row "every
logo is the same size (spec-round4.md 1.2)"; a new row "Registered mark: shown unless too small to be legible
(official via search); cropped off, it cannot be read at signature sizes; no text found that allows or forbids
cropping the provided file (spec-round4.md 1.1)". The two-tone paragraph gets 1.5's rim rule; the `own/link.svg` row
its viewBox. README "Licences and attribution", LinkedIn line: "The generator uses only the [in] square of each file:
the registered-trademark sign is cropped off at the owner's decision (2026-12-17), nothing else is changed; section 3a
of the served licence file says so." Served licence file section 3a: W-I71 (changed), wrapped at the file's width.

---

## 4. Wording (drafts in wording.md, "Round 4")

Changed: W-I81, W-I81s, W-I84, W-D3 item 5, W-F7, W-I71. New: W-I85, W-I85s. Unchanged and still true: W-I23, W-I24,
W-I70, W-I80, W-I82, W-I83, W-I90 to W-I96, W-P14, W-I61. wording.md "Round 4" also lists, for item 6, every
visitor-visible draft that round 3 and round 4 added or changed with its current text (the final stage checks each
against the code and sends that list).

---

## 5. Tests

### 5.1 Order A (Node `tests/node/signature-icons.test.ts`, Workers `tests/signature-icons-route.test.ts`)
1. Catalogue: 22 glyphs: round 2's 19 in order, then `li`, `liblack`, `liwhite` with 1.1's fields (crop, side);
   `ICON_SET` `s2`; no glyph id starts with `linkedin`.
2. The three files' sha256 as round 3; each has 3 parts; the largest part's box equals `art.crop`, `side` = max(w, h);
   dropped pixels 1,849, 750, 747; no `LI-China-In-Bug.png` and no `.zip` under `linktocard/`; `NOTICE` holds 3.6's text.
3. Sizes: contact 14, 16, 18; `link` and the eight networks 16 to 40; Instagram 30 to 40; `li*` 21 to 40; no 42.
4. Pins: `icons-s2-sha256.json` has exactly the key set of 1.5 (560 keys, derived in the test from the catalogue, not
   typed) and every PNG matches; the two `icons-s1*` files no longer exist.
5. Every PNG: `2px x 2px` (square), every visible pixel the requested colour (two-tone: the colour mixed with white by
   the palette's white share); LinkedIn's alpha within 9 of an independent float area average of the cropped square
   (largest part only). A pure-JS port of AUD's halo and blur checks (from
   `analyseGlyph` in AUD `measure.cjs`): 0 halo pixels on `#ffffff` and `#121212` and 0 blur pixels for every glyph at
   every size; every logo's ink centred within 0.5 device px; LinkedIn's and the link icon's larger ink dimension at
   least 0.99 of the side.
6. `ICON_DATA`: `iconSet` `s2`; `logos` equals the config; each glyph's fields equal the catalogue's; no `widths`;
   `bytes` have exactly the served sizes; `--check` reports nothing.
7. Route: 200 with the pinned bytes and `etag` `"s2-..."` for `li-2867b2-21`, `liblack-000000-30`, `liwhite-ffffff-40`,
   `facebook-0866ff-24`, `x-000000-16`, and `link-0f766e-17` (200 and length); the not-found answer for
   `/i/s1/x-000000-36.png`, `/i/s1/linkedin-2867b2-36.png`, `/i/s2/linkedin-2867b2-36.png`, `li-2867b2-20`,
   `li-0a66c2-24`, `liblack-2867b2-24`, `instagram-ff0069-29`, `x-000000-42`, `x-000000-15`, `x-000000-41`;
   `parseIconFile(file, { linkedinLogo: false })` refuses the three `li*` glyphs.
8. The served licence file's section 3a is W-I71 (changed); README has the new LinkedIn line.

### 5.2 Order B (Node; `tests/node/page-scripts-safari15.test.ts` must pass; no localStorage)
1. HTML: the five examples of 2.2 and the two snippets of 2.3 byte for byte (new fixtures
   `tests/node/fixtures/signature/core/round4-{side,stacked,divider,bar,compact,raise,word}.html`); round 2's and
   round 3's HTML fixtures are replaced by round 4's output (the structure changed everywhere; nothing is in
   production). Preview form as round 2 (`href="#"`, `tabindex="-1"`, root-relative `/i/s2/`).
2. Core: `SPACING` against `SIZES`; `logoRowSize` and the row for 1.2's seven examples (E, G, raisers); dark `word`
   does not raise; `raise` and anything unknown read as `raise`; LinkedIn's colour table with `li`, `liblack`,
   `liwhite`; LinkedIn a word when the switch is off; rows balanced (n = 1 to 15 items at E 16, 24, 36, 40, with and
   without a picture in side, bar and divider, words included): counts differ by at most 1, never increasing, each row
   within the room.
3. `signaturePictures` lists `/i/s2/` addresses at E (Instagram at 30 for slider 24, LinkedIn at 21 for slider 16 with
   Instagram a word), with their bytes; the meter counts them; SHRINK's `ourPicture` recognises `/i/s2/li-2867b2-24.png`
   and not `/i/s1/...` or `/i/s2/linkedin-...`.
4. Messages: W-I81, W-I81s, W-I85, W-I85s equal their wording.md drafts; the page shows W-I85s / W-I85 exactly while
   E > slider, with the raisers named, and hides it otherwise; the radios' values are `raise` and `word` and their
   labels W-I84 with the tokens resolved (21 and 30).
5. R4: for BUILD's frame and both SHRINK frames: drawn below 100% shows its own W-P14 with the percent; fitting hides it.
6. **Alignment test** (new `tests/node/signature-alignment.test.ts`), a pure-JS check (htmlparser2 and domhandler, the
   repository's own dependencies) of `buildSignature` output over five layouts x three text sizes x slider 16, 21, 24,
   30, 36, 40 x three link sets (AUD sets A and B, and A with Instagram and LinkedIn as words) x with and without the
   picture, the name flag, a contact flag and a two-line address (about 1,000 signatures):
   - every logo `<img>` in a row has the same `width` and `height`, equal to each other and to E; every logo cell
     `width="E" height="E"`; every word cell `height="E"` and `line-height:Epx` with the exact rule;
   - every gap cell of every logo row has the same width, G, and G is 1.6's formula; every row's first cell is a logo or
     word cell (no lead cell); row counts balanced as above;
   - every picture cell (a cell holding an `<img>` of `/i/s2/`, of the flags, or the picture) holds exactly one `<img>`
     and no text, has `valign` and `vertical-align` (`middle`; `top` for the main picture), `font-size:1px;line-height:1px`
     and no `mso-line-height-rule`; the picture marker's cell (2.1) is the one cell with text and no exact rule; its `<img>` has `width`, `height`, `border="0"` equal to its style, `display:block`,
     `border:0` and no margin;
   - no ancestor `<td>` of an `<img>` has `mso-line-height-rule` or a line height above 1 px;
   - every cell with text has a px `font-size`, a px `line-height` and `mso-line-height-rule:exactly`, and no `<img>` or
     `<table>` inside (a cell whose only text is `&nbsp;`, such as a spacer, gap or empty cell, is not a text cell); no
     `<td>` has two tables, or text and a table;
   - for every row with a contact icon or flag: the text cell's line height minus the picture's height is even and at
     least 0; for the name flag: the name cell's line height minus 15 is even;
   - every spacer row matches SPACER with N from 1.6's gap table for those settings; no `em`, `%`, unitless or
     `normal` line height anywhere; no `style` element, no `class` attribute;
   - polish 3: a layout of several columns has one row in its table (nothing below spans its columns); no cell of it has
     `colspan`; the disclaimer is a row of the outer table, without `colspan`; a wrapper holds exactly the layout, the
     spacer and the disclaimer. `signature-core.test.ts` checks that the wrapped layout is byte for byte the layout
     without a disclaimer, for a short and a 221-character disclaimer.
7. Wording and switch tests as round 3 (the LinkedIn sentences only while `linkedinLogo` is true, now W-D3 item 5 and
   W-F7 as changed).

### 5.3 Targets for AUD `measure.cjs` (the lead runs it after both orders; Chromium, device pixel ratio 1 and 2)
Every target of AUD `issues.md` at **0 issues**: a.size, a.row-line, a.gaps-even (words included), a.words, a.rows,
a.ink, b.gap-G (horizontal and between rows = G), c.centre, c.integer, c.parity, c.html, d.cross-layout, d.line-boxes,
d.pitch, e.2x, e.halo, e.blur, f.overlap, f.clip, f.lines, f.page, R4.note; e.position 0 for tops, and for left edges
everywhere but divider's right column (1.6, reported as information). Three changes to `measure.cjs` first (outside
the repository): its rule `picture-cell-zero` accepts `font-size:1px;line-height:1px` (1.6, M5); e.position skips the
left edge of pictures in divider's right column; d.cross-layout compares compact only on the gaps it has (line pitch
and the disclaimer).

**Polish 1** (AUD `measure.cjs` extended; the lead's runs use it): d.line-boxes compares a line box with its text
cell's line height (the strut the exact rule fixes; compact's name span has its own smaller one inside the line);
e.position also reports as information, not as a miss, the left edge of the name flag and of a logo after a word (1.6,
pixel grid); new target **f.cells**: every cell with a `width` attribute is drawn at least that wide, in the frame
matrix and on the real page (desktop 1280 and iPhone 13); new information **info.wrap**: on the real page, an icon or
flag whose text wraps (a phone) is centred on the wrapped lines (7.2). `PAGEONLY=1` runs only the page checks and
`DESKTOP_DPR=2` takes the desktop page at device pixel ratio 2 (the owner's screenshots).

**Polish 2** (AUD `measure.cjs` extended again): variant sets reach what sets A and B did not: C (set B with short
labels and flags, names in boxes, the button, a two-line address), D (set A with icons, a two-line address, the social
links as text and the call to action as a link, no picture) and E (set A with no contact marks and no flags, so the
contact block is one text cell, on `#121212` with X in its white version and GitHub as a word), five layouts, three
text sizes, DPR 1 and 2 (C and D at logo 24, E at 16 and 36): 120 more renders. New target **f.baselines**: in divider
every line of the left column shares its baseline with the line beside it on the right (0.5 px; the name line within
1 px, information `info.baselines`, 1.6). New target **d.boxes**: rows of boxes have one box height, 6 px between
boxes and between rows (measured on the visible border: a collapsed border's cell rect runs through its middle) and one
left edge. Two corrections of the measurement itself: in divider the company under the title is the left column's, not
a contact line (it had split d.pitch when the contact block has no company row), and a bordered box is not a word of the
logo row. `SETS=C,D,E` runs only the named sets.

**Polish 3** (AUD `measure.cjs` extended again): new target **f.columns**: the cells of the layout row (picture cell,
name column, text column) are exactly as wide as what they hold plus their padding and border (collapsed borders
counted half on each side). New variant set **L** (set A, logo 24, light, a 276-character disclaimer; in the default
run): it found the disclaimer widening the columns (1.6, polish 3: all 18 renders of side, divider and bar). New opt-in sets
**F-<font>** and **N-<font>** (`SETS=FONTS`: the ten font stacks as the text font, and as the name font beside Arial;
set A, logo 24, light, 600 renders): they found the same defect with Courier New (e.position, f.columns: 10 of its 12
renders of side and bar, at the audit's short disclaimer) and, as
information, the two font cases of 7.2. a.rows also checks that every logo row starts on its column's left edge (no
lead cell). The page checks and `SHOTS=1` now run set B too (`PAGESETS`, default `A,B`; screenshots of set B end in
`-setB`): with set A the 16 and 24 px screenshots are identical, because Instagram raises the row to 30 (1.2); set B has
no network with a minimum above 16, so its screenshots show the logos at 16, 24 and 36.

---

## 6. Work orders

A runs first and commits; B starts from A's commit (B's tests and the page may fail on A's commit: `ICON_DATA` loses
`widths`, LinkedIn's ids change). Files are disjoint. Every shell starts with `export TMPDIR=/tmp/claude-0/t/sig-r4-<order>`
(mkdir -p); never set `NODE_USE_ENV_PROXY`. Each order commits its own work on `signature-1216`, the message ending
with the two attribution lines; nothing is pushed or deployed; no rebase, reset --hard or force. Targeted tests while
working; the full suite once, by the lead at the end.

### 6.1 Order A: LinkedIn square, icon set `s2`, catalogue, config, route, pins, sources

Files: `scripts/build-signature-icons.ts`, `scripts/signature-icons/own/link.svg`,
`scripts/signature-icons/linkedin/NOTICE`, `scripts/signature-icons/SOURCES.md`, `src/signature/icon-catalog.ts`,
`src/signature/icon-data.ts` (generated), `src/signature/route.ts`, `src/signature/icon-png.ts` (comments),
`src/routes/images.ts`, `src/types.ts` (comment), `src/config.ts`, `wrangler.toml` (comments only),
`site/public/assets/js/signature-icon-data.js` (generated), `site/public/assets/signature-licences.txt`,
`tests/node/fixtures/signature/icons-s2-sha256.json` (new), `icons-s1-sha256.json` and `icons-s1-r3-sha256.json`
(deleted), `tests/node/signature-icons.test.ts`, `tests/signature-icons-route.test.ts`, `README.md` (licences, the
route's paragraphs, the variable row, the file tree line), `GO-LIVE.md` section 22 (the rules on `s1` become `s2`; a
"Round 4" paragraph: `s2` replaced `s1` before production because of 1.5's halo, `/i/s1/` answers 404, LinkedIn is the
[in] square `li*` at 21 to 40 px with clear space 0.3, the registered mark cropped off at the owner's decision, and the
open question to LinkedIn; the curl check becomes `/i/s2/phone-0f766e-16.png` with etag `"s2-phone-0f766e-16"`), and
in `reports/email-signature-tool/wording.md` only the "In the code" cell of W-I71 (changed).

### 6.2 Order B: signature HTML, notes, page, tests

Files: `site/public/assets/js/signature-core.js`, `signature-messages.js`, `signature.js`, `signature-look.js` and
`signature-meter.js` (only if needed), `site/pages/tools/email-signature-generator.html`,
`site/public/assets/css/signature.css` (only if needed), `scripts/signature-site-tokens.ts`,
`tests/node/signature-core.test.ts`, `signature-alignment.test.ts` (new), `signature-look.test.ts`,
`signature-messages.test.ts`, `signature-page.test.ts`, `signature-site.test.ts`, `signature-shrink.test.ts`,
`signature-meter.test.ts`, `signature-invariants.test.ts`, `signature-own-output.test.ts` (as needed), their fixtures
under `tests/node/fixtures/signature/` (not the pins), and in `wording.md` only the "In the code" cells of the round 4
rows other than W-I71.

### 6.3 After both orders (the lead)

`npm test` once, `npm run typecheck`, the off build (`SITE_FEATURES=previews npm run build:site`: no `signature` in
`site/dist` names or `_headers`); a review; AUD `measure.cjs` with 5.3's changes against `npm run dev` (targets 5.3),
`SHOTS=1` for the owner's screenshots (light and dark, 16, 24 and 36 px, desktop 1280 and iPhone 13, every layout);
the wording list of item 6 from wording.md "Round 4" checked against the code.

---

## 7. Owner notes

### 7.1 For the owner's decision or information
- LinkedIn's registered mark: LinkedIn's guidelines (via search) let the logo go without it when it cannot be read,
  which is the case at every signature size; no LinkedIn text found allows or forbids cropping the provided file.
  LinkedIn could confirm (trademarkrequest@linkedin.com). Built as decided. Which symbol: LinkedIn's logo page (via
  search) gives the ® version to "digital materials served on product microsites and ads" and the ™ version to "print
  and digital materials not served on sites like emails, case studies, and presentations", so on a plain reading LinkedIn's
  rule for emails names the ™ artwork, while the [in] files supplied carry the ® (the sentence can be read more than one
  way). With the crop neither is shown, which LinkedIn's legibility exception allows; if a symbol is ever wanted in emails
  it would be the ™ artwork (ask LinkedIn), not the ® file (BRA-1).
- LinkedIn's minimum is now 21 px: the [in] is 20.96 px tall in a 21 px picture (anti-aliasing; less than a tenth of a
  device pixel). If an exact 21 px [in] is wanted, the minimum would be 22 again.
- LinkedIn's clear space is now LinkedIn's own "2x the i-stroke" (about 0.3 of the logo), not the third-party "one
  [in]"; the gaps are set by Instagram's and Facebook's half-size rule anyway.

### 7.2 Unconfirmed or not done
- No mail app was tested (1.6). The markup follows the rules found for Gmail, Outlook and Apple Mail; Outlook classic
  may still add about 1 px after each block (F13) and round by 1 px at 120 DPI (F9). With a flag after the name, that
  1 px may also fall between the name and the title in Outlook classic, and in divider the left column's lines below
  the name would then sit about 1 px below the lines beside them (EMA-1; not removed, because the alternative moves the
  flag away from the name in every browser when the title is longer than the name: 1.6).
- Clear space beside the column: a picture, bar or divider line stays 12 px from the logos, as in rounds 2 and 3; above
  24 px Instagram's and Facebook's half-size clear space would ask for more on that side.
- Every brand rule still rests on search summaries (brand.md: no brand page could be opened from this session).
- Wrapped lines on a phone (polish 1, found on the real page at iPhone 13 width): when a contact line or the name is
  longer than the column (a long address, "+44 7700 900123" beside a picture, divider's name), the text wraps and its
  icon or flag is centred on the wrapped lines, not on the first line (valign middle). Every email-safe way to pin it to
  the first line breaks something in Outlook for Windows: top padding on the picture cell is copied to the text cell
  of the row (F11), a nested table per picture adds Word's paragraph after it (F13: about 1 px per contact line) and
  about 300 characters per row, and a row span leaves an empty row Word draws 1 to 2 px tall. Fewer wraps would need a
  change of the text (for example no-break spaces inside phone numbers, or a name that never wraps): not built, the
  owner's decision.

- Fonts other than Arial (polish 3, AUD sets `F-<font>` and `N-<font>`; the fonts are this machine's stand-ins: Inter
  for Segoe UI, the system font, Verdana, Tahoma and Trebuchet MS, Liberation Mono for Courier New, DejaVu Serif for
  Georgia): every target holds with every stack but two, both information. (1) Compact's first line: with Inter (for
  Segoe UI and the system stack) and with Courier New as the name font at the small size, the name's text box (the
  font's ascent and descent, not its ink) reaches 1 px outside the first line's cell in 13 of 60 compact renders, as
  polish 1 found for Segoe UI; the letters stay inside. (2) Divider with a name font other than the text font: the
  name's baseline is up to 2 px from the first line beside it (Courier New: 3 of 30 renders; within 1 px otherwise).
  Where the baseline sits in a fixed line height depends on the font's own ascent and descent, which the HTML cannot
  know (the reader's font): no email-safe markup aligns baselines across divider's two columns for every font.

### 7.3 Risks
- Size: the new structure adds about 15% to the HTML (side example 8,852 characters against 7,714 in round 3; the
  one-column wrapper of polish 3 is 195 of them, only with a disclaimer and several columns). A large
  signature passes Gmail's reported 10,000 characters sooner; the meter shows it, as before.
- Every `/i/s1/` address stops working: staging signatures made before round 4 lose their icons (staging only).
