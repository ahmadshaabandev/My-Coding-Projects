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
| `own/link.svg` | ours | the drawing `link` of `site/tool-icons.ts` (`TOOL_ICONS.link`, two links of a chain) as of 2026-12-16, its class attributes removed, drawn with `fill="none" stroke="#000" stroke-width="2"` | ours; a copy, so a later change of the site's tool icon does not change the `s1` icon |
| `flags.json` | `flag-icons` 7.8.0 (npm) by lipis | `country.json`: code and English name of every entry with `iso: true` (249) plus `xk`, `sh-ac`, `sh-ta` (252), sorted by code | MIT (`flag-icons/LICENSE`) |
| (flag drawings, not vendored) | `flag-icons` 7.8.0 | `flags/4x3/{code}.svg`, rasterised once into `site/public/assets/signature-flags/v1/` | MIT |
| `calling-codes.json` | `libphonenumber-js` 1.13.18 (npm) | `metadata.min.json`, `country_calling_codes`, regions as flag codes (AC, TA, XK to `sh-ac`, `sh-ta`, `xk`; region 001 left out; it has none in this version) | MIT (`libphonenumber-js/LICENSE`, without the author's e-mail address); the data comes from Google's libphonenumber, Apache-2.0 (`libphonenumber-js/LICENSE.Apache`) |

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
| Facebook | meta.com/brand/resources/facebook/logo | the "f" logo "to drive to your presence on Facebook"; complete circle, no recolouring, white "f"; min 16 px | brand `0866ff` with a white "f" |
| Instagram | meta.com/brand/resources/instagram | glyph "in any solid color"; a row of social icons needs no call to action; min 29 px; half the glyph as clear space | any colour (brand `ff0069`) |
| GitHub | github.com/logos | "as a social button to link to your GitHub profile"; black or white; no altering | brand `181717`, white |
| TikTok | TikTok brand guidelines (third-party copy) | not stated; colour, black or white; no recolouring | brand `000000`, white |
| WhatsApp | meta.com/brand/resources/whatsapp/whatsapp-brand | "You shouldn't modify any colors in our logos" | brand `25d366` only |
| Telegram | telegram.org/tour/screenshots | "feel free to use these Telegram logos ... Just make sure people understand you're not representing Telegram officially"; no colour rule found | brand `26a5e4` with a white plane only |
| Pinterest | business.pinterest.com/en/brand-guidelines | the badge must link to your own account; black or white "when color usage is limited"; no colour change, no outline | brand `e60023` (the current red; Simple Icons still has the old `bd081c`) with a white "P", black |
| Threads | meta.com/brand/resources/threads | no permission needed below print size; colours not stated | brand `000000` only |

Not drawn as logos (spec-round2.md 6.1): LinkedIn (removed from Simple Icons at LinkedIn's request; LinkedIn requires
its own unaltered artwork and acceptance of its brand terms), YouTube (every use "must be approved"), Snapchat (needs
Snap's own ghost artwork), Discord (the symbol alone is restricted). They are words in the logo row.

Two-tone logos (Facebook, Telegram, Pinterest): Simple Icons draws the mark as a hole in the disc. The generator fills
a circle (centre 12, 12, radius 12 on the 24 grid) behind it and paints the hole white, as these networks ask.
