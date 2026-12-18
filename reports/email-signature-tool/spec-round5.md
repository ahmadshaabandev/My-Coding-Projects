# Email signature tool, round 5: addendum to the build spec (no logo minimums)

Written 2026-12-17 for branch `signature-1216` (head `2b74d79` when the round started; round 4 is on staging as version
`a5eb91a1` built from `bf88295`), staging only, nothing in production. It adds to `spec.md`, `spec-round2.md`,
`spec-round3.md` and `spec-round4.md` and wins where they differ. Paths are relative to `linktocard/` unless they start
with `reports/`. "AUD" is the round 4 audit folder
`/tmp/claude-0/-home-user-My-Coding-Projects/70f133a4-117f-556d-9972-d1c5365e2e92/scratchpad/sig-r4/audit/`; "SHOTS4" is
`/tmp/claude-0/-home-user-My-Coding-Projects/70f133a4-117f-556d-9972-d1c5365e2e92/scratchpad/sig-r4/staging-shots/`;
"R5" is `/tmp/claude-0/-home-user-My-Coding-Projects/70f133a4-117f-556d-9972-d1c5365e2e92/scratchpad/sig-r5/`; "PROTO5" is
`R5/spec/proto/`, a patched copy of `linktocard/` made for this addendum (config and catalogue changed as in 2.1 and 2.2,
generator run; nothing in the repository was touched). Its scripts are the measurements quoted here: `check-r5.mts`
(pins and the audit's glyph checks), `li-letters.mts` (LinkedIn's letters), `li-a5.mts` (LinkedIn against a float area
average), `core-r5.mts` (the signature HTML), with their outputs `new-pins.json`, `added-figures.tsv`,
`round5-logos-16.html` and `round5-logos-24.html`. Every visitor-visible sentence named here is a draft in
`reports/email-signature-tool/wording.md`, section "Round 5"; none is approved.

**What the owner asked** (2026-12-17, verbatim, after round 4's screenshots, where the screenshot script had set
Instagram to "As a word" at 16 and 24 px and the raise-default sheet showed every logo raised to 30 px):
"Insta should has a logo too. And logo minimum size looks big, can you make minimim size smaller?"
Asked which minimum, after being told that Instagram's guidelines say never smaller than 29 px and that going below
breaks them, the owner chose, verbatim: "No minimums at all - Every logo, LinkedIn included, follows the slider from
16 px. Breaks both Instagram's 29 px and LinkedIn's 21 px guidelines; no raise note ever shows."

**What this round reverses:** spec-round4.md 1.2 (decision 2: below a network's minimum the whole row is raised to it,
"As a word" second), its notes W-I81, W-I81s, W-I82, W-I83, W-I84, W-I85 and W-I85s, the examples of 2.3, the
`logoRowSize`, `belowMinimum` and `LOGO_MIN_CHOICES` interfaces of 3.5 and the markup and tokens of 3.6 that serve them;
spec-round4.md 1.1 "Minimum: 21 px" and spec-round3.md 1.2's per-network minimum sizes (30 for Instagram, 16 for
Facebook). Everything else of round 4 stays (1.5 below).

---

## 1. Decisions (lead rulings R1 to R6)

### 1.1 No minimums (R1)

Every logo of the signature is drawn at **E = the slider's value** (`logoPx`, 16 to 40, default 36 unchanged), always,
for every network, LinkedIn and Instagram included. Nothing raises the row, nothing turns a logo into a word because
of its size, and no note about a smallest size exists. Removed entirely:

- `SIGNATURE.logoNetworkMinPx` (Facebook's 16 equals `logoMinPx`, so it goes too), `glyphMinPx` of the catalogue, the
  `minPx` field of each glyph in the page module (`ICON_DATA.logos.minPx`, the slider's lower end, stays);
- in `signature-core.js`: `LOGO_MIN_CHOICES`, `MIN_NETWORKS`, `logoMinOf`, the option `logoMin` (in `DEFAULT_OPTIONS`,
  in `settings` and in `normalizeFields`), the `below` and `minPx` fields of the row's entries, the raise, `raisedBy`,
  **`logoRowSize`** (removed rather than kept as a helper that returns the slider's value: its only caller in the page
  was the raise note, which goes; tests read E from the HTML instead), **`belowMinimum`**, and `smallestTilePx` with
  the `tilePx` field of `darkLogos` (1.4);
- on the page: the block `#sig-logo-min` (the note `#sig-logo-min-note`, the raise note `#sig-logo-raise-note`, and the
  fieldsets `#sig-logo-min-linkedin` and `#sig-logo-min-instagram` with their radios `logo_min_*`, legends W-I83 and
  options W-I84); in `signature.js` everything that filled them and the `logo_min_*` fields of `collect()`; in
  `signature-messages.js` W-I81, W-I81s, W-I82, W-I85 and W-I85s; the two tokens
  `signature.raw.logoNetworkMinPx.linkedin` and `.instagram`.

**Examples** (medium text, side, no picture, the flags of 2.5; LinkedIn, X and Instagram; G = ceil(E x 0.5), LinkedIn's
0.3 never wins; V = 9):

| Slider | E | G | Spacer above the row, max(V, G) | Logos written | Round 4 wrote (default "raise") |
|---|---|---|---|---|---|
| 16 | 16 | 8 | 9 | `li-2867b2-16`, `x-000000-16`, `instagram-ff0069-16` | E 30, G 15, W-I81 and W-I85 shown |
| 20 | 20 | 10 | 10 | `li-2867b2-20`, `x-000000-20`, `instagram-ff0069-20` | E 30 |
| 24 | 24 | 12 | 12 | `li-2867b2-24`, `x-000000-24`, `instagram-ff0069-24` | E 30 |
| 29 | 29 | 15 | 15 | `li-2867b2-29`, `x-000000-29`, `instagram-ff0069-29` | E 30 |
| 36 | 36 | 18 | 18 | `li-2867b2-36`, `x-000000-36`, `instagram-ff0069-36` | the same |

Measured with PROTO5 `core-r5.mts` (round 4's core, unchanged, run on PROTO5's page module, where no glyph has a
`minPx`, which is what round 5's core does by construction): the five round 4 examples of spec-round4.md 2.2 (no
Instagram) are byte-identical to their fixtures; the side signature with LinkedIn, X and Instagram is 7,798 characters
at 16 px and 7,808 at 20 to 36 px.

### 1.2 A stray `logoMin` is ignored (R1)

Nothing reads it any more: `settings()` builds its result from the keys it knows, so an option `logoMin` (an old caller,
a test, a direct core call) is dropped without error, and `normalizeFields` no longer reads any `logo_min_*` field, so
such a field in the form data changes nothing. `buildSignature(data, { ...options, logoMin: { instagram: 'word' } })`
is byte-identical to `buildSignature(data, options)`; `normalizeFields({ ...fields, logo_min_instagram: 'word' })`
returns the same data and options as without it, and its options have no `logoMin` key. The page keeps no form state
in storage (no localStorage), so nothing old is restored; with the radios gone a restored form has no such field.

### 1.3 The icons: set `s3` kept, renders added (R2)

No existing render changes, so the set stays `s3` with its prefix, ETags and route. `glyphSizes` becomes "every whole
size from `logoMinPx` to `logoMaxPx`" for every logo and our link icon (contact glyphs unchanged). Glyphs that a
minimum limited: Instagram (30) and LinkedIn's three (21); Facebook's 16 limited nothing. **Recipes added: 29** (Instagram
16 to 29: 14; `li`, `liblack`, `liwhite` 16 to 20: 15): **352 recipes** (round 4: 323). **Pins added: 71**: Instagram at
16 to 29 in its four pin colours (`000000`, `ffffff`, `2563eb`, `ff0069`: 56) and `li-2867b2`, `liblack-000000`,
`liwhite-ffffff` at 16 to 20 (15): **631 pins** (round 4: 560).

Measured in PROTO5 (`check-r5.mts`, the generator's own run on the patched copy, then `iconPng` and the test's port of
AUD `analyseGlyph`):
- generator: "22 glyphs, 352 recipes, 252 flags (0 flag files written)"; it keeps every committed recipe (its rule), so
  the 323 round 4 recipes are untouched;
- pins: 631 keys, the 560 of round 4 all present with identical sha256, 0 changed, 0 missing, exactly the 71 above
  added; the new file, written as the old one was (`JSON.stringify(pins, null, 2) + '\n'`, catalogue order, sizes
  ascending, pin colours in the test's order), has sha256 `55289e83b279e021dd8f61b891a3695f010abf9724850c433ebf60dedddb217d`;
  its round 4 keys alone, written the same way, give `a69847fdbbad0532e36964ad417fba01b40cde0cb2ae57882f1258006032b4ac`,
  the sha256 of round 4's file (`git show 2b74d79:linktocard/tests/node/fixtures/signature/icons-s3-sha256.json`): the
  new file is the old one plus additions only;
- the audit's checks on the 71 new renders: 0 halo pixels on `#ffffff` and on `#121212`, 0 blur pixels, every one;
  ink off centre at most 0.033 device px (Instagram 0.000); larger ink dimension: Instagram 1.0000 of the side,
  LinkedIn 0.9979 to 1.0000; LinkedIn within 8.49 of an independent float area average of its square at 16 to 20 px
  (`li-a5.mts`; the test allows 9; round 4's 21 measures 8.46 to 8.50);
- bytes: Instagram 411 (16) to 658 (29); `li` 284 (16) to 324 (20); `src/signature/icon-data.ts` grows from 258,741 to
  276,579 bytes of source (+17,838, base64 recipes; the Worker bundle grows by about that before compression: order A
  measures it with `wrangler deploy --dry-run`); the page module `signature-icon-data.js` from 38,672 to 38,708 bytes
  (the `minPx` fields go, the new sizes' byte counts come).

**LinkedIn's letters at 16 to 20 px** (`li-letters.mts`; the raster path is unchanged: the [in] square scaled with the
exact-area box filter to 2x, then 16 coverage levels). The letters "in" are LinkedIn's transparent cut-outs. Across the
letters' stems, in device pixels at 2x (round 4's 21 px for comparison):

| Size (device px) | i's stem, fully transparent | blue between i and n, fully opaque | n's left leg | n's counter (blue) | n's right leg |
|---|---|---|---|---|---|
| 16 (32) | 4 | 2 | 4 | 4 | 4 |
| 17 (34) | 4 | 2 | 4 | 4 | 4 |
| 18 (36) | 4 | 3 | 4 | 5 | 4 |
| 19 (38) | 5 | 2 | 5 | 5 | 5 |
| 20 (40) | 5 | 3 | 5 | 6 | 5 |
| 21 (42) | 5 | 3 | 5 | 6 | 5 |

The runs are bordered by partly covered pixels; at 16 the i's dot is a cut-out of about 4 x 4 fully transparent device
pixels, with 2 fully opaque rows between it and the stem. So at 16, 17 and 19 px the blue between the i and the n is 2 device pixels, 1 CSS pixel:
on a 2x screen the letters are open and separate; on a 1x screen the mail app halves the picture and that bar becomes
about one CSS pixel blended with its neighbours, so the "in" reads softer than at 21 px. Nothing is drawn differently
from round 4: it is the same file and the same filter at a smaller size. The black file gives the same widths at every
size; the white file has the black file's geometry (same size, same crop).

**The route** answers the 71 new addresses 200 with `public, max-age=31536000, immutable` and an `"s3-..."` ETag, from
the first deploy of round 5. Until then they answered 404 with `no-store` (never cached), so no cache holds a 404 for
them; for about a minute after a deploy an old instance may still answer 404 (seen in round 3). Still 404 with
`no-store`: sizes 15 and 41 (and 42), LinkedIn in any colour but its file's, a white Threads, every `/i/s1/` and `/i/s2/`
address, round 3's `linkedin*` ids.

### 1.4 Instagram tile (R3)

No tile, as the owner decided in round 4. W-I96's reason was the tile's size at the logo's smallest size (30 px plus
its clear space on both sides, 60 px, above the 40 px maximum); with no minimum the smallest Instagram is 16 px and
such a tile 32 px, so the reason is false. W-I96 (changed) says only what is true: its rules allow a tile, and we do
not offer one (4). `darkLogos` loses `tilePx` (and `smallestTilePx` goes); its entries keep `tile`.

### 1.5 What stays (R1)

One logo size per signature (now always the slider's), the even gap G from the clear-space ratios at E
(`logoClearRatio` 0.5, `logoNetworkClearRatio.linkedin` 0.3), the balanced rows (`ICONS_PER_ROW`, the 343 px room),
the vertical spacing scale `SPACING`, every piece of spec-round4.md 2.1's markup, the dark choices (keep, white, word)
with W-I90/W-I90s, W-I93, W-I94/W-I94s and W-I95, the colour policy and LinkedIn's switch, the scaled preview with W-P14,
the 16 to 40 slider with W-I23 and W-I80 (which is now true at every size without qualification), the flags. No CSS, no
class, no token is added; no element is restyled.

### 1.6 The brand facts stay recorded (R3)

Instagram "never smaller than 29 x 29 px" and LinkedIn "21px on screen ... measured by the height of the [in]" (both
official pages via search, AUD `brand.md` 2 and 3) stay in `scripts/signature-icons/SOURCES.md` as facts, each marked
"not applied since round 5, owner decision 2026-12-17". No new visible sentence about guidelines is added beyond what
keeping the claims true needs (3); the lead offers the owner an optional disclosure separately.

---

## 2. Exact changes

### 2.1 `src/config.ts` (order A)

Replace
```ts
  // round 3 (spec-round3.md 1.2): the logo size slider, in CSS px of a logo's height. Every whole size from logoMinPx
  // to logoMaxPx is drawn (2x) for every logo and our link icon, and no other logo size (spec-round4.md 1.5).
  logoMinPx: 16, logoMaxPx: 40, logoDefaultPx: 36,
  // the smallest logo height a network's rules allow (spec-round4.md 1.1, 1.2): LinkedIn 21 px on its [in] square,
  // Instagram the owner's 30, Facebook 16; below it the whole logo row is raised, or that network is a word
  logoNetworkMinPx: { instagram: 30, linkedin: 21, facebook: 16 },
```
with
```ts
  // round 3 (spec-round3.md 1.2): the logo size slider, in CSS px of a logo's height. Every whole size from logoMinPx
  // to logoMaxPx is drawn (2x) for every logo and our link icon, and no other logo size (spec-round4.md 1.5). Since
  // round 5 no network has a smallest size of its own: every logo, LinkedIn's and Instagram's included, is drawn at
  // the slider's value (owner, 2026-12-17; spec-round5.md 1.1)
  logoMinPx: 16, logoMaxPx: 40, logoDefaultPx: 36,
```
Nothing else in `SIGNATURE` changes. `src/types.ts` and `wrangler.toml` have nothing about minimums.

### 2.2 Catalogue, generator, generated modules, route (order A)

`src/signature/icon-catalog.ts`:
- header: after the round 4 paragraph add "Round 5 (spec-round5.md 1.1, 1.3): no network has a smallest size any more
  (owner, 2026-12-17): every logo, LinkedIn's three glyphs and Instagram included, exists at every slider size, 16 to
  40 px. The renders that were missing (Instagram 16 to 29, LinkedIn 16 to 20) are new s3 URLs; no existing one
  changed." and in the round 3 paragraph replace "logos exist at every size of the logo size slider, never below their
  network's minimum." with "logos exist at every size of the logo size slider (until round 5 never below their
  network's minimum).";
- `network` field comment: "(its minimum size and clear space in SIGNATURE)" becomes "(its clear space in SIGNATURE)";
- Instagram's comment: "with its clear space inside, a tile is too large for the slider, so none is built (the page says
  so, W-I96)" becomes "no tile is built (the owner's decision, round 4; the page says that we do not offer one, W-I96)";
- `LINKEDIN_LICENCE` becomes `"LinkedIn trademark; LinkedIn brand terms accepted by the owner, whose 21 px minimum is
  not applied since round 5 (owner decision 2026-12-17); not covered by the repository's licence"`;
- `glyphMinPx` is removed with its comment; `glyphSizes`: `for (let px = SIGNATURE.logoMinPx; px <= SIGNATURE.logoMaxPx;
  px++)`, comment "every whole size from logoMinPx to logoMaxPx (spec-round5.md 1.3; until round 5 from the network's
  minimum)".

`src/signature/route.ts` header: "a size the glyph has (glyphSizes: never a logo below its network's minimum)" becomes
"a size the glyph has (glyphSizes: 16 to 40 for every logo, the contact sizes for contact icons)".

`scripts/build-signature-icons.ts`: remove `glyphMinPx` from the import and the field `minPx: ${glyphMinPx(glyph)}, `
from each glyph of the page module; in `iconDataText` the comment line "Every logo size from 16 to 40 (never below a
network's minimum), and LinkedIn's [in] square from" becomes "Every logo size from 16 to 40, and LinkedIn's [in] square
from"; in `pageModuleText` "rule, minimum size, clear space, and per CSS size" becomes "rule, clear space, and per CSS
size". Then run it: it writes `src/signature/icon-data.ts` (352 recipes, the 323 committed ones kept) and
`site/public/assets/js/signature-icon-data.js` (no `minPx` in any glyph; `logos` unchanged:
`{ minPx: 16, maxPx: 40, defaultPx: 36, clearRatio: 0.5, linkedinLogo: true }`).

`tests/node/fixtures/signature/icons-s3-sha256.json`: rewritten with all 631 pins as 1.3 describes; it must hash to
`55289e83...217d` (if not, stop and report: the prototype and the repository differ).

### 2.3 `signature-core.js` (order B)

- Remove `LOGO_MIN_CHOICES` (export), `MIN_NETWORKS`, `logoMinOf`; the comment above `LOGO_DARK_CHOICES` becomes "The
  choices for a logo that is hard to see on a dark background (spec-round3.md 1.3); the first is the default, and
  anything else reads as it."
- `DEFAULT_OPTIONS` without `logoMin`; its comment: "`logoDark` the choice of 1.3 per network".
- `settings()` without `logoMin`; `normalizeFields` without the `logoMin` line (no `logo_min_*` field is read).
- `logoRow(social, o)` returns `{ entries, px, gap }` with `px = o.logoPx`; entries `{ kind, item, network, glyph, hex,
  px, w, dark, white, kept }` (no `below`, no `minPx`): a logo is `px = w = E`; a word is E high with round 2's width
  estimate; words are only the networks without a logo and the dark choice `word`. G as today. Its comment says so
  (spec-round5.md 1.1).
- Remove `logoRowSize`, `belowMinimum`, `smallestTilePx`; `darkLogos` returns `{ id, name, hex, ratio, white, tile }`
  (comment without `tilePx`).
- Nothing else changes: `assemble`, `logoRows`, `SPACING`, `signaturePictures`, `officialColourNetworks`,
  `resolveLogo`, `whiteVersion`, `buildPlainText` keep their contracts.

### 2.4 Page script, messages, page, tokens (order B)

`signature.js`: `ui` without `logoMin`, `logoMinNote`, `logoRaiseNote`; `collect()` without the `logo_min_${id}` line
(its comment: "The choice per network for a dark background (spec-round3.md 1.3): ..."); `renderLogoChoices` without
the minimum note, its groups and the raise note; its tile sentences end with
`...byTile('allowed').map((entry) => message('W-I96', { name: entry.name }))`; header and function comments name
round 5. `limits.logoMaxPx` stays where else it is used.

`signature-messages.js`: remove `W-I81`, `W-I81s`, `W-I82`, `W-I85`, `W-I85s`; `W-I96` becomes the round 5 draft
(4); the comment says which were retired in round 5.

`site/pages/tools/email-signature-generator.html`: remove the six lines from `<div class="stack" id="sig-logo-min"
hidden>` to its `</div>` (the two hints and the two fieldsets); replace the fifth item of "What it does not do" with
W-D3 item 5 (round 5) and the FAQ answer with W-F7 (round 5), verbatim. Nothing else; no CSS change (no rule names
these ids).

`scripts/signature-site-tokens.ts`: remove the two `signature.raw.logoNetworkMinPx.*` tokens and their comment.
`signature.raw.config` (the page's `data-config`) then has no `logoNetworkMinPx` by itself.

### 2.5 Exact HTML (order B, tests B1)

Fields: `FIELDS_22` of spec-round4.md 2.2 with `template` "side", `social_youtube` "" and `social_github` "",
`social_instagram` "https://www.instagram.com/alex", `social_icon_px` 16 or 24; `data.flags = { name: 'gb', phone: 'us'
}`, no picture, `iconBase` "https://linktocard.com". The signature ends with the logo block below, then
`</table></td></tr>` + SPACER(max(V, G)) + the disclaimer row, as spec-round4.md 2.3 described for its two snippets.
New fixtures `tests/node/fixtures/signature/core/round5-logos-16.html` (2,048 characters, sha256
`e5cc5abb5e3b23e65ec1bf9fe6059b379b5aa591869ffa62cca65ac4b74d8c58`) and `round5-logos-24.html` (2,056 characters,
sha256 `5fd62c2f6b7c8e458bea579abc1b5ef0e6891cbf94f632e82b61dbc64c9cc8b5`; PROTO5 has both files); they replace
`round4-raise.html` and `round4-word.html`, which are deleted.

Slider 16 (E 16, G 8, spacer 9):
```html
<tr><td height="9" style="height:9px;font-size:1px;line-height:1px">&nbsp;</td></tr><tr><td style="padding:0;font-size:1px;line-height:1px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td width="16" height="16" valign="middle" style="width:16px;height:16px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://www.linkedin.com/in/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/li-2867b2-16.png" width="16" height="16" alt="LinkedIn" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:16px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="8" style="width:8px;min-width:8px;font-size:1px;line-height:1px">&nbsp;</td><td width="16" height="16" valign="middle" style="width:16px;height:16px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://x.com/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/x-000000-16.png" width="16" height="16" alt="X" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:16px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="8" style="width:8px;min-width:8px;font-size:1px;line-height:1px">&nbsp;</td><td width="16" height="16" valign="middle" style="width:16px;height:16px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://www.instagram.com/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/instagram-ff0069-16.png" width="16" height="16" alt="Instagram" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:16px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td></tr></table></td></tr>
```

Slider 24 (E 24, G 12, spacer 12): round 4's `round4-word.html` with its last cell, Instagram's word, replaced by
Instagram's logo:
```html
<tr><td height="12" style="height:12px;font-size:1px;line-height:1px">&nbsp;</td></tr><tr><td style="padding:0;font-size:1px;line-height:1px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td width="24" height="24" valign="middle" style="width:24px;height:24px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://www.linkedin.com/in/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/li-2867b2-24.png" width="24" height="24" alt="LinkedIn" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:24px;height:24px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="12" style="width:12px;min-width:12px;font-size:1px;line-height:1px">&nbsp;</td><td width="24" height="24" valign="middle" style="width:24px;height:24px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://x.com/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/x-000000-24.png" width="24" height="24" alt="X" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:24px;height:24px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="12" style="width:12px;min-width:12px;font-size:1px;line-height:1px">&nbsp;</td><td width="24" height="24" valign="middle" style="width:24px;height:24px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://www.instagram.com/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s3/instagram-ff0069-24.png" width="24" height="24" alt="Instagram" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:24px;height:24px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td></tr></table></td></tr>
```

---

## 3. Claims made true (R3)

Searched: the page, `signature*.js`, the tokens, the served licence file, `src/`, `scripts/` (generator, sources,
NOTICE), `README.md`, `GO-LIVE.md` section 22, the tests' own comments, for "minimum", "smallest", "at least", "brand
rule", "brand terms", "guideline", "29", "21 px", "30 px", "raise", "never below". Historical records stay as they are:
the "Round N on staging" paragraphs of GO-LIVE.md section 22, the README changelog, the earlier specs and the earlier
rows of wording.md. Order: A or B. "Removed" means the text goes with what it describes.

| # | File | Current text | Replacement | Order |
|---|---|---|---|---|
| C1 | `site/pages/tools/email-signature-generator.html`, "What it does not do", item 5 (W-D3) | It does not change the networks' logos beyond what their brand rules allow: a logo keeps its own colours unless the network allows another one, and LinkedIn's logo is only the [in] square of LinkedIn's own blue, black or white file, without the small registered-trademark sign beside it, which cannot be read at signature sizes. YouTube, Snapchat and Discord are written as words. | It does not reshape or recolour the networks' logos beyond what each network allows: a logo keeps its own colours unless the network allows another one, and LinkedIn's logo is only the [in] square of LinkedIn's own blue, black or white file, without the small registered-trademark sign beside it, which cannot be read at signature sizes. YouTube, Snapchat and Discord are written as words. | B |
| C2 | the same page, FAQ answer (W-F7) | A logo is also written as a word when you choose that, below its smallest size or for a dark background. | A logo is also written as a word when you choose that for a dark background. (the rest of W-F7 unchanged) | B |
| C3 | the same page, `#sig-logo-min` (W-I83, W-I84) | LinkedIn at this size / All logos at least [[signature.raw.logoNetworkMinPx.linkedin]] pixels / As a word; Instagram at this size / All logos at least [[signature.raw.logoNetworkMinPx.instagram]] pixels / As a word (built: 21 and 30 pixels) | removed (the whole block) | B |
| C4 | `site/public/assets/js/signature-messages.js` W-I81 | At this size, {names} would be smaller than the smallest sizes we use for them, which are based on their brand rules. Choose below how to show each one. | removed | B |
| C5 | the same, W-I81s | At this size, {names} would be smaller than the smallest size we use for it, which is based on its brand rules. Choose below how to show it. | removed | B |
| C6 | the same, W-I82 | {name} (at least {px}) | removed | B |
| C7 | the same, W-I85 | So that every logo stays the same size, all logos are shown at {px} instead of {slider}. To keep {slider}, show these as words below: {names}. | removed | B |
| C8 | the same, W-I85s | So that every logo stays the same size, all logos are shown at {px} instead of {slider}. To keep {slider}, show {names} as a word below. | removed | B |
| C9 | the same, W-I96 | {name}: its rules allow its logo on a tile in a row of icons. With the clear space they ask for around the logo, the tile would be {tile} tall at the logo's smallest size here, more than the largest logo size ({max}), so we do not offer one. | {name}: its rules allow its logo on a tile in a row of icons, but we do not offer a tile behind it. | B |
| C10 | `scripts/signature-site-tokens.ts` | 'signature.raw.logoNetworkMinPx.linkedin' and '.instagram' (21, 30), "The smallest logo size of LinkedIn and Instagram, in the labels of their "below the smallest size" choice" | removed; `signature.raw.config` no longer carries `logoNetworkMinPx` | B |
| C11 | `site/public/assets/signature-licences.txt` section 3a (W-I71) | It is LinkedIn's trademark, used under LinkedIn's brand terms. The licences in this file do not cover it. | It is LinkedIn's trademark. The licences in this file do not cover it. (rewrapped: the line "   person who makes the signature. It is LinkedIn's trademark. The licences in this file do not cover it." is the last of the section, 104 characters) | A |
| C12 | `src/config.ts` | the smallest logo height a network's rules allow (spec-round4.md 1.1, 1.2): LinkedIn 21 px on its [in] square, Instagram the owner's 30, Facebook 16; below it the whole logo row is raised, or that network is a word + `logoNetworkMinPx` | removed; the slider comment says no network has a smallest size since round 5 (2.1) | A |
| C13 | `src/signature/icon-catalog.ts` header | logos exist at every size of the logo size slider, never below their network's minimum. | logos exist at every size of the logo size slider (until round 5 never below their network's minimum). + the round 5 paragraph (2.2) | A |
| C14 | the same, Instagram's comment | with its clear space inside, a tile is too large for the slider, so none is built (the page says so, W-I96) | no tile is built (the owner's decision, round 4; the page says that we do not offer one, W-I96) | A |
| C15 | the same, `LINKEDIN_LICENCE` | LinkedIn trademark; LinkedIn brand terms (accepted by the owner); not covered by the repository's licence | LinkedIn trademark; LinkedIn brand terms accepted by the owner, whose 21 px minimum is not applied since round 5 (owner decision 2026-12-17); not covered by the repository's licence | A |
| C16 | the same, `network` field and `glyphMinPx` comments | The network id (its minimum size and clear space in SIGNATURE); The smallest logo height the glyph's network allows (SIGNATURE.logoNetworkMinPx) | The network id (its clear space in SIGNATURE); `glyphMinPx` removed | A |
| C17 | `src/signature/route.ts` header | a size the glyph has (glyphSizes: never a logo below its network's minimum) | a size the glyph has (glyphSizes: 16 to 40 for every logo, the contact sizes for contact icons) | A |
| C18 | `scripts/build-signature-icons.ts` (and so the headers of `icon-data.ts` and `signature-icon-data.js`) | Every logo size from 16 to 40 (never below a network's minimum); rule, minimum size, clear space | Every logo size from 16 to 40; rule, clear space | A |
| C19 | `scripts/signature-icons/linkedin/NOTICE` | They are used under those terms, only to draw the LinkedIn logo of the email signature tool (scripts/build-signature-icons.ts). | They are used only to draw the LinkedIn logo of the email signature tool (scripts/build-signature-icons.ts). + a third paragraph (text in 6.1, step 8) | A |
| C20 | `scripts/signature-icons/SOURCES.md`, network table, Instagram | min 29 px | min 29 px (a fact of its rules; not applied since round 5, owner decision 2026-12-17: the logo follows the slider from 16 px) | A |
| C21 | the same, Facebook | min 16 px | min 16 px (the slider's smallest size; no network minimum is applied since round 5, owner decision 2026-12-17) | A |
| C22 | the same, LinkedIn "The files." | They are LinkedIn's trademark artwork, used under those terms; the repository's licence does not cover them (`linkedin/NOTICE`). | They are LinkedIn's trademark artwork; the repository's licence does not cover them (`linkedin/NOTICE`). Since round 5 the tool also draws the logo below the 21 px minimum of LinkedIn's guidelines (rules table below), at the owner's decision of 2026-12-17. | A |
| C23 | the same, the measurement sentence | Measured on the renders (21 to 40 px): the ink is off centre by at most 0.10 device px and fills 0.996 to 0.999 of the square in its larger dimension; no halo, no blur pixel. | Measured on the renders (21 to 40 px in round 4; 16 to 20 px added in round 5): the ink is off centre by at most 0.10 device px and fills 0.996 to 1.000 of the square in its larger dimension; no halo, no blur pixel. At 16 px (32 device px) the letters stay open: the i's stem and the n's legs are 4 fully transparent device px wide, and the blue between the i and the n is 2 fully opaque device px (also at 17 and 19 px; 3 at 18, 20 and 21 px). | A |
| C24 | the same, rules table, minimum row | Minimum 21 px tall on screen, measured on the [in] box / official page, via search / `logoNetworkMinPx.linkedin` 21 px, the [in] square is the whole picture (...); no size below 21 is served (round 3 had 22, for the whole file's 540 rows) | the same rule and evidence / **not applied since round 5, owner decision 2026-12-17**: the logo follows the slider, 16 to 40 px, so at 16 to 20 px it is below this minimum. Round 4 applied 21 (`logoNetworkMinPx.linkedin`; the [in] square fills 536 of 537 rows, 20.96 px at 21), round 3 22 (the whole file's 540 rows) | A |
| C25 | the same, "Not the most prominent element" row | every logo is the same size (`reports/email-signature-tool/spec-round4.md` 1.2): below a network's minimum the whole logo row is raised, or that network is a word | every logo is the same size, the slider's (`reports/email-signature-tool/spec-round5.md` 1.1) | A |
| C26 | `README.md`, "Licences and attribution", network logos | CC0 licenses no trademark: the logos stay their owners' marks, and each network's brand rules decide where and in which colours we may show them (`src/signature/icon-catalog.ts`; brand pages listed in `SOURCES.md`). | CC0 licenses no trademark: the logos stay their owners' marks, and each network's brand rules decide where and in which colours we show them (`src/signature/icon-catalog.ts`; brand pages listed in `SOURCES.md`). Their size is the slider's: since round 5 (owner's decision, 2026-12-17) every logo is drawn at 16 to 40 px, also below the smallest sizes that Instagram (29 px) and LinkedIn (21 px) give. | A |
| C27 | `README.md`, LinkedIn line | LinkedIn's trademark, used under LinkedIn's brand terms that the owner accepted when downloading them; the repository's licence does not cover them | LinkedIn's trademark; the owner accepted LinkedIn's brand terms when downloading them, and since round 5 (owner's decision, 2026-12-17) the logo is also drawn at 16 to 20 px, below the 21 px minimum of LinkedIn's guidelines (found via search); the repository's licence does not cover them | A |
| C28 | `GO-LIVE.md` section 22, "Round 3" item | the owner's download from LinkedIn's brand kit, used under LinkedIn's brand terms, not covered by the repository's licence | the owner's download from LinkedIn's brand kit after accepting LinkedIn's brand terms, not covered by the repository's licence | A |
| C29 | the same item | Before production, someone should open LinkedIn's brand page and confirm the minimum size (21 px on the [in] box) and the clear space (2x the i-stroke, official via search) that the code applies (`scripts/signature-icons/SOURCES.md`, LinkedIn). | Before production, someone should open LinkedIn's brand page and confirm the clear space (2x the i-stroke, official via search) that the code applies (`scripts/signature-icons/SOURCES.md`, LinkedIn); LinkedIn's minimum size (21 px on the [in] box) is not applied since round 5 (below). | A |
| C30 | the same, "Round 4" item | at 21 to 40 px, square like every logo; ... (560 renders). | at 21 to 40 px (16 to 40 since round 5, below), square like every logo; ... (560 renders; 631 since round 5). + the new "Round 5" item (6.1 step 8) | A |
| C31 | `tests/node/signature-icons.test.ts`, `tests/signature-icons-route.test.ts` header comments | (never below a network's minimum); LinkedIn's minimum is 21; Instagram's minimum is 30 | a "Round 5" paragraph; the refused-list comments go with their entries | A |
| C32 | `signature-core.js`, `signature.js`, `signature-messages.js` comments | the choices below a network's smallest size; raise the whole logo row; `logoMin`; W-I81 ... W-I85s | removed or rewritten for round 5 | B |

Checked and still true, no change: W-I24, W-I70, W-I80, W-I94/W-I94s, W-I95; the page's colour hint ("Most networks do not
allow other colours for their logos"); licence file section 3 ("in its brand colour or in another colour that our
reading of its owner's brand rules allows"); README's route paragraph ("a network's logo only in the colours its brand
rules allow"); GO-LIVE.md section 22, round 2 item ("a colour its brand rules allow"); `tools.catalog.ts` (nothing about
sizes).

---

## 4. Wording (drafts in wording.md, section "Round 5")

Changed: W-D3 item 5, W-F7, W-I71, W-I96 (texts in table 3, C1, C2, C11, C9; W-I96 is one sentence per network, only
Instagram has a tile rule that allows one, so it has no plural form). Retired in round 5 (no longer in the page or its
scripts; their rows stay as history): W-I81, W-I81s, W-I82, W-I83, W-I84, W-I85, W-I85s. Unchanged and still true:
W-I23, W-I24, W-I70, W-I80, W-I90, W-I90s, W-I91, W-I92, W-I93, W-I94, W-I94s, W-I95, W-P14, W-I61. No new sentence.
wording.md "Round 5" ends with the list for the owner (R6): every visitor-visible draft round 5 changed or retired, with
its exact text. Neither order edits wording.md: its "In the code" cells were written with this spec, and the final
stage checks them against the code.

---

## 5. Tests

### 5.1 Order A (Node `tests/node/signature-icons.test.ts`, Workers `tests/signature-icons-route.test.ts`)
1. Catalogue: as round 4; `'glyphMinPx' in catalogue` is false; LinkedIn's `source.licence` is C15's string.
2. Sizes (A3): `'logoNetworkMinPx' in SIGNATURE` is false; every logo and `link`: 16 to 40 (Instagram and `li*`
   included); contact 14, 16, 18; 352 in all; the clear-ratio table as before (only `glyphClearRatio`).
3. Recipes: 352; `iconPng` null for `li` 15 and 41, `instagram` 15 and 41, `x` 42, `link` 42, `linkedin` 36; non-null
   for `li` 16 and 20, `liblack` 16, `liwhite` 16, `instagram` 16 and 29.
4. Pins (A4): 631 keys, derived from the catalogue as today, every PNG matches. **New, "s3 only grows":** the round 5
   additions, derived in the test (Instagram 16 to 29 x its pin colours, `li*` 16 to 20 x theirs), are exactly 71 keys;
   the pins without them, written `JSON.stringify(subset, null, 2) + '\n'`, hash to
   `a69847fdbbad0532e36964ad417fba01b40cde0cb2ae57882f1258006032b4ac` (round 4's file, constant in the test with a
   comment naming commit `2b74d79`). The names the route test fetches gain `li-2867b2-16`, `liblack-000000-20`,
   `liwhite-ffffff-16`, `instagram-ff0069-16`, `instagram-2563eb-29`, `instagram-000000-16`, `instagram-ffffff-20`.
5. Crisp pictures (A5): unchanged code, now 631 renders, all 0 halo, 0 blur, centred, LinkedIn filling at least 0.99;
   LinkedIn within 9 of the float average at every size 16 to 40.
6. Page module (A6): no glyph has a `minPx` key; `li` and `instagram` bytes for 16 to 40; `logos` unchanged.
7. NOTICE (A2) and the licence and README checks (A8): the new texts of C19, C11, C27; none of the three files, nor
   `GO-LIVE.md` and `SOURCES.md`, contains "used under LinkedIn's brand terms" or "used under those terms".
8. Route (A7, Workers): 200 with `public, max-age=31536000, immutable`, `etag` `"s3-{name}"`, the pinned sha256 and 2x
   dimensions for `li-2867b2-16`, `li-2867b2-20`, `liblack-000000-16`, `liwhite-ffffff-20`, `instagram-ff0069-16`,
   `instagram-2563eb-29`, `instagram-000000-16`, `instagram-ffffff-20` (and round 4's list); "every pinned s3 name"
   counts 631. 404, `cache-control: no-store` and the unknown image's JSON body for: `li-2867b2-15`, `li-2867b2-41`,
   `instagram-ff0069-15`, `instagram-ff0069-41`, `x-000000-15`, `x-000000-41`, `x-000000-42`, `li-0a66c2-16`,
   `li-000000-16`, `liblack-2867b2-16`, `liwhite-000000-20`, `threads-ffffff-16`, `threads-ffffff-24`,
   `/i/s1/li-2867b2-16.png`, `/i/s1/instagram-ff0069-16.png`, `/i/s2/li-2867b2-16.png`, `/i/s2/instagram-ff0069-20.png`
   and round 4's `/i/s1/` and `/i/s2/` entries; `li-2867b2-20` and `instagram-ff0069-29` leave the refused list. The
   off switch still answers `/i/s3/li-2867b2-16.png` and `/i/s3/instagram-ff0069-16.png` like any unknown image.

### 5.2 Order B (Node; `tests/node/page-scripts-safari15.test.ts` must pass; no localStorage)
1. HTML (B1): the five round 4 examples byte for byte, unchanged (`round4-{side,stacked,divider,bar,compact}.html`);
   `round5-logos-16.html` and `round5-logos-24.html` byte for byte, each followed by the spacer and the disclaimer as
   2.5 says; `round4-raise.html` and `round4-word.html` deleted.
2. Every logo at the slider's size (B2, replaces round 4's seven-example test): for slider 16, 20, 24, 29 and 36 with
   LinkedIn, X, Instagram and GitHub, in Brand colours, Black and Grey: every logo `<img>` is `-{slider}.png`,
   `width`/`height` = slider, its cell `width="E" height="E"`, every gap `ceil(E / 2)`, the spacer above the row
   max(9, G); with Black and `logo_dark_linkedin`/`logo_dark_instagram` = `white`, `liwhite-ffffff-{slider}` and
   `instagram-ffffff-{slider}`; every address the signature writes is one `ICON_DATA` has bytes for
   (`signaturePictures` gives a number for each, never `undefined`).
3. Stray input (1.2): `buildSignature` with `logoMin: { instagram: 'word', linkedin: 'word' }`, with
   `Object.create({ instagram: 'word' })` and with odd values equals it without; `normalizeFields` with
   `logo_min_instagram: 'word'` and `logo_min_linkedin: 'raise'` gives the same data and options as without, and
   `'logoMin' in options` is false; `'logoMin' in DEFAULT_OPTIONS` is false; the core exports neither
   `LOGO_MIN_CHOICES`, `belowMinimum` nor `logoRowSize` (and `signature-site.test.ts`'s export list loses the first two).
4. Words: only networks without a logo and the dark `word` choice make words; LinkedIn's switch off still makes
   LinkedIn a word at every slider size.
5. Rows balanced (round 4's test, adapted): LinkedIn and Instagram are logos now, so their widths are E.
6. `darkLogos`: entries without `tilePx`; Instagram's `tile` is `allowed`.
7. Page file: no element whose id starts with `sig-logo-min` and no `sig-logo-raise-note`; no input named `logo_min_*`;
   no "at this size", no "All logos at least", no `>As a word<` (the dark choice "Show it as a word" stays); no
   `logoNetworkMinPx` in the built page or its `data-config`; W-D3 item 5 and W-F7 are the round 5 drafts verbatim; the
   built page contains neither "smallest size" nor "brand rules allow". `signature-site.test.ts`: the element list loses
   `sig-logo-min` and `sig-logo-min-note`; the token list loses `MIN_TOKENS`.
8. Messages: `MESSAGES` has no `W-I81`, `W-I81s`, `W-I82`, `W-I85`, `W-I85s`; `W-I96` is the round 5 draft; the page
   tests' constants gain a `ROUND5` table (the four changed drafts, copied verbatim from wording.md "Round 5") and
   `LATEST = { ...ROUND3, ...ROUND4, ...ROUND5 }` without the retired ids.
9. Page script: with LinkedIn, X and Instagram at slider 16 the source code holds `li-2867b2-16`, `x-000000-16` and
   `instagram-ff0069-16` and no minimum element exists; at 24, 29 and 36 the same at that size; the dark warning,
   W-I93, W-I94/W-I95 and the new W-I96 (Instagram in Black) still show; the singular test keeps W-I90s and W-I94s.
10. Alignment (`signature-alignment.test.ts`): sliders `[16, 20, 24, 29, 36, 40]`; sets A, B and `A-stray` (set A plus
    `logo_min_linkedin`/`logo_min_instagram` = `word`, which must give HTML byte-identical to A's); E is the slider for
    every set (read from the logo `<img>`s, not from `logoRowSize`); count 5 x 3 x 6 x 3 x 4 = 1,080.
11. Invariants: E = the slider for every template, size and choice set; the `logo_min_*` choices in its second set
    change nothing. Meter and SHRINK tests: Instagram at 16 is counted with its bytes (411) and recognised by
    `ourPicture` (`/i/s3/instagram-ff0069-16.png`, `/i/s3/li-2867b2-16.png`).
12. The off build (`SITE_FEATURES=previews npm run build:site`): no trace of the tool, as round 4's tests check.

### 5.3 `R5/measure.cjs` (R4; order B adapts it, the lead runs it)
Copy AUD `measure.cjs` to `R5/measure.cjs` and change only this:
- header "round 5"; target `a.size` reads "E = the slider's value (no network minimum since round 5)";
- `SET_LIST`: QUICK `['A', 'B']`, full `['A', 'B', 'C', 'D', 'E', 'L']` (the `A-word` set goes); logo sizes stay 16, 24
  and 36, so set A at 16 and 24 has LinkedIn and Instagram as logos at those sizes;
- `requireAll`: no `LOGO_MIN_CHOICES` export, no `logoMinChoices`, no `logoNetworkMinPx` in the required limits; instead
  it stops with exit code 2 when the page still has `logoNetworkMinPx` in `data-config`, a form field `logo_min_*`, or an
  element `#sig-logo-min` ("round 4 page: minimum choices present"); it returns nothing for minimums;
- `fieldsFor` without `minIds` and `wordChoice`; `expectedE` returns the slider; `expectedG` uses every network of the
  set; `frameMatrix` without the word branch; the picture checks without `g.minPx` (QUICK sizes 16, 24, 36);
  `minPx` and `widths` leave the glyph summary; the option-set key and the meta line drop "A-word";
- `PAGESETS` stays `A,B`; everything else (targets, tolerances, sets C, D, E, L, F-/N-, page checks, SHOTS) unchanged.
Targets: every target at **0 issues** (a.size, a.row-line, a.gaps-even, a.words, a.rows, a.ink, b.gap-G, c.centre,
c.integer, c.parity, c.html, d.cross-layout, d.line-boxes, d.pitch, d.boxes, e.2x, e.halo, e.blur, e.position (tops),
f.overlap, f.clip, f.lines, f.page, f.cells, f.baselines, f.columns, R4.note), apart from round 4's information items
`info.position`, `info.wrap` and `info.baselines`.

---

## 6. Work orders

A runs first and commits; B starts from A's commit. Files are disjoint. On A's commit `npm run typecheck` (the node
half) and `npm test` fail in B's files (`scripts/signature-site-tokens.ts` reads `SIGNATURE.logoNetworkMinPx`, and the
site build with it); that is expected. Owner rules for both: local branch `signature-1216` only; never push, never
deploy (wrangler only with `--dry-run`), never `wrangler d1 migrations apply`; no rebase, `reset --hard` or force; each
commit message ends, after a blank line, with exactly the two attribution lines given in the work order (they are
not repeated in this file).
Every shell starts with `export TMPDIR=/tmp/claude-0/t/sig-r5-<order>` (mkdir -p). `NODE_USE_ENV_PROXY=1
WRANGLER_SEND_METRICS=false` only on wrangler commands. Targeted tests while working; the full suite once, by the lead.
No headless-browser package or payment processor in the repository, no migration, no localStorage, no
Content-Security-Policy change, limits only in `src/config.ts`, no model identifier, secret or personal email address
in any file (`tests/node/deploy3-golive.test.ts` allows no email address in GO-LIVE.md from section 12 on except
support@linktocard.com: write no LinkedIn address there).

### 6.1 Order A: config, icons at every slider size, pins, route test, sources and docs

**Read first:** `reports/email-signature-tool/spec-round5.md` (sections 1, 2.1, 2.2, 3 rows C11 to C31, 5.1, 7), then
spec-round4.md 1.1, 1.5 and 3.1 to 3.4, `linktocard/scripts/signature-icons/SOURCES.md`, `linktocard/GO-LIVE.md`
section 22, and the current `tests/node/signature-icons.test.ts` and `tests/signature-icons-route.test.ts`.

**Files (only these; all under `linktocard/`):** `src/config.ts`; `src/signature/icon-catalog.ts`;
`src/signature/route.ts` (comment); `scripts/build-signature-icons.ts`; `src/signature/icon-data.ts` and
`site/public/assets/js/signature-icon-data.js` (generated, never by hand); `tests/node/fixtures/signature/icons-s3-sha256.json`;
`tests/node/signature-icons.test.ts`; `tests/signature-icons-route.test.ts`; `scripts/signature-icons/SOURCES.md`;
`scripts/signature-icons/linkedin/NOTICE`; `site/public/assets/signature-licences.txt`; `README.md` (the two lines of
C26 and C27 only); `GO-LIVE.md` (section 22 only: C28 to C30 and the new item). Not `wording.md`, not order B's files
(`signature-core.js`, `signature.js`, `signature-messages.js`, the page, `scripts/signature-site-tokens.ts`, other
tests). The LinkedIn files in `scripts/signature-icons/linkedin/*.png` stay byte-identical.

**Steps:**
0. `export TMPDIR=/tmp/claude-0/t/sig-r5-A && mkdir -p $TMPDIR && cd /home/user/My-Coding-Projects/linktocard`; `git
   status` clean on `signature-1216` at the spec commit. `cp tests/node/fixtures/signature/icons-s3-sha256.json
   $TMPDIR/pins-r4.json`. Build the site once for the dry runs: `SITE_FEATURES=previews,signature npm run build:site`.
   Bundle before: `NODE_USE_ENV_PROXY=1 WRANGLER_SEND_METRICS=false npx wrangler deploy --dry-run --outdir
   $TMPDIR/dry-before`; keep its "Total Upload ... / gzip ..." line and `ls -l $TMPDIR/dry-before`.
1. `src/config.ts` exactly as spec 2.1.
2. `src/signature/icon-catalog.ts` and `src/signature/route.ts` as spec 2.2 (C13 to C17).
3. `scripts/build-signature-icons.ts` as spec 2.2 (C18). Run `npx tsx scripts/build-signature-icons.ts`: it must print
   "22 glyphs, 352 recipes, 252 flags (0 flag files written)"; then `npx tsx scripts/build-signature-icons.ts --check`
   exits 0. `git diff --stat src/signature/icon-data.ts` shows only additions besides the two header comment lines.
4. Pins: with a scratch script outside the repository (`$TMPDIR`), compute every pin exactly as the test does (for each
   glyph of `SIGNATURE_GLYPHS` in order, each `glyphSizes` size ascending, each pin colour of `pinnedColours` in the
   test's order: sha256 of `iconPng`), write `JSON.stringify(pins, null, 2) + '\n'` to
   `tests/node/fixtures/signature/icons-s3-sha256.json`, and verify: 631 keys; every key of `$TMPDIR/pins-r4.json` with
   an identical value; the added keys exactly the 71 of spec 1.3; the round 4 keys alone, written the same way, hash to
   `a69847fdbbad0532e36964ad417fba01b40cde0cb2ae57882f1258006032b4ac`; the whole file to
   `55289e83b279e021dd8f61b891a3695f010abf9724850c433ebf60dedddb217d`. Any difference: stop and report (never edit an
   existing pin).
5. Check every new render with the round 4 checks (the test's port of AUD `analyseGlyph`: halo on `#ffffff` and
   `#121212`, blur, ink offset, fill) and record per glyph the worst values; re-measure LinkedIn's letters at 16 to 20 px
   (fully transparent width of the i's stem and the n's legs, fully opaque width of the blue between i and n, along a
   row through the stems) and compare with spec 1.3's table. Expected: all 0 halo and blur, offset at most 0.033 device
   px, LinkedIn fill at least 0.9979, Instagram 1.0.
6. Tests per spec 5.1: in `tests/node/signature-icons.test.ts` a "Round 5" header paragraph, the sizes table (Instagram
   and `li*` 16 to 40), 352 recipes, 631 renders and pins, the new "s3 only grows" test (round 4's sha256 as a constant
   with a comment naming commit `2b74d79`), the page module without `minPx`, LinkedIn's new `source.licence`, NOTICE,
   licence and README texts and the negative checks of item 7; in `tests/signature-icons-route.test.ts` a "Round 5"
   header paragraph, the 200 list and the 404 matrix of item 8 (with `cache-control: no-store` asserted), 631 pinned
   names, the off-switch addresses.
7. `site/public/assets/signature-licences.txt` section 3a: W-I71 (round 5) per C11, wrapped at 116 characters with a
   three-space indent (the test checks it).
8. `scripts/signature-icons/linkedin/NOTICE`, exactly:
   ```
   LinkedIn logo files

   LI-In-Bug.png, InBug-Black.png and InBug-White.png are LinkedIn's trademark artwork, unmodified, from LinkedIn's
   brand kit. The owner of this repository downloaded them after accepting LinkedIn's brand terms and provided them on
   2026-12-17. They are used only to draw the LinkedIn logo of the email signature tool
   (scripts/build-signature-icons.ts). The licence of this repository does not cover them.

   The files here are kept unmodified. The generator uses only the [in] square of each: at the owner's decision of
   2026-12-17 the registered-trademark sign beside the square is cropped off, because it cannot be read at email
   signature sizes. Nothing else is changed: the square keeps LinkedIn's shape, colour and proportions, scaled down.

   Sizes: at the owner's decision of 2026-12-17 (round 5) the logo is drawn at every size of the tool's logo slider,
   16 to 40 px, including 16 to 20 px, below the 21 px minimum that LinkedIn's brand guidelines give (found through
   web search; the page itself was not opened). Those sizes do not follow that guideline.
   ```
   `SOURCES.md` per C20 to C25 (the LinkedIn heading gains "; round 5, every slider size, `spec-round5.md` 1.3").
   `README.md` per C26 and C27 (keep "LinkedIn logo: LinkedIn's own files", the NOTICE path and the crop sentence).
   `GO-LIVE.md` section 22 per C28 to C30, and after the "Round 4" item (after its polish 3 text) a new item:
   "- **Round 5: no logo minimums** (`reports/email-signature-tool/spec-round5.md`). At the owner's decision of
   2026-12-17 every logo of a signature, LinkedIn's and Instagram's included, is drawn at the logo slider's value, 16
   to 40 px; nothing raises the logo row and nothing turns a logo into a word because of its size. This does not follow
   Instagram's guideline (never smaller than 29 px) or LinkedIn's (21 px on screen, measured on the [in]), both found
   via search (`scripts/signature-icons/SOURCES.md`); the page no longer says that the logos follow the networks'
   smallest sizes. The set stays `s3`: 71 renders were added (Instagram at 16 to 29 px in `ff0069`, `000000`, `ffffff`
   and `2563eb`: 56; `li-2867b2`, `liblack-000000` and `liwhite-ffffff` at 16 to 20 px: 15) and no existing render
   changed: `tests/node/fixtures/signature/icons-s3-sha256.json` is round 4's file plus these 71 keys (631 renders).
   Those URLs answered 404 with `no-store` before round 5 and answer 200 from its deploy on. The Worker bundle grows by
   <measured> (`wrangler deploy --dry-run`)." No email address anywhere in it. The "Round N on staging" paragraphs stay
   as they are.
9. Bundle after: the same dry run into `$TMPDIR/dry-after`; write the difference (KiB, and gzip) into the GO-LIVE item.
10. Commit on `signature-1216`: "Email signature tool, round 5 order A: every logo at every slider size (Instagram
    16-29, LinkedIn 16-20 added to s3), no network minimum in config, claims made true" + the two attribution lines.

**Done when** (from `linktocard/`, `TMPDIR` set):
- `npx tsx scripts/build-signature-icons.ts --check` exits 0;
- `npx vitest run -c vitest.node.config.ts tests/node/signature-icons.test.ts tests/node/deploy3-golive.test.ts` all
  pass;
- `npx vitest run tests/signature-icons-route.test.ts` all pass;
- `npx tsc --noEmit` reports 0 errors; `npx tsc --noEmit -p tsconfig.node.json` reports errors only in order B's files
  (`scripts/signature-site-tokens.ts`, `tests/node/signature-core.test.ts`, `signature-alignment.test.ts`,
  `signature-site.test.ts`, `signature-page.test.ts` and other order B tests): list them;
- `grep -rn "logoNetworkMinPx\|glyphMinPx" src scripts/build-signature-icons.ts tests/node/signature-icons.test.ts
  tests/signature-icons-route.test.ts` prints nothing; `grep -rn "used under LinkedIn's brand terms\|used under those
  terms" README.md GO-LIVE.md scripts/signature-icons site/public/assets/signature-licences.txt` prints nothing;
- `git diff 2b74d79 -- scripts/signature-icons/linkedin/*.png` is empty.
**Report:** the commit; the pins verification (631, 0 changed, the two sha256); the analyseGlyph results per glyph and
size range; LinkedIn's letters at 16 to 20 px; the bundle before and after (raw and gzip); the node typecheck errors
left for B; anything that differed from the spec.

### 6.2 Order B: the signature, the page, its scripts and tests, `measure.cjs`

**Read first:** `reports/email-signature-tool/spec-round5.md` (sections 1, 2.3 to 2.5, 3 rows C1 to C10 and C32, 4,
5.2, 5.3), wording.md section "Round 5" (the four changed drafts, verbatim), then spec-round4.md 1.2, 1.6, 2.1 to 2.3,
3.5, 3.6 and 5.2, and the current `signature-core.js` (`logoRow` and what uses it), `signature.js`
(`renderLogoChoices`, `collect`), the page's logo options block. Start from order A's commit (`git log -1`).

**Files (only these; all under `linktocard/` unless absolute):** `site/public/assets/js/signature-core.js`,
`signature.js`, `signature-messages.js`, `signature-look.js` (only if a test needs it; none expected);
`site/pages/tools/email-signature-generator.html`; `scripts/signature-site-tokens.ts`; `tests/node/signature-core.test.ts`,
`signature-alignment.test.ts`, `signature-page.test.ts`, `signature-messages.test.ts`, `signature-site.test.ts`,
`signature-invariants.test.ts`, `signature-meter.test.ts`, `signature-shrink.test.ts` (other signature tests only if
they fail); fixtures `tests/node/fixtures/signature/core/round5-logos-16.html` and `round5-logos-24.html` (new),
`round4-raise.html` and `round4-word.html` (deleted); outside the repository
`/tmp/claude-0/-home-user-My-Coding-Projects/70f133a4-117f-556d-9972-d1c5365e2e92/scratchpad/sig-r5/measure.cjs`. Not
order A's files, not `wording.md`, not `signature.css` (no CSS change), not the pins.

**Steps:**
0. `export TMPDIR=/tmp/claude-0/t/sig-r5-B && mkdir -p $TMPDIR && cd /home/user/My-Coding-Projects/linktocard`.
1. `signature-core.js` per spec 2.3: remove `LOGO_MIN_CHOICES`, `MIN_NETWORKS`, `logoMinOf`, `logoMin` (defaults,
   `settings`, `normalizeFields`), `below`/`minPx`, the raise and `raisedBy`, `logoRowSize`, `belowMinimum`,
   `smallestTilePx`, `tilePx`; `logoRow` returns `{ entries, px: o.logoPx, gap }`. Comments name spec-round5.md.
2. `signature.js` and `signature-messages.js` per spec 2.4 (W-I96 the round 5 draft, called with `{ name }` only; W-I81,
   W-I81s, W-I82, W-I85, W-I85s removed).
3. The page per spec 2.4: remove the `#sig-logo-min` block (six lines); W-D3 item 5 and W-F7 exactly as wording.md
   "Round 5". `scripts/signature-site-tokens.ts`: remove the two tokens and their comment.
4. Fixtures: copy PROTO5's `round5-logos-16.html` and `round5-logos-24.html` (spec 2.5; check their sha256 against the
   spec), delete `round4-raise.html` and `round4-word.html`.
5. Tests per spec 5.2 items 1 to 12: replace round 4's raise and word tests by the round 5 ones (every logo at the
   slider's size for 16, 20, 24, 29 and 36 with LinkedIn and Instagram present; the stray `logoMin` checks; no minimum
   note or choice on the page; the off build without a trace); adapt the rest (rows balanced, darkLogos, the page
   script tests, alignment sets and sliders, invariants, meter, SHRINK, the site test's element, export and token
   lists, the `ROUND5` constants).
6. `R5/measure.cjs` per spec 5.3 (copy AUD `measure.cjs`, then only the listed changes); `node --check` it. With
   `SITE_FEATURES=previews,signature npm run build:site && npm run dev` (one server; stop it when done) run
   `QUICK=1 NOPAGE=1 node <R5>/measure.cjs` once: exit 0 and every target at 0 apart from the info items; the full run
   is the lead's.
7. Commit on `signature-1216`: "Email signature tool, round 5 order B: every logo at the slider's size, no minimum note
   or choice, W-D3/W-F7/W-I96 made true" + the two attribution lines.

**Done when** (from `linktocard/`, `TMPDIR` set):
- `npm run typecheck` reports 0 errors (A and B together);
- `SITE_FEATURES=previews,signature npm run build:site` succeeds, then `npx vitest run -c vitest.node.config.ts
  tests/node/signature-core.test.ts tests/node/signature-alignment.test.ts tests/node/signature-page.test.ts
  tests/node/signature-messages.test.ts tests/node/signature-site.test.ts tests/node/signature-invariants.test.ts
  tests/node/signature-meter.test.ts tests/node/signature-shrink.test.ts tests/node/signature-look.test.ts
  tests/node/signature-icons.test.ts tests/node/page-scripts-safari15.test.ts` all pass;
- `SITE_FEATURES=previews npm run build:site`, then `find site/dist -iname '*signature*'` prints nothing and
  `grep -ci signature site/dist/_headers` prints 0 (round 4's off check); rebuild with `signature` afterwards;
- `grep -rn "logo_min\|logoMin\|LOGO_MIN\|belowMinimum\|logoRowSize\|raisedBy\|sig-logo-min\|sig-logo-raise\|logoNetworkMinPx\|tilePx"
  site/public/assets/js site/pages scripts/signature-site-tokens.ts` prints nothing;
- the `QUICK=1 NOPAGE=1` measure run of step 6 exits 0 with its targets at 0.
**Report:** the commit; the tests changed, removed and added; the measure run's summary; any sentence that differs from
wording.md "Round 5" (there must be none).

### 6.3 After both orders (the lead)

1. `npm run typecheck`, `npm test` once; the off build `SITE_FEATURES=previews npm run build:site` (no `signature` in
   `site/dist` names or `_headers`); a review of both commits.
2. `cd linktocard && SITE_FEATURES=previews,signature npm run build:site && npm run dev` (one server, stopped after);
   `node R5/measure.cjs` (full run), targets of 5.3.
3. Screenshots (R5): copy SHOTS4 `shots.cjs` and `compose.py` to `R5/shots/` and change only: the header (round 5; it
   writes `size-16.png`, `size-24.png`, `size-36.png`, `layouts-24.png`, `white-24.png`); the manifest without
   `raise-default`; `logoSize(page, px)` only sets the slider (`await slider(page, px); await page.waitForTimeout(300);`)
   and every call drops its third argument; the raise-default block goes; `WORDS` goes and the size labels read
   "`{device}`, `{bg}` preview, logos `{px}` px (LinkedIn, X and Instagram as logos), side layout, medium text, Brand
   colours, device pixel ratio 2"; the layouts-24 and white-24 labels lose ", Instagram as a word"; `record()` replaces
   `logoMinNote` and `raiseNote` by `minimumChoices: await page.locator('#sig-logo-min, #sig-logo-raise-note,
   [name^="logo_min_"]').count()` (0 expected) and adds `logoSizes`: the distinct sizes of the preview's logo pictures
   (the slider's alone expected); `compose.py` without `'raise-default'` in `COLUMNS`. `OUT` stays the script's own
   folder; `BASE` from the environment. Run against the local server (and, after a staging deploy the owner allows,
   against staging with `BASE`).
4. The wording list (R6): wording.md "Round 5", "The round 5 drafts to approve", checked against the code.

---

## 7. Risks and owner notes

- **Brand guidelines.** Logos at 16 to 28 px for Instagram and 16 to 20 px for LinkedIn are below the smallest sizes
  their guidelines give (29 px; 21 px on the [in]), both read from search summaries of their official pages. The owner
  chose this knowing it. The page no longer claims that the logos follow the networks' minimums; it does not say that
  they do not (a disclosure is offered to the owner separately). LinkedIn's files were downloaded under brand terms the
  owner accepted; drawing them below LinkedIn's minimum may be outside those terms, so the repository no longer says the
  logo is "used under" them (C11, C15, C19, C22, C27, C28).
- **The default is unchanged** (36 px): only a visitor who moves the slider below 30 (Instagram) or 21 (LinkedIn) gets
  logos smaller than round 4 drew; until now those signatures were raised to 30 or showed a word.
- **LinkedIn at 16 to 20 px:** the [in] is LinkedIn's own file scaled smaller; at 16, 17 and 19 px the blue between the
  i and the n is 1 CSS px (2 device px), so on 1x screens the letters look soft (1.3).
- **`s3` only grows:** 71 renders added, none changed (pins check, 5.1 item 4); the generator keeps every committed
  recipe and stops when a fresh one would differ, so a mistake here cannot alter a served render silently.
- **Bundle:** about +17.8 KB of source in the Worker (`icon-data.ts`); order A reports the dry run's numbers.
- **Order A's commit is not green on its own** (the tokens script and B's tests read the removed config); B's commit
  makes it whole. The lead runs the full suite after B.
- Round 4 staging signatures stay valid (every `s3` URL they use is unchanged); signatures made in round 4 at a raised
  30 px keep 30 px.
- No mail app was tested for the new sizes (as round 4: Chromium only); the markup is round 4's.
