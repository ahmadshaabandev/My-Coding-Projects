# Sources of the email signature tool's pictures

The inputs of `scripts/build-signature-icons.ts`, vendored here so that the build needs no package and no network.
Checked on 2026-12-16 (branch `signature-1216`). Design and decisions: `reports/email-signature-tool/spec-round2.md`
(1.1 to 1.8, 6.1 to 6.4) at the repository root; the research behind them was done the same day.

How each fact was obtained: **opened** = read from the file or package itself; **search summary** = from web search
summaries, because every official brand page was blocked by the network policy of the session that did the research.
No brand rule below was read first-hand. Before production someone should open each brand page and confirm its row
(spec-round2.md 6.2).

## Files

| File here | Package, version | Original path | Licence (opened) |
|---|---|---|---|
| `simple-icons/{x,facebook,instagram,github,tiktok,whatsapp,telegram,pinterest,threads}.svg` | `simple-icons` 16.41.0 (npm) | `icons/{id}.svg`, byte for byte | CC0-1.0 (`simple-icons/LICENSE.md`); trademarks are not licensed (CC0 4.1; the package's `DISCLAIMER.md` asks users to "seek the correct permissions") |
| `material-symbols/{apartment-fill,call-fill,mobile,chat-fill,fax-fill,mail-fill,language,event-fill,location_on-fill}.svg` | `@material-symbols/svg-400` 0.51.0 (npm; marella's packaging of Google's Material Symbols) | `rounded/{name}.svg`, byte for byte | Apache-2.0 (`material-symbols/LICENSE`) |
| `own/link.svg` | ours | the drawing `link` of `site/tool-icons.ts` (`TOOL_ICONS.link`, two links of a chain) as of 2026-12-16, its class attributes removed, drawn with `fill="none" stroke="#000" stroke-width="2"`; since `s2` (round 4, `spec-round4.md` 1.5) with `viewBox="1 1 22 22"` (was `0 0 24 24`): the chain spans 22 of 24 units, so it now fills the square in its larger dimension like every Simple Icons glyph, centred, scaled uniformly; nothing else of the drawing changed | ours; a copy, so a later change of the site's tool icon does not change the `s2` icon |
| `flags.json` | `flag-icons` 7.8.0 (npm) by lipis | `country.json`: code and English name of every entry with `iso: true` (249) plus `xk`, `sh-ac`, `sh-ta` (252), sorted by code | MIT (`flag-icons/LICENSE`) |
| (flag drawings, not vendored) | `flag-icons` 7.8.0 | `flags/4x3/{code}.svg`, rasterised once into `site/public/assets/signature-flags/v1/` | MIT |
| `calling-codes.json` | `libphonenumber-js` 1.13.18 (npm) | `metadata.min.json`, `country_calling_codes`, regions as flag codes (AC, TA, XK to `sh-ac`, `sh-ta`, `xk`; region 001 left out; it has none in this version) | MIT (`libphonenumber-js/LICENSE`, verbatim); the data comes from Google's libphonenumber, Apache-2.0 (`libphonenumber-js/LICENSE.Apache`) |

Material Symbols compared with Google's own repository (opened through GitHub raw, `google/material-design-icons`
at commit `10ecc14790612ca8fd164e3f4ffe9c16fc50d5b7`, files
`symbols/web/{name}/materialsymbolsrounded/{name}[_fill1]_48px.svg`, the optical size of the npm files): the path of
`apartment-fill`, `call-fill` and `chat-fill` is identical; `mobile`, `fax-fill`, `mail-fill`, `language`,
`event-fill` and `location_on-fill` are the same drawings with slightly different coordinates in Google's current
files (a later revision). The npm files are the ones used.

## Network logos: what each network's rules say (all search summaries)

| Network | Brand page | What it permits for a link from a signature | Colours used here (catalogue: `src/signature/icon-catalog.ts`) |
|---|---|---|---|
| X | about.x.com/en/who-we-are/brand-toolkit | not stated; black or white only (third party) | brand `000000`, white |
| Facebook | meta.com/brand/resources/facebook/logo | the "f" logo "to drive to your presence on Facebook"; complete circle, no recolouring, white "f"; min 16 px (the slider's smallest size; no network minimum is applied since round 5, owner decision 2026-12-17) | brand `0866ff` with a white "f" |
| Instagram | meta.com/brand/resources/instagram | glyph "in any solid color"; a row of social icons needs no call to action; min 29 px (a fact of its rules; not applied since round 5, owner decision 2026-12-17: the logo follows the slider from 16 px); half the glyph as clear space | any colour (brand `ff0069`) |
| GitHub | github.com/logos | "as a social button to link to your GitHub profile"; black or white; no altering | brand `181717`, white |
| TikTok | TikTok brand guidelines (third-party copy) | not stated; colour, black or white; no recolouring | brand `000000`, white |
| WhatsApp | meta.com/brand/resources/whatsapp/whatsapp-brand | "You shouldn't modify any colors in our logos" | brand `25d366` only |
| Telegram | telegram.org/tour/screenshots | "feel free to use these Telegram logos ... Just make sure people understand you're not representing Telegram officially"; no colour rule found | brand `26a5e4` with a white plane only |
| Pinterest | business.pinterest.com/en/brand-guidelines | the badge must link to your own account; black or white "when color usage is limited"; no colour change, no outline | brand `e60023` (the current red; Simple Icons still has the old `bd081c`) with a white "P", black |
| Threads | meta.com/brand/resources/threads | no permission needed below print size; colours not stated | brand `000000` only |

Not drawn as logos (spec-round2.md 6.1): YouTube (every use "must be approved"), Snapchat (needs Snap's own ghost
artwork), Discord (the symbol alone is restricted). They are words in the logo row. LinkedIn was one of them in round 2
(removed from Simple Icons at LinkedIn's request; LinkedIn requires its own unaltered artwork and acceptance of its
brand terms); since round 3 it is drawn from LinkedIn's own files (next section) while `SIGNATURE.linkedinLogo` is
true, and is a word again when it is false.

Two-tone logos (Facebook, Telegram, Pinterest): Simple Icons draws the mark as a hole in the disc. The generator fills
a circle (centre 12, 12, radius 12 on the 24 grid) behind it and paints the hole white, as these networks ask. At 2x, P
is the circle's coverage of a pixel and G the logo's. A pixel is interior when P = 255 at it and at its 8 neighbours
(outside the picture counts as 0): alpha 255, white share (P - G) / P. Every other pixel is the rim (since `s2`, round 4,
`reports/email-signature-tool/spec-round4.md` 1.5): when one of its 4 neighbours is fully covered by the circle (P =
255; `s2` asked for an interior one) with a white share of at least 1/2 and here 2G < P, it is the white mark reaching
the rim (Facebook's stem, Pinterest's "P"): alpha P, white share (P - G) / P; otherwise alpha G and no white, the logo's
own outline in its own colour. In `s1` every pixel had white share (P - G) / max(P, G); the circle is not exactly each
logo's outline (Facebook's is centred at 12, 12.044, Pinterest's radius is 11.97), so some rim pixels got a share of
white, a pale ring on dark backgrounds. That is why the set moved to `s2` before production. In `s2` the last row of a
white mark had no interior neighbour, so Facebook's stem and Pinterest's "P" stopped one device pixel short of the
disc's edge, with a nub of white where the row above was interior; that is why the set moved to `s3` before `s2` was
ever served (polish 3).

## LinkedIn (round 3, 2026-12-17, `reports/email-signature-tool/spec-round3.md` 1.1; round 4, the [in] square, `spec-round4.md` 1.1; round 5, every slider size, `spec-round5.md` 1.3)

**The files.** The owner downloaded LinkedIn's brand kit after accepting LinkedIn's brand terms and provided it on
2026-12-17. Three of its files are vendored in `linkedin/`, byte for byte (copied with `cp`); the kit's other file
(`LI-China-In-Bug.png`) and the zip are not in the repository and are never published. They are LinkedIn's trademark
artwork; the repository's licence does not cover them (`linkedin/NOTICE`). Since round 5 the tool also draws the logo
below the 21 px minimum of LinkedIn's guidelines (rules table below), at the owner's decision of 2026-12-17. Nothing
under `scripts/` is published: the site build publishes `site/public` only, and the icon route serves our scaled
renders.

| File here | sha256 | Pixels (opened) | Colour of every pixel with alpha > 0 (opened) | Parts (8-connected, alpha > 0) | [in] square: crop box (`art.crop`) | Canvas side (`art.side`) | Registered mark (dropped) | Glyph |
|---|---|---|---|---|---|---|---|---|
| `linkedin/LI-In-Bug.png` | `3c0149f26168b5fe0f43e68664abe40341a6443b3cd435d18a73e12f64f8b600` | 635 x 540, 8-bit RGBA, not interlaced | `#2867b2` only | 3 | x 0-536, y 0-535 (537 x 536) | 537 | ring x 560-634, y 466-539 and "R": 1,849 pixels | `li` |
| `linkedin/InBug-Black.png` | `b80ab65537aad1b5013da98fe82d1c36c1bb4ca896fe7829a880cc5f307693ca` | 840 x 779, same format | `#000000` only | 3 | x 0-779, y 0-778 (780 x 779) | 780 | ring x 798-839, y 627-668 and "R": 750 pixels | `liblack` |
| `linkedin/InBug-White.png` | `ed22a5ab46c171e3449708ff34923de7298da00ac204c7f85444db05bf888791` | 840 x 779, same format | `#ffffff` only | 3 | as black | 780 | the same boxes: 747 pixels | `liwhite` |

All three have 17 alpha levels (0, 16, 32 ... 240, 255); the letters "in" are transparent (the square is opaque around
them), as LinkedIn drew them. The blue is the file's `#2867b2`, not the `#0A66C2` that palette sites give.
`scripts/build-signature-icons.ts` (`artSquare`) checks each file's sha256, size and single colour on every run. It
then uses only the [in] square, at the owner's decision of 2026-12-17: the file's alpha is labelled in 8-connected parts
of alpha > 0; the largest part (the square) is kept and every other pixel is set to 0, which removes exactly the
registered-trademark sign (its ring and its "R"; it cannot be read at signature sizes: at 36 px the "R" is 2.7 CSS px
tall in the blue file and 1.1 px in the black and white files); the part's box must equal the catalogue's `art.crop`, otherwise the run stops. The box is one column
wider than tall only through anti-aliasing, so it goes into the smallest square that holds it (side `art.side`, the
box at the top left, one transparent row left over, nothing cut). That square is scaled with an exact-area box filter,
one factor on both axes, to 2x of each size (2 x px by 2 x px, served as px by px like every other logo), and keeps the
16 coverage levels every glyph uses. Nothing else is changed: nothing is recoloured, reshaped or redrawn, the square
keeps LinkedIn's shape, colour and proportions, and each glyph is drawn only in its file's colour. The files here stay
unmodified. Measured on the renders (21 to 40 px in round 4; 16 to 20 px added in round 5): the ink is off centre by
at most 0.10 device px and fills 0.996 to 1.000 of the square in its larger dimension; no halo, no blur pixel. At
16 px (32 device px) the letters stay open: the i's stem and the n's legs are 4 fully transparent device px wide, and the
blue between the i and the n is 2 fully opaque device px (also at 17 and 19 px; 3 at 18, 20 and 21 px).

**LinkedIn's rules as we apply them** (icons.md 2.1 of the round 2 research; evidence labels as there; no official
page was opened):

| Rule | Evidence | How it is applied |
|---|---|---|
| Use the artwork provided, never recreate it | official page, via search | only these files; the Font Awesome redraw is never used |
| Only the approved colour variations (blue, black, white); do not modify colour or shape | official page, via search (that the variations are blue, black and white: third party) | three glyphs, each in its file's only colour; other colours answer 404 |
| No circle, no extra container; must stand alone | official page, via search | `tile: 'forbidden'`: no light tile is built for LinkedIn |
| Minimum 21 px tall on screen, measured on the [in] box | official page, via search | **not applied since round 5, owner decision 2026-12-17**: the logo follows the slider, 16 to 40 px, so at 16 to 20 px it is below this minimum. Round 4 applied 21 (`logoNetworkMinPx.linkedin`; the [in] square fills 536 of 537 rows, 20.96 px at 21), round 3 22 (the whole file's 540 rows) |
| Clear space: 2x, x the width of the vertical stroke of the letter "i" | official via search (the logo page and the policies page; defined on the full logo, applied to the [in] alone by inference) | `logoNetworkClearRatio.linkedin` 0.3, measured 0.295 on these files (the i-stroke is 79 of 536 px, 115 of 779); the third-party "one [in]" of round 3 is dropped (an official statement wins) |
| Not the most prominent element | official page, via search | every logo is the same size, the slider's (`reports/email-signature-tool/spec-round5.md` 1.1) |
| Registered mark: shown unless too small to be legible | official via search (the exception "would no longer be visible or legible") | cropped off, it cannot be read at signature sizes; no text found that allows or forbids cropping the provided file (`reports/email-signature-tool/spec-round4.md` 1.1). LinkedIn could confirm (trademarkrequest@linkedin.com) |
| Which symbol: the ® version for "digital materials served on product microsites and ads", the ™ version for "print and digital materials not served on sites like emails, case studies, and presentations" | official via search (the same page; the sentence can be read more than one way) | the files here carry the ®; on a plain reading LinkedIn's rule for emails names the ™ version. With the crop neither is shown, which the legibility exception allows; if a symbol is ever wanted in emails it would be the ™ artwork (ask LinkedIn), not these files |
| Link from a signature to a profile, company or group page | official page, via search | links only to linkedin.com (round 2's `socialHostOk`) |

The switch is `SIGNATURE.linkedinLogo` in `src/config.ts` (true since 2026-12-17). False: LinkedIn is a word in the logo
row and the route answers every `/i/s3/li*` URL like an unknown image; the recipes stay (an `s3` recipe is never
removed), so turning it off after production emails use the logo breaks those logos. Round 3's glyphs `linkedin`,
`linkedinblack` and `linkedinwhite` (the whole files, only ever on staging under `/i/s1/`) are gone; the new ids `li`,
`liblack` and `liwhite` make sure no cache holds round 3's artwork under them.
