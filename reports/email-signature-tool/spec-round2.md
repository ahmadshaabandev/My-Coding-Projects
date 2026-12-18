# Email signature tool, round 2: addendum to the build spec

Written 2026-12-16 for branch `signature-1216` (head `642822e`), staging only. It adds to
`reports/email-signature-tool/spec.md` (version 1) and wins where the two differ. Paths are relative to `linktocard/`
unless they start with `reports/`. "SIG2" is the scratch folder
`/tmp/claude-0/-home-user-My-Coding-Projects/70f133a4-117f-556d-9972-d1c5365e2e92/scratchpad/sig-r2/`; its research
notes are `SIG2/research/icons.md` (logos, brand rules), `SIG2/research/addition2.md` (contact icons, flags, server
rendering) and `SIG2/research/code.md` (the version 1 code). Every visitor-visible sentence named here is a draft in
`reports/email-signature-tool/wording.md`, section "Added during the build", subsection "Round 2"; none is approved.

What the owner asked (2026-12-16): real logos for the networks with brand, accent or grey; Telegram, Pinterest,
Snapchat, Threads, Discord and a website icon, keeping "Other"; WhatsApp from a phone number and Telegram from
@username; a font choice; plurals; the dark-mode check; SHRINK's plain text with addresses; `rel="noopener"`; the Word
clean-up; then (second addition) contact icons per line with icons, text labels or neither, flags next to phone
numbers (and in the name or address line) as hosted PNGs, and icons and logos rendered on our server in a colour the
visitor picks. Version 1's colour controls and social link fields stay.

What this addendum reverses in version 1 (the spec text itself is updated by work order ICONS, 4.1 step 12):
- spec.md principle 4 ("No remote requests are built into the signature ... Our social links have no image files"):
  a signature with icons, logos or flags now points at picture files on our domain.
- spec.md 3.5 and `site/tool-icons.ts` lines 11-12 ("nothing here is or imitates another company's mark"): the
  network logos are the networks' own marks, unmodified, used only to link to the visitor's own profiles; the
  site's own tool icons keep that rule.
- spec.md 10.2 row "Real social icons ... Default: do not build": built.
- `tests/node/signature-site.test.ts` lines 198-209 ("no Worker switch, no route"): there is now one switch and one
  route (2.3).

---

## 1. Decisions

### 1.1 How icons, logos and flags get into a signature

Three kinds of picture, all PNG, all 2x of their CSS size, every `<img>` with `width`, `height`, `alt`, `border="0"`
and the A11 style of client-rules.md (no SVG, no icon font, no `data:` and no base64 anywhere in a signature):

| Kind | What | Where it comes from | URL (absolute in a copied signature) |
|---|---|---|---|
| contact icon | 9 glyphs before contact details | the icon route, drawn in any colour | `{origin}/i/s1/{glyph}-{rrggbb}-{px}.png` |
| logo | 9 network logos, plus our link icon for "Website" and "Other" | the icon route, only in colours the network's rules allow | the same |
| flag | 252 country flags | static files of the "signature" site feature | `{origin}/assets/signature-flags/v1/{cc}-{w}.png` |

**The icon route** (`GET|HEAD /i/s1/:file`, work order SERVER): a Worker route that assembles a palette PNG from a
stored recipe and the requested colour (`SIG2/research/addition2.md` 3.2: 0.006 ms, byte size independent of the
colour). One URL segment under `/i/` (already in `run_worker_first` and `WORKER_PATHS`), registered before
`/:userId/:file`; `s1` can never be a user id (`u_` + 16 base36 characters). Switch `SIGNATURE_ICONS_ENABLED`: "true"
for development and staging, "false" for production. When off, the handler calls `next()`, so the answer is exactly
the one any unknown `/i/s1/x.png` gets (404 "Image not found ..."), with no word about the tool.

**Validation** (anything else: `next()`, i.e. the same 404):
- file matches `^([a-z][a-z0-9]{1,15})-([0-9a-f]{6})-([0-9]{2})\.png$` (lower case only, no `#`, no 3-digit hex);
- the glyph is in `SIGNATURE_GLYPHS` (1.2);
- `px` is in `SIGNATURE.socialIconPx` for social glyphs and `link`, in `SIGNATURE.contactIconPx` for contact glyphs;
- the colour is allowed for the glyph: `anyColour`, or equal to `brand`, or to one of its `variants` (1.3). So our
  server never hands out a recoloured logo, even for a hand-made URL.
- the query string is ignored (not part of the cache key); GET and HEAD only.

**Response:** `Content-Type: image/png`, `Content-Length`, `Cache-Control: public, max-age=31536000, immutable`,
`ETag: "s1-{glyph}-{rrggbb}-{px}"` (304 through `matchesEtag`/`notModified` of `src/lib/http.ts`). No
`Cross-Origin-Resource-Policy` (it would block web mail). The response is put in `caches.default` (lead ruling;
`addition2.md` 3.3 measured that drawing costs less than the lookup, so the owner may drop it later). No `console.*`,
no rate limit, no D1, R2 or KV access: our code records nothing about these requests.

**Permanence.** What a URL under `/i/s1/` or `/assets/signature-flags/v1/` returns never changes and is never removed:
old emails point at it, and Gmail's proxy may keep old copies. New glyphs or flags may be added to `s1`/`v1`; a redraw,
a different rasteriser output or a new colour rule for an existing glyph goes to `s2`/`v2`. Tests pin every byte:
`tests/node/fixtures/signature/icons-s1-sha256.json` (every glyph, every size, colours `000000`, `ffffff`, `2563eb`
where allowed, and the brand colour) and `tests/node/fixtures/signature/flags-v1-sha256.json` (every flag file). The
generator refuses to overwrite an existing flag file with other bytes. Once a production signature exists, the switch
must never go back to "false" and the feature's flag files must stay published (GO-LIVE section 22, work order
SERVER).

**Origin.** The page builds image addresses from `location.origin` at run time (`deps.origin`), so staging copies
point at staging and production copies at linktocard.com. Allowed origins: `https://` + host (+ port), or
`http://localhost` / `http://127.0.0.1` (+ port) for `npm run dev`; anything else falls back to
`DEFAULT_ICON_BASE = 'https://linktocard.com'`. Signatures made on staging break when staging changes: acceptable for
testing only (owner note 6.3).

**The preview** writes the same paths root-relative (`/i/s1/...`, `/assets/signature-flags/v1/...`): same-origin,
allowed by `img-src 'self'`, and still free of `http:` (the invariant test of 8.5 keeps passing; its title and the
comment in `signature-look.js` lines 8-10 become "no request to another origin"). The preview therefore requests the
chosen icons and flags from our server; the privacy sentences say exactly that (1.16).

**Static flags.** `site/public/assets/signature-flags/v1/{cc}-16.png` (32 x 24 file, shown 16 x 12) and
`{cc}-20.png` (40 x 30, shown 20 x 15). Published only with the "signature" site feature (a prefix rule in
`scripts/build-site.ts`), cached by a `_headers` block of their own (`public, max-age=31536000, immutable`) inside
`# feature:signature` markers, served without the Worker.

### 1.2 Glyphs (the ids are part of every URL and never change)

| Glyph id | Used for | Kind | Source file | Licence of the drawing | Colours | Sizes (CSS px) |
|---|---|---|---|---|---|---|
| `office` | company line | contact | `@material-symbols/svg-400` 0.51.0 `rounded/apartment-fill.svg` | Apache-2.0 (Google Material Symbols) | any | 14, 16, 18 |
| `phone` | phone | contact | `rounded/call-fill.svg` | Apache-2.0 | any | 14, 16, 18 |
| `mobile` | mobile | contact | `rounded/mobile.svg` (outlined: the filled one reads as a slab) | Apache-2.0 | any | 14, 16, 18 |
| `chat` | WhatsApp contact line | contact | `rounded/chat-fill.svg` (a neutral bubble: WhatsApp forbids recolouring its logo) | Apache-2.0 | any | 14, 16, 18 |
| `fax` | fax | contact | `rounded/fax-fill.svg` | Apache-2.0 | any | 14, 16, 18 |
| `email` | email | contact | `rounded/mail-fill.svg` | Apache-2.0 | any | 14, 16, 18 |
| `web` | website line | contact | `rounded/language.svg` | Apache-2.0 | any | 14, 16, 18 |
| `calendar` | booking link | contact | `rounded/event-fill.svg` | Apache-2.0 | any | 14, 16, 18 |
| `pin` | address | contact | `rounded/location_on-fill.svg` | Apache-2.0 | any | 14, 16, 18 |
| `link` | "Website" and "Other" in the logo row | own | `TOOL_ICONS.link` of `site/tool-icons.ts` (ours), drawn with `fill="none" stroke="#000" stroke-width="2"` | ours | any | 30, 36, 42 |
| `x`, `facebook`, `instagram`, `github`, `tiktok`, `whatsapp`, `telegram`, `pinterest`, `threads` | logos | social | `simple-icons` 16.41.0 `icons/{id}.svg` | CC0-1.0 (trademarks not licensed: 6.2) | 1.3 | 30, 36, 42 |

Two-tone logos: `facebook`, `telegram`, `pinterest` have a white inner mark on a coloured disc (their rules ask for a
white "f", plane and "P", not a see-through one). The generator renders the glyph and a plate circle (cx 12, cy 12,
r 12 on the 24 grid); white share = plate coverage minus glyph coverage. Every other glyph is one colour on a
transparent background.

The Material files are taken from the npm package of SIG2's research (`SIG2/a2-pkgs/node_modules/@material-symbols/svg-400`,
Marella's packaging of Google's set, Apache-2.0). If GitHub raw is reachable, ICONS compares each file with Google's
`google/material-design-icons` `symbols/web/{name}/materialsymbolsrounded/{name}[_fill1]_24px.svg` and records in
`scripts/signature-icons/SOURCES.md` whether they matched ("opened") or not checked.

### 1.3 Networks (the logo row)

Order and fields are version 1's, then the five new ones, then "Website" (checkbox), then "Other". "A network appears
when its link is filled." `maxSocialLinks` becomes 15 (13 networks + Website + Other; the test `SOCIAL_NETWORKS.length
+ 2 === maxSocialLinks` replaces `+ 1`).

| id (field `social_<id>`) | Name = alt | Hosts (`socialHostOk`) | Input | In the logo style | Glyph | Brand | `variants` (colours the rules allow besides brand) | `anyColour` | Brand rules (icons.md, all search summaries) |
|---|---|---|---|---|---|---|---|---|---|
| `linkedin` | LinkedIn | linkedin.com | URL | **word** | – | – | – | – | brand.linkedin.com: only LinkedIn's own unaltered artwork; removed from Simple Icons at LinkedIn's request |
| `x` | X | x.com, twitter.com | URL | logo | `x` | `000000` | white `ffffff` | no | about.x.com brand toolkit: black or white only (third party) |
| `facebook` | Facebook | facebook.com, fb.com | URL | logo | `facebook` | `0866ff` (white "f") | – | no | meta.com/brand/resources/facebook/logo: no recolouring, circle complete, min 16 px |
| `instagram` | Instagram | instagram.com | URL | logo | `instagram` | `ff0069` | – | **yes** | meta.com/brand/resources/instagram: "any solid color"; min 29 px; row of icons allowed |
| `youtube` | YouTube | youtube.com, youtu.be | URL | **word** | – | – | – | – | youtube.com/howyoutubeworks/resources/brand-resources: every use "must be approved" |
| `github` | GitHub | github.com | URL | logo | `github` | `181717` | black `181717`, white `ffffff` | no | github.com/logos: allowed "as a social button to link to your GitHub profile"; no altering |
| `tiktok` | TikTok | tiktok.com | URL | logo | `tiktok` | `000000` | white `ffffff` | no | TikTok brand guidelines (third-party copy): colour, black, white; no recolouring |
| `whatsapp` | WhatsApp | wa.me, whatsapp.com | URL, or a phone number (1.7) | logo | `whatsapp` | `25d366` | – | no | meta.com/brand/resources/whatsapp: "You shouldn't modify any colors" |
| `telegram` (new) | Telegram | t.me, telegram.me | URL, or `@name` / `name` (1.7) | logo | `telegram` | `26a5e4` (white plane) | – | no | telegram.org/tour/screenshots: free use, do not imply you represent Telegram; no colour rule found, so brand only (L3) |
| `pinterest` (new) | Pinterest | pinterest.com, pin.it, pinterest.ca, pinterest.co.uk, pinterest.com.au, pinterest.de, pinterest.fr, pinterest.es, pinterest.it, pinterest.jp, pinterest.com.mx | URL | logo | `pinterest` | `e60023` (white "P"; not Simple Icons' old `bd081c`) | black `000000` | no | business.pinterest.com/brand-guidelines: badge must link to your own account; black or white "when color usage is limited" |
| `snapchat` (new) | Snapchat | snapchat.com | URL | **word** | – | – | – | – | needs Snap's own ghost artwork; the Simple Icons silhouette is not it and is invisible on white (1.10:1) |
| `threads` (new) | Threads | threads.com, threads.net | URL | logo | `threads` | `000000` | – | no | meta.com/brand/resources/threads: no permission needed below print size; colours not stated (black logo) |
| `discord` (new) | Discord | discord.com, discord.gg | URL | **word** | – | – | – | – | discord.com/branding: the Clyde symbol alone "is restricted"; no recolouring |
| Website (checkbox `social_website`) | Website | – (the `website` field, typed once) | – | logo | `link` | – (brand = main colour) | – | yes | ours |
| Other (`social_custom_label`, `social_custom_url`) | its label | any | URL | logo | `link` | – (brand = main colour) | – | yes | ours |

"**word**" means: in the logo style these networks are a compact word link in the icon row, with the same height and
spacing as the logos (2.2 WORDCELL), never an imitation logo. Turning one into a logo later is one line in
`SOCIAL_NETWORKS` (`logo: null` to the glyph id) plus one entry in `SIGNATURE_GLYPHS` with its official file (6.1).

Not offered at all: Behance (Adobe licenses its logos only by agreement), Dribbble, Medium, Reddit (no rules found or
permission usually needed). The owner's correction did not ask for them; "Other" covers them as a word or our link
icon.

The Pinterest country hosts are from memory, not verified this session (owner note 6.5). Look-alikes stay refused:
a host must equal a listed host or end with "." + a listed host.

### 1.4 The colour of icons and logos

One control for both, `icon_colour`: **Brand colours** (default), **Main colour** (version 1's accent), **Grey**
(`ICON_GREY = '#767676'`), **Black** (`#000000`), **White** (`#ffffff`), **Your own** (any `#rrggbb` in `icon_hex`).
Version 1's colour controls (accent swatches, text colour, colour of the smaller lines) stay exactly as they are.

`resolveIconColour(glyph, options)` gives the colour actually drawn:
- contact glyphs and `link` (ours): Brand colours → the main colour; any other choice → that colour.
- a social glyph: Brand colours → `brand`; Black → `variants.black` if present, else `000000` if `anyColour`, else
  `brand`; White → `variants.white`, else `ffffff` if `anyColour`, else `brand`; Main colour, Grey, Your own → that
  colour if `anyColour`, else `brand`.
- `kept` is true when the choice is not Brand colours and is not honoured; honoured means `anyColour`, or a variant
  for the chosen Black or White, or a brand hex equal to the requested colour (X, TikTok and Threads are black
  already). Every network present in the signature with `kept` is named in one visible note (W-I32). So: Facebook,
  WhatsApp and Telegram never change; X and TikTok are black and take White; GitHub is near-black (`181717`) and
  takes White; Threads stays black; Pinterest takes Black; Instagram takes every choice.

Contrast (non-text, WCAG 1.4.11): `iconColourCheck(options, limits, pictures)` checks every picture of the signature
drawn in a colour the visitor chose against `#ffffff` and `#121212`, minimum `SIGNATURE.iconContrastMin` = 3: the
contact icons, our link icon, and each logo drawn in another colour than its brand colour (Instagram in any colour; X,
TikTok and GitHub in White; Pinterest in Black). Below it the page shows W-I33 (white) or W-I34 (dark) under the icon
colour, with the lowest ratio (review fix ICO-2: the check used to run only when a contact or link icon was shown).
Brand-colour logos are never checked: their colour is not the visitor's to change (WhatsApp is 1.98:1 on white,
Telegram 2.77:1, measured in icons.md 1.4). A ratio printed in any contrast note is rounded down when rounding would
make it read as the minimum ("4.4 to 1", not "4.5 to 1", for 4.488; review fix EMA-4).

### 1.5 Sizes, shapes and spacing

- Logos: `social_icon_size` small, medium, large = `SIGNATURE.socialIconPx` `[30, 36, 42]` (Instagram's minimum is
  29 px; no smaller size is offered). Gap between logos = half the size (15, 18, 21 px: Instagram asks for half the
  glyph as clear space, Facebook for half its width). At most `ICONS_PER_ROW = 7` per row, and a row ends before it
  would be wider than 343 px (a 375 px phone less 16 px on each side) together with what stands beside it: the
  picture's column in side (width + 12), bar (16, plus width + 16) and divider (26, plus width + 12, plus the name
  column at its narrowest: its longest word, 0.65 of its size per character, + 24 px with a name flag). The gap
  cells carry `min-width`, so a window narrower than the row makes it scroll instead of closing the gaps.
  Logos only, nothing beside: 7 at small (300 px), 6 at medium (306 px), 5 at large (294 px). A word (LinkedIn,
  YouTube, Snapchat, Discord, Other's label) is counted 0.65 of the text size per character, more than Courier New's
  0.6 (measured in Chromium here; Verdana was not installed, so it was not measured). A label in capitals can be wider
  than counted (review fixes LEAD-1, PAG-4).
- Contact icons follow the text size: small, medium, large = `SIGNATURE.contactIconPx` `[14, 16, 18]` (line heights
  16, 18, 20). Each sits in a cell 6 px wider than the icon.
- Flags: 16 x 12 before numbers and the address, 20 x 15 after the name (`SIGNATURE.flagPx` `[16, 20]`, the width;
  height is 3/4).
- Shapes: official shapes only. No round or square containers, no `border-radius` anywhere (Outlook for Windows
  (classic) ignores it; client-rules.md 2.2). Facebook, Telegram and Pinterest are discs because their logos are.

### 1.6 Dark mode (stated in the spec, the page and the owner notes)

- Contact icons are one colour on a transparent background: they show the chosen colour on any background, so the
  3:1 check runs on both backgrounds (1.4).
- Black logos (X, TikTok, GitHub, Threads) are 1.05 to 1.12:1 on `#121212`. Their rules forbid outlines and halos and
  a baked white tile could count as a container, so they are kept as the networks draw them; the dark preview shows
  it, and the logo hint says so (W-I24). White is offered for X, TikTok and GitHub, but a signature cannot switch per
  reader, so White makes them invisible on white paper instead.
- The two-tone discs (Facebook, Telegram, Pinterest) carry their white mark inside the disc and read on both.
- Flags carry a baked hairline (one device pixel, black at 18 % opacity, opaque pixels only) so white flags (Japan,
  Cyprus, Korea, Lebanon) show on white paper; on dark paper the hairline is invisible and the flag's own colours show.
- Mail apps' dark modes may invert or not invert pictures; not established (client-rules.md 2.6). The page makes no
  claim about it.

### 1.7 Contact lines and their markers

Lines, in this order (`CONTACT_LINES`): `company`, `phone`, `mobile`, `whatsapp`, `fax`, `email`, `website`,
`booking`, `address`.

New fields: `fax` (tel, `maxPhoneChars`, shown as typed, never linked), `booking` (URL, `withScheme` + `safeUrl`, label
= `websiteLabel(href)`, linked, accent and underline like the website). WhatsApp is not typed twice: the existing
`social_whatsapp` box takes a link or a number, and a radio `whatsapp_show` says where it goes: `social` (default:
the social row only, version 1), `line` (a contact line only), `both`. The contact line shows the number: the cleaned
typed text when a number was typed, `+` + the digits of a `https://wa.me/<digits>` link, and otherwise no line and the
note `whatsapp-no-number` (W-I62); with `line`, such a link then stays in the social row, as W-I62 says (review fix
EMA-2). Its link is the `wa.me` address (`target="_blank" rel="noopener"`). A `https://wa.me/+<digits>` link is written
without the "+" (wa.me takes digits only), and a typed value that starts with "+", "00" or a digit (full width too) is
read as a number, so it is refused as one (`bad-whatsapp`), never as an address (review fix ICO-7).

Markers: `contact_marks` = `none` (default; version 1's output), `labels` or `icons`; per line a checkbox
`mark_<line>` (default on; the page sends `'on'` or `'off'`, and a missing value counts as on).

| Line | Glyph | Alt and plain-text word (W-I5) | Short label (W-I6) |
|---|---|---|---|
| company | `office` | Company | (none: a company name needs no label; in labels mode it stays in the role line) |
| phone | `phone` | Phone | T: |
| mobile | `mobile` | Mobile | M: |
| whatsapp | `chat` | WhatsApp | WA: |
| fax | `fax` | Fax | F: |
| email | `email` | Email | E: |
| website | `web` | Website | W: |
| booking | `calendar` | Booking | B: |
| address | `pin` | Address | A: |

No letter is used for two lines. Version 1's typed labels (`phone_label`, `mobile_label`) are kept: in `labels` mode
a typed label replaces the default ("Office" instead of "T:"); in `icons` and `none` modes it is written after the icon
(or alone), as version 1 writes it. In `icons` mode with `mark_company` on, the company leaves the role line and
becomes the first contact row with the office icon.

Where the markers go:
- `icons` mode, or any flag on a contact row (1.8): the contact details become one table, a row per line (2.2
  DETAILS). Not in the compact layout.
- `labels` and `none` modes without flags: version 1's lines, with each item's label before it (2.2 LBL).
- The compact layout never has icons or flags (W-B53 changed); in `labels` mode it writes the labels.

Hint W-I2 says that icons are pictures some mail apps hide until the reader allows them, and that short labels always
show (client-rules.md: Outlook classic blocks remote pictures by default, search summary; marked VERIFY).

### 1.8 Flags

- Source: `flag-icons` 7.8.0 by lipis, `flags/4x3/*.svg`, MIT ("Copyright (c) 2013 Panayiotis Lipiridis"). All 249
  ISO 3166-1 flags plus `xk`, `sh-ac`, `sh-ta` (252). Rasterised with the repository's `@resvg/resvg-wasm` 2.6.2 at
  32 x 24 and 40 x 30, hairline of 1.6, smallest of truecolour or exact palette PNG, zlib level 9. About 207 KB for
  the 504 files (addition2.md 2.1). Not emoji: Windows shows flag emoji as letters (the owner's point).
- Country names: `flag-icons/country.json` English names, fixed at generation (not `Intl.DisplayNames`).
- Calling codes: `libphonenumber-js` 1.13.18 `metadata.min.json` `country_calling_codes` (MIT; data from Google's
  libphonenumber, Apache-2.0), reduced at generation to `{code: [cc, ...]}` (AC to `sh-ac`, TA to `sh-ta`, XK to `xk`,
  region `001` left out). Neither library is shipped or added to the repository.
- Detection, `detectCountry(number)`: digits after a leading `+` (or `00`); the longest prefix of 1 to 3 digits that
  is a key wins (codes are prefix-free). One country: preselected, with W-I15 ("Flag taken from +961: Lebanon. Change
  it here if it is not right."). Several (+1, +7, +39, +44, +47, +61, +212, +262, +290, +358, +590, +599): no flag until
  the visitor picks; those countries are listed first, with W-I16. Non-geographic codes (+800, +808, +870, +878, +881,
  +882, +883, +888, +979) and numbers without `+`: no detection; the list is still there. Area codes are never used.
- Controls: checkbox `flags` (off by default) "Show a flag before each phone number"; when on, a select per number
  (`flag_phone`, `flag_mobile`, `flag_whatsapp`, `flag_fax`; first option "No flag" `''`). The page preselects from
  the number until the visitor changes that select by hand. One more flag: radio `flag_place` = `none` (default),
  `name` (after the name, 20 x 15), `address` (before the address, 16 x 12), with select `flag_place_country`.
- Alt text = the country's English name. The flag before a number is linked like the number (tel: or wa.me).

### 1.9 Fonts (replaces spec.md 3.4's font table)

`font` (the body text; version 1's control, now ten options) and the new `name_font` (`same`, default, or one of the
ten) and `name_weight` (`bold`, default, or `regular`); `size` stays small, medium, large (12/16, 13/18, 14/20; the
name at size + 2). Every stack is written inline on every text cell (FS), on the name span when `name_font` is not
`same`, on box and word cells, and on every `<img>` for its alt text. No web font, no font link, no `@font-face`.

| id | Option (W-B54) | Exact stack written | Visible note |
|---|---|---|---|
| `arial` (default) | Arial | `Arial,Helvetica,sans-serif` | |
| `helvetica` | Helvetica | `Helvetica,Arial,sans-serif` | W-I43 (Helvetica is not on Windows; untested in Outlook classic) |
| `verdana` | Verdana | `Verdana,Geneva,sans-serif` | |
| `tahoma` | Tahoma | `Tahoma,Geneva,sans-serif` | |
| `trebuchet` | Trebuchet MS | `'Trebuchet MS',Arial,sans-serif` | |
| `georgia` | Georgia | `Georgia,'Times New Roman',serif` | |
| `times` | Times New Roman | `'Times New Roman',Times,serif` | |
| `courier` | Courier New | `'Courier New',Courier,monospace` | |
| `segoe` | Segoe UI | `'Segoe UI',Arial,sans-serif` | W-I44 (a Windows font; others see Arial or similar) |
| `system` | Your device's system font | `'Segoe UI',system-ui,-apple-system,Roboto,Arial,sans-serif` | W-I45 |

Outlook for Windows (classic) and missing fonts: client-rules.md says Outlook falls back to Times New Roman for web
fonts it cannot load; whether Word walks a stack whose first family is missing is not established. So every stack but
Helvetica starts with a font Windows has (the system stack starts with Segoe UI, Windows' own system font; Mac and
phones then use `system-ui`). Helvetica keeps its name first, because putting Arial first would make the choice
meaningless; W-I43 says it is untested. `mso-font-alt` is not used: it is in `EDITOR_ONLY` of the SHRINK editor step
and of lint L30, so the tool's own output would be flagged (code.md 1.6).

Name span (2.4). With `name_font` `same` and `bold`, the output is version 1's byte for byte.

### 1.10 Text colours and the dark-mode check (owner item 5)

The check uses `#121212` as the dark background (the preview's dark paper, `signature-core.js` line 70 and
`signature-look.js` line 13). Version 1's thresholds were 4.5:1 on white (`contrastLightMin`) and **3:1** on dark
(`contrastDarkMin`): that is why `#666666` (3.26:1 on `#121212`) and `#767676` (4.12:1) passed on dark.

Now `contrastDarkMin` is 4.5. No text colour can reach 4.5:1 on both: white needs relative luminance at most 0.183,
`#121212` (luminance 0.0060) needs at least 0.202. The defaults stay the ones that pass on white (`#666666` 5.74,
`#767676` 4.54; the accent presets 5.02 to 5.70) and therefore warn on dark (3.26, 4.12; presets 3.29 to 3.74). A
lighter grey such as `#7d7d7d` reaches 4.55 on dark but falls to 4.12 on white.

Page: under each colour field below 4.5 on white, W-B26 as before; below 4.5 on dark, W-B27 (changed wording); once in
`#sig-colour-note` when any W-B27 shows, W-B27b (no colour passes both; a mail app's dark mode may change colours);
W-B28 (changed) when nothing is below 4.5 on white. Tests at 3.3:1 (`#676767`, 3.31), 4.1:1 (`#767676`, 4.12) and 4.5:1
(`#7d7d7d`, 4.55 on dark and 4.12 on white).

### 1.11 Plurals (owner item 4)

One helper in `signature-messages.js` chooses the form: `pluralForm(n)` is `new Intl.PluralRules('en-US').select(n)`
('one' only for 1), and `counted(n, oneId, otherId, values)` fills the chosen sentence with `values` plus `n`
formatted with thousands separators. Every count goes through it:
- count words as fragments (one id each form): characters (W-N1, W-N2), links (W-N3, W-N4), emails a day (W-N5,
  W-N6), days (W-N7, W-N8), style rules (W-N9, W-N10), pixels (W-N11, W-N12), parts (W-N13, W-N14), pictures (W-N15,
  W-N16), and the hidden data of W-S62b (W-N17 "{bytes} of this file is" for 1 byte, KB and MB; W-N18 "{bytes} of
  this file are" for 0 and 2 to 1,023 bytes; chosen by `bytesPart(bytes)`);
- sentences whose other words agree get a singular sentence: W-L4s, W-L5s, W-L5c (for W-L5b), W-L6s, W-L7s, W-L10s,
  W-L11s, W-L13s, W-L16s, W-L17s, W-L18s, W-L36s, W-LT1s, W-M16s, W-S38s. `CODE_IDS.ruleOne` maps each rule to its
  singular id.
- changed to use fragments: W-B33b, W-M1, W-M1b, W-M2, W-M5, W-M20, W-M21, W-M31, W-M35, W-A3, W-A11, W-S9, W-S34,
  W-S58, W-S59 (items 2 and 3), W-S62b, W-L29, W-L30, W-L32, and every new count sentence (W-I20, W-I53).
- left as they are: `{w} x {h} pixels` (pictures are at least `imageMinWidthPx` 24 wide), counts that are always 2 or
  more (config limits), `formatBytes` (already "1 byte").

The ids keep the shape the page test needs (`W-[A-Z]+[0-9]*[a-z]?`), and every one appears as a literal in
`signature.js` or in `CODE_IDS`. The sentences are in wording.md "Round 2".

### 1.12 Plain text

**BUILD** (`buildPlainText`, replaces spec.md 3.10; words, no symbols, no flags):
```
{name}
{title}, {company}
{extra}                                    not in compact
Phone: {phone}
Mobile: {mobile}
WhatsApp: {whatsapp number}                when whatsapp_show is line or both
Fax: {fax}
Email: {email}
Website: {website href}
Booking: {booking href}                    not in compact
Address: {address on one line}             not in compact
{network name}: {url}                      one per social link, in field order; the Website entry is left out
{cta_text}: {cta_url}                      not in compact
                                           one empty line, then the disclaimer
{disclaimer}
```
The words are `CONTACT_WORDS` (W-I5) + ": ". Typed phone labels are not used in the plain text (the words are).

**SHRINK** (owner item 6): "Copy as plain text", the text part of "Copy the signature" and the meter's text size use
`linkedTextOf(tree)` (2.6 of the interfaces), which writes link addresses the way BUILD does:
- a link's label is its text; if it has none (a picture link), the `alt` texts of its pictures joined by a space;
- its address: the `href` for http and https; the address after `mailto:` (decoded, without `?...`); the number after
  `tel:`;
- the label "is" the address when, both lower-cased and stripped of a leading `scheme:` or `scheme://`, a leading
  `www.` and a final `/`, they are equal; then the address is written once, in place;
- a label that is empty is replaced by the address in place;
- otherwise the link is written as `{label}: {address}` on a line of its own;
- afterwards, lines made only of separators (`|`, `·`, `•`, `-`, `–`, `—`, `/`, `,`, spaces, no-break spaces) are
  dropped, and such separators at the start or end of a line are trimmed.
So `LinkedIn | X | Instagram` becomes three lines `LinkedIn: https://...`, and a pasted icon row gives
`LinkedIn: ...` lines from the alt texts. `textOf` (the look check) does not change.

Review fix ICO-1 (BUILD's own contact rows put the icon, the flag and the text each in its own link to the same
address): a picture link (no text of its own) whose address is also the address of a link with text, anywhere in the
signature, is not written; a `label: address` line is not written when another link gives the same address in place
(BUILD's Website entry); a `https://wa.me/<digits>` link written as its own number counts as a number, like `tel:`;
table cells without a block inside share one line with the cells next to them ("T: +1 555 0100"); and a word picture
(`options.wordPicture`, which SHRINK sets for our contact icons other than the company's, on `iconHosts`) gives its alt
text as "Phone: " before the next text of its row written in place. A BUILD signature read back then gives each
address once, no flag's country, and in icons mode BUILD's own lines ("Phone: +961 1 234 567"); an address with a map
link is written "1 Main St, Springfield: https://maps...".

### 1.13 `rel="noopener"` (owner item 7)

- BUILD: every link with `target="_blank"` (http and https links: names, website, booking, WhatsApp line, social
  words, boxes, logos, the CTA, the picture link, icon and flag wrappers) is written
  `<a href="..." target="_blank" rel="noopener" style="...">`. Preview links keep `href="#" tabindex="-1"`, no target,
  no rel. Version 1's fixtures (`tests/node/fixtures/signature/core/*.html`) and every test that pins exact HTML are
  regenerated.
- SHRINK sanitiser: `rel` is allowed on `a`. Its value is filtered: tokens split on white space, lower-cased, only
  `noopener`, `noreferrer`, `nofollow` kept, duplicates removed, in written order. A kept `target="_blank"` link whose
  tokens lack `noopener` gets it appended; a link that had no `rel` gets `rel="noopener"` right after `target`. An
  empty result removes the attribute. The builder invariant `serialize(sanitize(buildSignature(x))) ===
  buildSignature(x)` keeps holding.
- W-B33's measured figures grow by 15 characters per link (` rel="noopener"`): a box 582 to 597 and 399 to 414, a word
  182 to 197 and 204 to 219. W-B33 changes to "about 410 to 600" for a box (arithmetic on the version 1
  measurements; PAGE re-measures after the merge and corrects the draft if different).

### 1.14 The Word clean-up (owner item 8)

Reproduced with `tests/node/fixtures/signature/html/word-signature.htm` and the six samples of
`SIG/dl/size-wordsig/` (scratch of round 1), after the clean-up and every step with `editor-css` ticked
(`SIG2/spec/word.mts`, `word2.mts`):
- **Already gone:** every `@page` and `@font-face` rule (the sanitiser drops every at-rule and counts it), every `o:p`
  element (unwrapped: an empty `<o:p></o:p>` leaves nothing).
- **Still there, fixture:** the style block `p.MsoNormal, li.MsoNormal, div.MsoNormal{margin:0;margin-bottom:0;
  font-size:11pt;font-family:"Calibri",sans-serif}a:link, span.MsoHyperlink{color:#0563C1;text-decoration:underline;
  text-underline:single}.MsoChpDefault{font-family:"Calibri",sans-serif}div.WordSection1{page:WordSection1}`; inline
  `mso-bidi-font-family`, `mso-spacerun` (2), `tab-stops`, `mso-tab-count`; classes `WordSection1`, `MsoNormal`; one
  paragraph holding only `&nbsp;`.
- **Still there, samples:** the same rules plus `.MsoPapDefault`, `span.SpellE{mso-spl-e:yes}`,
  `span.GramE{mso-gram-e:yes}`, `span.EmailStyle17{...}`, `p.MsoAutoSig`, `p.MsoNoSpacing`; inline
  `mso-ascii-font-family`, `mso-hansi-font-family`, `mso-fareast-font-family`, `mso-bidi-font-*`, `mso-padding-alt`,
  `mso-border-*-alt`, `mso-line-height-alt`, `mso-margin-*-alt`, `mso-color-alt`, `mso-table-layout-alt`,
  `mso-ignore`, `text-underline`.

Changes, all in the `editor-css` step of `site/src-browser/signature-html.ts` (the look check stays the guard):
1. Always removed: `mso-spl-e`, `mso-gram-e` (spelling and grammar marks) and `page` (it names an `@page` rule the
   clean-up has always removed).
2. Removed when the text is Latin only (the existing `latinOnly` rule): `mso-fareast-font-family`,
   `mso-bidi-font-family`, `mso-bidi-font-size`, `mso-bidi-font-weight`, `mso-bidi-font-style` (fonts for East Asian and
   right-to-left scripts). `LANGUAGE_ONLY` grows to
   `^(mso-(fareast|ansi|bidi)-language|mso-(ascii|hansi|bidi|fareast)-theme-font|mso-(fareast|bidi)-font-family|mso-bidi-font-(size|weight|style))$`.
3. `mso-ascii-font-family` and `mso-hansi-font-family` removed when the same declaration list has `font-family` whose
   first family (quotes removed, case ignored) equals their value (quotes removed): Word then uses that family anyway.
4. Rules that match nothing: a selector of the form `tag?(.class)+(:pseudo)?` is dead when no element of the tree has
   that tag (if given) and all those classes (case ignored). Dead selectors are removed from a rule's list; a rule left
   with none is removed; a rule left without declarations is removed (`rulesText` already does this). Selectors of
   any other form (with `[`, `>`, spaces, `#`) are kept.
5. Kept, because removing them would change the look or Outlook's drawing: rules that style kept parts
   (`p.MsoNormal` margins and font, `a:link` colour, a bare `p{...}`); `mso-spacerun` spans (they hold real spaces);
   `tab-stops` and `mso-tab-count` (Word draws tabs with them); the `mso-*-alt` values, `text-underline`,
   `mso-ignore` and `mso-ansi-font-size` (Outlook for Windows (classic) draws with them); paragraphs holding only
   `&nbsp;` (visible blank lines).
6. Page: when the `editor-css` step was applied and the result still has a style block, the step line is followed by
   W-S80 ("The style block stays: its rules still give parts of the signature their look ... This version cannot
   write them onto each part."). W-S41 (the step's label) is reworded to name what it now removes.

Expected for the fixture after the clean-up and every step (`editor-css` included; the test pins it):
```
<style>p.MsoNormal{margin:0;margin-bottom:0;font-size:11pt;font-family:"Calibri",sans-serif}a:link{color:#0563C1;text-decoration:underline;text-underline:single}</style><div><p class="MsoNormal"><b><span style="font-size:12pt;color:#1F3864">Alex Example</span></b></p><p class="MsoNormal"><span style="font-size:10pt">Sales Manager<span style="mso-spacerun:yes">&nbsp;&nbsp; </span>|<span style="mso-spacerun:yes">&nbsp; </span>Example Ltd</span></p><p class="MsoNormal" style="tab-stops:72pt"><span style="font-size:10pt">Phone:<span style="mso-tab-count:1"> </span>+1 555 0100</span></p><p class="MsoNormal"><span style="font-size:10pt"><a href="mailto:alex@example.com"><span style="color:#0563C1">alex@example.com</span></a></span></p><p class="MsoNormal"><img width="64" height="64" src="Example_files/image001.png"></p><p class="MsoNormal">&nbsp;</p></div>
```
(before: the string printed in 1.14 "Still there, fixture" with `.MsoChpDefault`, `div.WordSection1{page:...}`,
`li.MsoNormal, div.MsoNormal`, `span.MsoHyperlink`, `class="WordSection1"` and `mso-bidi-font-family:Calibri`.) The
`classes` step (ticked by default) then removes `class="WordSection1"`, because no rule uses it any more. If the
implementation keeps the selector separator differently, the test follows the implementation and the reviewer checks
that only the listed parts went.

### 1.15 Size meter and look check

- **BUILD meter.** Icons, logos and flags are linked pictures. `signaturePictures(data, options)` lists each distinct
  address once, in document order, with its exact bytes (`ICON_DATA`: the byte size of an icon does not depend on its
  colour). The page passes each as `{ bytes, kind: pictureKind('hosted', mailApp) }` (`either`; `linked` for
  Thunderbird) to `measure`, next to the picture. Facts get a row "Icons and flags" (W-M4 item 4) with W-I20; the
  per-email line becomes W-I51 (either) or W-I52 (linked) whenever icons or flags are present, followed by W-M13b for
  Outlook classic and W-M11; with the picture in the signature's code it is W-M15 followed by W-I54 (Thunderbird), and
  with the picture added in the mail app W-I55 (W-M13's explanation) follows W-I51 (review fix PAG-8). W-I20 has a
  singular, W-I20s, for one picture (PAG-6); the size guide counts their bytes in "All pictures" and in "Added to each email"
  (`budget(..., { iconBytes })`), with no row per icon. Each different picture is counted once (the wording says so).
- **Fonts** are part of the HTML: a font change changes the characters and bytes the meter shows, and the look check
  sees it as a `style` difference (runs are keyed by font family and weight).
- **SHRINK.** `analyse(..., { iconHosts })` recognises our pictures by host (`location.host` and `linktocard.com`) and
  path (`/i/s1/...`, `/assets/signature-flags/v1/...`) and fills their bytes from `ICON_DATA`; they count as `either`
  with bytes, so the meter measures them. As in BUILD, each of our pictures counts once per address (the meter, the
  size guide and W-I53; review fix EMA-5). The SHRINK picture list shows them as one row (W-I53). No step changes them:
  the `images` step skips remote pictures, no tree step touches `img` attributes, and the sanitiser keeps `https` src,
  `width`, `height`, `border`, `alt` and the wrapping link with `rel`. The look check's layer 1 (`imageRefs`) and
  layer 2 (image boxes) count them. Tests prove all of it (4.3).

### 1.16 Privacy and "no link to us" (redrafts, all in wording.md Round 2)

What is now true, and what the drafts say: what the visitor types or pastes, and their own picture, never leave the
browser. When the visitor shows icons, logos or flags, the **preview** loads those picture files from our server, and
**readers' mail apps** (or their proxies) load them from our domain whenever they show the email. An icon's address
names only the icon, its colour and size; a flag's address names its country (which may have been taken from the
typed number). Our code does not record these requests (the flag files are served without our code running; the
icon route logs and stores nothing about the request). Cloudflare still receives request data such as IP addresses,
as for every request to the site (privacy policy, unchanged).

Changed drafts: W-P2 (lead), new W-P2b, W-D5 (privacy text), W-F1 (FAQ), W-A7 (BUILD output promise), W-F11 (FAQ
"link to you or a tracker"). W-A7b (SHRINK) stays true and unchanged. The legal privacy page is not changed in this
round (staging only); before production the owner decides whether the policy names the icon requests (owner note 6.3).

### 1.17 With the feature off

Production builds without the "signature" feature publish no page, no script, no flag file, no licence file and no
`_headers` block of the tool (the off-build test also reads `_headers`). The icon route is off by its switch and
answers like any unknown image. Nothing names the tool.

---

## 2. Exact HTML

Notation as spec.md 3.2: `{stack}` body stack, `{nstack}` name stack, `{fs}`/`{lh}` size, `{accent}`, `{text}`,
`{muted}`; `{base}` the icon base (absolute origin in a signature, `''` in the preview); `{s}` logo size, `{g}` = `{s}/2`,
`{ip}` contact icon size; `{hex}` six lower-case hex digits without `#`. Style attributes have no final semicolon;
one line, no white space between tags.

### 2.1 Links and pictures

```
LINK(href, label, colour, underline)
  signature: <a href="{href}"[ target="_blank" rel="noopener"] style="color:{colour};text-decoration:{underline|none}"><span style="color:{colour};text-decoration:{underline|none}">{label}</span></a>
  preview:   <a href="#" tabindex="-1" style="...same...">...</a>             (target and rel only for http and https)
WRAP(href, x)
  no href or not http, https, mailto, tel: x
  signature: <a href="{href}"[ target="_blank" rel="noopener"] style="text-decoration:none">{x}</a>
  preview:   <a href="#" tabindex="-1" style="text-decoration:none">{x}</a>
ICONIMG(src, n, alt) = <img src="{src}" width="{n}" height="{n}" alt="{alt}" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:{n}px;height:{n}px;font-family:{stack};font-size:12px;line-height:14px;color:{muted}">
FLAGIMG(src, alt)    = <img src="{src}" width="16" height="12" alt="{alt}" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:12px;font-family:{stack};font-size:12px;line-height:14px;color:{muted}">
NAMEFLAG(src, alt)   = <img src="{src}" width="20" height="15" alt="{alt}" border="0" style="border:0;outline:none;text-decoration:none;width:20px;height:15px;vertical-align:middle;font-family:{stack};font-size:12px;line-height:14px;color:{muted}">
ICONSRC(glyph, hex, n) = {base}/i/s1/{glyph}-{hex}-{n}.png
FLAGSRC(cc, w)         = {base}/assets/signature-flags/v1/{cc}-{w}.png
```
The version 1 picture link (IMG) gains ` rel="noopener"` after `target="_blank"`. NAMEFLAG is the only picture not
in its own cell (inline after the name; Outlook alignment untested, owner note 6.4).

### 2.2 The logo row (`social_style` = `icons`, not compact)

```
LOGOCELL(item) = <td width="{s}" height="{s}" valign="middle" style="width:{s}px;height:{s}px;padding:0;vertical-align:middle;font-size:1px;line-height:1px">WRAP(item.href, ICONIMG(ICONSRC(glyph, resolved hex, {s}), {s}, item.name))</td>
                 glyph: the network's logo; `link` for Website and Other; alt: the network's name, "Website", or Other's label
WORDCELL(item) = <td height="{s}" valign="middle" style="height:{s}px;padding:0;vertical-align:middle;font-family:{stack};font-size:{fs}px;line-height:{lh}px;mso-line-height-rule:exactly;color:{text}">LINK(item.href, item.name, {accent}, none)</td>
                 for linkedin, youtube, snapchat, discord
GAPI           = <td width="{g}" style="width:{g}px;min-width:{g}px;font-size:1px;line-height:1px">&nbsp;</td>   (min-width keeps the gap in a narrow window; PAG-4)
LOGOS          = for each row of up to ICONS_PER_ROW (7) items that fits 343 px with what stands beside it (1.5), k items in the row:
                 TABLE SPACER(2k-1, 8 for the first row, {g} for later rows) <tr> CELL GAPI CELL ... </tr></table>
```
LOGOS takes the place of BOXES in AFTER (spec.md 3.2): `AFTER = BUTTON + (BOXES | LOGOS)`. The compact layout writes
the words style whatever is chosen (version 1). Example, medium (36), one row, Brand colours, accent `#2563eb`,
base `https://linktocard.com`, signature form:
```
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td colspan="5" height="8" style="height:8px;font-size:1px;line-height:1px">&nbsp;</td></tr><tr><td width="36" height="36" valign="middle" style="width:36px;height:36px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://x.com/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s1/x-000000-36.png" width="36" height="36" alt="X" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:36px;height:36px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="18" style="width:18px;min-width:18px;font-size:1px;line-height:1px">&nbsp;</td><td height="36" valign="middle" style="height:36px;padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><a href="https://www.linkedin.com/in/alex" target="_blank" rel="noopener" style="color:#2563eb;text-decoration:none"><span style="color:#2563eb;text-decoration:none">LinkedIn</span></a></td><td width="18" style="width:18px;min-width:18px;font-size:1px;line-height:1px">&nbsp;</td><td width="36" height="36" valign="middle" style="width:36px;height:36px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://example.com/" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s1/link-2563eb-36.png" width="36" height="36" alt="Website" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:36px;height:36px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td></tr></table>
```
Styles: "Brand colours" gives each logo its brand hex; "Main colour", "Grey", "Black", "White", "Your own" change only
the hex in ICONSRC as 1.4 resolves it. Shapes: none to choose (1.5).

### 2.3 Contact details as a table (DETAILS)

Used when `contact_marks` is `icons` or any contact row has a flag, and the layout is not compact. Rows in
`CONTACT_LINES` order, only for lines that exist (`company` only in `icons` mode with `mark_company` on).
```
DETAILS = TABLE ROW ROW ... </table>                       ('' when no row)
ROW     = <tr>MARK FLAG TEXT</tr>
MARK    (present when contact_marks is icons or labels)
  icons, mark on:   <td width="{ip+6}" valign="middle" style="width:{ip+6}px;padding:0;vertical-align:middle;font-size:1px;line-height:1px">WRAP(line href, ICONIMG(ICONSRC(CONTACT_GLYPHS[line], contact hex, {ip}), {ip}, CONTACT_WORDS[line]))</td>
  labels, mark on, label not '':
                    <td valign="middle" style="padding:0 6px 0 0;vertical-align:middle;font-family:{stack};font-size:{fs}px;line-height:{lh}px;mso-line-height-rule:exactly;color:{muted}">{label}</td>
  otherwise:        <td style="padding:0;font-size:1px;line-height:1px">&nbsp;</td>
FLAG    (present only in rows with a flag, when at least one row has one)
                    <td width="22" valign="middle" style="width:22px;padding:0;vertical-align:middle;font-size:1px;line-height:1px">WRAP(line href, FLAGIMG(FLAGSRC(cc, 16), country name))</td>
TEXT    = <td[ colspan="2"] valign="middle" style="padding:0;vertical-align:middle;{FS}">CONTENT</td>
          colspan="2" when some row has a flag and this one does not
CONTENT company   <span style="color:{muted}">{company}</span>
        phone, mobile  [PLABEL(typed label), in icons and none modes] LINK(tel, text, {text}, none) or the escaped text
        whatsapp  LINK(wa.me href, number, {text}, none)
        fax       {fax}
        email     LINK(mailto, address, {text}, none)
        website   WEB (spec.md 3.2)
        booking   LINK(booking href, websiteLabel(booking href), {accent}, underline)
        address   ADDR (spec.md 3.2)
line href: tel (phone, mobile), wa.me (whatsapp), mailto (email), the website, the booking link, the map link
           (address); none for company and fax.
label (labels mode): the typed label for phone and mobile if any, else CONTACT_LABELS[line].
```
Example row, icons mode, medium, teal `#0f766e`, Lebanese phone flag, signature form:
```
<tr><td width="22" valign="middle" style="width:22px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="tel:+9611234567" style="text-decoration:none"><img src="https://linktocard.com/i/s1/phone-0f766e-16.png" width="16" height="16" alt="Phone" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:16px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="22" valign="middle" style="width:22px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="tel:+9611234567" style="text-decoration:none"><img src="https://linktocard.com/assets/signature-flags/v1/lb-16.png" width="16" height="12" alt="Lebanon" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:16px;height:12px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td valign="middle" style="padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><a href="tel:+9611234567" style="color:#666666;text-decoration:none"><span style="color:#666666;text-decoration:none">+961 1 234 567</span></a></td></tr>
```

### 2.4 Inline markers, layouts, name

```
LBL(line)  = <span style="color:{muted}">{label}&nbsp;</span>      (labels mode, mark on, label not '')
PHONE'     = labels mode: [LBL] LINK(...) (the typed label is the label); none mode: version 1's PHONE (PLABEL + LINK)
CONTACT    = PHONE' SEP MOBILE' SEP WHATSAPP' SEP FAX' SEP EMAIL'          (those that exist; WHATSAPP only for line/both)
WEB'  = [LBL] WEB      BOOK = [LBL] LINK(booking, label, {accent}, underline)      ADDR' = [LBL] ADDR
NAME  = same font, bold:    <span style="font-size:{fs+2}px;font-weight:bold;color:{accent}">{name}</span>    (version 1)
        same font, regular: <span style="font-size:{fs+2}px;font-weight:normal;color:{accent}">{name}</span>
        other font:         <span style="font-family:{nstack};font-size:{fs+2}px;font-weight:{bold|normal};color:{accent}">{name}</span>
NAMEX = NAME, or NAME &nbsp; NAMEFLAG(FLAGSRC(cc, 20), country) with flag_place name (not compact)
ROLE' = ROLE without the company when the company is a DETAILS row
```
| Layout | Without DETAILS | With DETAILS |
|---|---|---|
| side, stacked, bar (main) | `LINES(NAMEX, ROLE, EXTRA, CONTACT, WEB', BOOK, ADDR', SOCIALT, CTAL) + AFTER` | `LINES(NAMEX, ROLE', EXTRA) + DETAILS + LINES(SOCIALT, CTAL) + AFTER` |
| divider | left `LINES(NAMEX, title, company, EXTRA)`; right `LINES(PHONE', MOBILE', WHATSAPP', FAX', EMAIL', WEB', BOOK, ADDR', SOCIALT, CTAL) + AFTER` | left without the company when it is a row; right `DETAILS + LINES(SOCIALT, CTAL) + AFTER` |
| compact | `LINES([NAME, ROLE] joined by SEP, [PHONE', MOBILE', WHATSAPP', FAX', EMAIL', WEB'] joined by SEP, SOCIALT)`; never icons, flags, booking | – |

With the defaults (none mode, no new field, no flag, words style, `name_font` same, bold) the output is version 1's
plus ` rel="noopener"`.

---

## 3. Interfaces

### 3.1 `src/config.ts` (SIGNATURE and FEATURE_FLAGS)

Added by ICONS (new keys only; no existing value changes there):
```ts
  // round 2: icons, logos and flags (spec-round2.md 1.5); sizes in CSS px, files are 2x
  contactIconPx: [14, 16, 18],   // small, medium, large text
  socialIconPx: [30, 36, 42],    // logo size small, medium, large (Instagram's minimum is 29)
  flagPx: [16, 20],              // flag widths: before numbers and the address, after the name (height = 3/4)
  iconContrastMin: 3,            // our check for icon colours (WCAG 1.4.11, graphics)
```
and `FEATURE_FLAGS.signatureicons = 'SIGNATURE_ICONS_ENABLED'`. Changed by CORE: `contrastDarkMin: 4.5`,
`maxSocialLinks: 15`. Nothing else; no other file holds a limit.

### 3.2 Generated and catalogue modules (ICONS)

`src/signature/icon-catalog.ts` (hand-written, the single source of glyph policy):
```ts
export const ICON_SET = 's1';
export const FLAG_SET = 'v1';
export type GlyphKind = 'contact' | 'own' | 'social';
export interface SignatureGlyph {
  id: string;                 // URL id, /^[a-z][a-z0-9]{1,15}$/
  kind: GlyphKind;            // contact: contactIconPx; own and social: socialIconPx
  anyColour: boolean;
  brand: string | null;       // 'rrggbb' for social glyphs, null for contact and own
  variants: Readonly<{ black?: string; white?: string }>;
  plate: 'circle' | null;     // two-tone: white share = plate minus glyph
  source: Readonly<{ set: 'material-symbols' | 'simple-icons' | 'own'; file: string; version: string; licence: string }>;
}
export const SIGNATURE_GLYPHS: readonly SignatureGlyph[];   // the 19 rows of 1.2, in that order
export function glyphById(id: string): SignatureGlyph | undefined;
export function glyphSizes(glyph: SignatureGlyph): readonly number[];
export function colourAllowed(glyph: SignatureGlyph, hex: string): boolean;   // anyColour || brand || a variant
```
`src/signature/icon-data.ts` (generated by `scripts/build-signature-icons.ts`; header "generated, do not edit"):
```ts
export interface IconRecipe { head: string; trns: string; tail: string; white: readonly number[] }  // base64 x3; white share 0-255 per palette entry
export const ICON_RECIPES: Readonly<Record<string, Readonly<Record<number, IconRecipe>>>>;          // glyph id -> CSS px -> recipe
export const ICON_BYTES: Readonly<Record<string, Readonly<Record<number, number>>>>;                // exact PNG bytes, any colour
```
`src/signature/icon-png.ts`:
```ts
/** The s1 PNG of a glyph at a CSS size in a colour ('rrggbb'), or null when there is no recipe. Pure; no checks of policy. */
export function iconPng(glyph: string, hex: string, px: number): Uint8Array | null;
```
PNG layout: signature, IHDR (2px x 2px, bit depth 4 when at most 16 entries else 8, colour type 3), PLTE (per entry
`round(c * (255 - w) / 255 + w)` per channel, w = white share), tRNS, IDAT, IEND; `crc32` from
`src/render/png-writer.ts`. Recipes are decoded lazily and memoised per isolate.

`site/public/assets/js/signature-icon-data.js` (generated page module; one of the 15 `SIGNATURE_FILES`, 4.1 step 5):
```js
export const ICON_DATA = Object.freeze({
  iconSet: 's1', flagSet: 'v1',
  glyphs: Object.freeze({ phone: Object.freeze({ kind: 'contact', anyColour: true, brand: null, variants: Object.freeze({}), bytes: Object.freeze({ 14: 0, 16: 0, 18: 0 }) }), ... }),
  flags: Object.freeze({ af: Object.freeze({ name: 'Afghanistan', bytes: Object.freeze({ 16: 0, 20: 0 }) }), ... }),   // keys in picker order: English names sorted with Intl.Collator('en')
  callingCodes: Object.freeze({ 1: Object.freeze(['us', 'ag', ...]), 961: Object.freeze(['lb']), ... }),
});
```
(byte values are the real ones.) A Node test checks that its `glyphs` equal `SIGNATURE_GLYPHS` plus `ICON_BYTES`.

### 3.3 The icon route (SERVER)

`src/signature/route.ts`:
```ts
/** GET|HEAD /i/s1/:file; calls next() when SIGNATURE_ICONS_ENABLED is not "true" or the file is not a valid s1 icon. */
export const signatureIconHandler: MiddlewareHandler<AppEnv>;
export function parseIconFile(file: string): { glyph: string; hex: string; px: number } | null;   // syntax + catalogue + size + colour policy
```
`src/routes/images.ts`: `imagesRouter.get('/s1/:file', signatureIconHandler)` right after the `/ai/:file` handler.
The URL format, written once (CORE builds it, SERVER parses it): `/i/s1/{glyph}-{rrggbb}-{px}.png`, glyph and px as
in 1.2, hex lower case; flags `/assets/signature-flags/v1/{cc}-{w}.png`, cc lower case as in `ICON_DATA.flags`.

### 3.4 `signature-core.js` (CORE)

Changed: `FONTS` (10 stacks of 1.9), `SOCIAL_NETWORKS` (13 entries `{ id, name, hosts, logo }`, `logo` = glyph id or
null, in the order of 1.3), `DEFAULT_OPTIONS`, `normalizeFields`, `buildSignature`, `buildPreview`, `buildPlainText`,
`colourChecks` (unchanged code, new threshold). New exports:
```js
export const ICONS_PER_ROW = 7;
export const ICON_GREY = '#767676';
export const DEFAULT_ICON_BASE = 'https://linktocard.com';
export const CONTACT_LINES = Object.freeze(['company', 'phone', 'mobile', 'whatsapp', 'fax', 'email', 'website', 'booking', 'address']);
export const CONTACT_GLYPHS = Object.freeze({ company: 'office', phone: 'phone', mobile: 'mobile', whatsapp: 'chat', fax: 'fax', email: 'email', website: 'web', booking: 'calendar', address: 'pin' });
export const CONTACT_WORDS = Object.freeze({ company: 'Company', phone: 'Phone', mobile: 'Mobile', whatsapp: 'WhatsApp', fax: 'Fax', email: 'Email', website: 'Website', booking: 'Booking', address: 'Address' });  // W-I5
export const CONTACT_LABELS = Object.freeze({ company: '', phone: 'T:', mobile: 'M:', whatsapp: 'WA:', fax: 'F:', email: 'E:', website: 'W:', booking: 'B:', address: 'A:' });  // W-I6
export const CONTACT_MARKS = Object.freeze(['none', 'labels', 'icons']);
export const ICON_COLOURS = Object.freeze(['brand', 'accent', 'grey', 'black', 'white', 'custom']);
export const ICON_SIZES = Object.freeze(['small', 'medium', 'large']);
export function iconSrc(base, glyph, hex, px) -> string                  // ICONSRC of 2.1; hex with or without '#', written lower case without it
export function flagSrc(base, cc, width) -> string                       // FLAGSRC
export function iconBase(origin) -> string                               // the origin if allowed (1.1), else DEFAULT_ICON_BASE
export function ourPicture(src, hosts) -> { type: 'icon', glyph, hex, px, bytes } | { type: 'flag', cc, width, bytes } | null
export function whatsappHref(value, limits) -> string | null             // '+1 555 0101' -> 'https://wa.me/15550101'; needs '+' or '00'; telMinDigits..telMaxDigits; no '(0)'
export function telegramHref(value) -> string | null                     // '@alex_example' or 'alex_example' -> 'https://t.me/alex_example'; /^[A-Za-z][A-Za-z0-9_]{4,31}$/
export function detectCountry(number) -> { code: string, countries: string[] } | null
export function flagCountries() -> Array<{ cc: string, name: string }>   // picker order
export function resolveIconColour(glyph, options) -> { hex: '#rrggbb', kept: boolean }
export function officialColourNetworks(data, options) -> string[]        // names for W-I32, in field order
export function iconColourCheck(options, limits) -> { hex, onLight, onDark, ok }
export function signaturePictures(data, options) -> Array<{ src, bytes, type: 'icon' | 'flag' }>   // distinct, document order, as buildSignature writes them
```
`signature-core.js` imports `ICON_DATA` from `./signature-icon-data.js`.

Form fields read by `normalizeFields` (names = the page's `name` attributes): version 1's, plus `fax`, `booking`,
`social_telegram`, `social_pinterest`, `social_snapchat`, `social_threads`, `social_discord`, `social_website`
(`'on'`/`'off'`), `whatsapp_show` (`social`/`line`/`both`), `contact_marks`, `mark_company` ... `mark_address`
(`'on'`/`'off'`, missing = on), `flags` (`'on'`/`'off'`, missing = off), `flag_phone`, `flag_mobile`, `flag_whatsapp`,
`flag_fax`, `flag_place` (`none`/`name`/`address`), `flag_place_country`, `social_icon_size`, `icon_colour`,
`icon_hex`, `name_font`, `name_weight`, and `icon_base` (the page's origin). A flag value that is not a key of
`ICON_DATA.flags` is ignored.

Data and options (additions):
```js
data.fax: { label: '', text, href: null } | null
data.booking: { href, label } | null
data.whatsapp: { text, href } | null                     // the contact line; null for whatsapp_show 'social'
data.flags: { phone, mobile, whatsapp, fax, address, name }   // each a cc or null; phone flags only with flags 'on'
data.social[]: { id, name, href }                        // + { id: 'website', name: 'Website', href } before 'custom'
options: { template, font, nameFont ('same' | font id), nameWeight ('bold' | 'regular'), size, accent, text, muted,
           socialStyle ('text' | 'boxes' | 'icons'), iconSize, iconColour, iconHex, contactMarks,
           marks: { company: true, ... }, whatsappShow, iconBase }
```
New error and note codes: `bad-whatsapp` (field `social_whatsapp`), `bad-telegram` (`social_telegram`), note
`whatsapp-no-number` (`social_whatsapp`); `bad-colour` for `icon_hex`; `bad-url` and `too-long` for `booking`; `too-long`
for `fax`.

### 3.5 Other CORE modules

- `signature-meter.js`: `budget(measurement, extra, limits)` reads `extra.iconBytes` (number, default 0): added to the
  "images" total; the "images" and "per-email" rows appear when there is a picture or `iconBytes > 0`.
- `signature-shrink.js`: `analyse(source, { engine, limits, pictureMarker, files, iconHosts })`; every model image
  whose src is ours gets `bytes` and `ours: 'icon' | 'flag'`; `plainTextOf(engine, tree)` uses
  `engine.linkedTextOf(tree)`.
- `signature-lint.js`: `EDITOR_ONLY` unchanged; L30 counts the new editor-css removals (1.14 items 1-3) through the
  bundle's `editorCssChars`.
- `site/src-browser/signature-html.ts`: new export `linkedTextOf(tree: SNode[]): string` (1.12); `rel` handling
  (1.13); the editor-css changes (1.14). The size test of the HTML bundle (`signature-html.test.ts` line 150-151,
  90 KB, built 90,390 bytes today) is raised to 96 KB with the reason in the test name.

### 3.6 Page (PAGE)

- `signature-messages.js`: `pluralForm(n)`, `counted(n, oneId, otherId, values)`, `bytesPart(bytes)`; `CODE_IDS.ruleOne`;
  every draft of wording.md Round 2 that the script writes.
- Element ids the script looks up (add to `IDS.build` of `signature-site.test.ts`): `sig-marks-lines`,
  `sig-flags-pickers`, `sig-flag-note-phone`, `sig-flag-note-mobile`, `sig-flag-note-whatsapp`, `sig-flag-note-fax`,
  `sig-flag-place-country`, `sig-logo-options`, `sig-icon-hex-row`, `sig-icon-colour-note`, `sig-icon-kept-note`,
  `sig-font-note`, `sig-name-font-note`. Inputs follow version 1's pattern `sig-f-{name}`.
- Form controls (all reuse `.field`, `.pdf-grid`, `.segmented`, `.check`, `.select`, `.input`, `.hint`):
  Contact group: `fax` (tel, maxlength `[[signature.raw.maxPhoneChars]]`), `booking` (url, `maxUrlChars`), radios
  `contact_marks` (none checked), checkboxes `mark_<line>` (all checked) in `#sig-marks-lines`, checkbox `flags`,
  selects `flag_phone`, `flag_mobile`, `flag_whatsapp`, `flag_fax` in `#sig-flags-pickers` (hidden until `flags`),
  radios `flag_place`, select `flag_place_country`. Social group: five url boxes after WhatsApp and before Other,
  checkbox `social_website`, radios `whatsapp_show` next to the WhatsApp box, a third `social_style` option `icons`,
  `#sig-logo-options` with radios `social_icon_size`. Look group: `name_font` select (first option `same`), radios
  `name_weight`, the ten `font` options, radios `icon_colour`, `#sig-icon-hex-row` with `icon_hex` (maxlength 7) and
  `<input type="color" data-colour-for="icon_hex">`, `#sig-icon-colour-note`, `#sig-icon-kept-note`.
  Country selects are filled by the script from `core.flagCountries()` with `document.createElement('option')`.
- `deps.origin` (default `location.origin`), passed as `icon_base`; SHRINK gets `iconHosts: [host of origin,
  'linktocard.com']`.
- No new sentence token; new inputs use existing `signature.raw.*` tokens.

---

## 4. Work orders

ICONS first, alone. Then SERVER, CORE and PAGE in parallel from the commit that holds ICONS; files are disjoint
between those three. Merges only (no rebase, reset or force); PAGE's tests need CORE's code, so the lead merges CORE
into PAGE's branch (or both into the integration branch) before PAGE's done-when runs. Every shell starts with
`export TMPDIR=/tmp/claude-0/t/sig-r2-<order>` (mkdir -p); never set `NODE_USE_ENV_PROXY`. Each order commits its own
work with the two attribution lines; nothing is pushed or deployed.

### 4.1 ICONS

Read: this file 1.1-1.8, 1.17, 3.1-3.2; `SIG2/research/addition2.md` 1-3; `SIG2/research/icons.md` 1, 3;
`SIG2/scripts/a2/proto.mts` (the prototype recipe and assembler to port); `scripts/build-site.ts` lines 370-445 and
1690-1760; `site/public/_headers`; `tests/node/helpers/production-switches.ts`; `tests/node/signature-site.test.ts`
lines 100-300; `tests/node/production-site.test.ts` lines 240-260, 460-495, 760-780; `tests/node/forbidden-deps.test.ts`
lines 110-130; `src/lib/features.ts`; README "Licences and attribution" (line 5200).

Files (ICONS only): `scripts/signature-icons/` (vendored inputs: `simple-icons/{x,facebook,instagram,github,tiktok,whatsapp,telegram,pinterest,threads}.svg`
from simple-icons 16.41.0 + its `LICENSE.md`; `material-symbols/{apartment-fill,call-fill,mobile,chat-fill,fax-fill,mail-fill,language,event-fill,location_on-fill}.svg`
+ Apache-2.0 `LICENSE`; `flags.json` `{cc: name}` (252, from flag-icons 7.8.0 `country.json`) + flag-icons `LICENSE`
(MIT); `calling-codes.json` (from libphonenumber-js 1.13.18) + its MIT notice and the Apache notice of
libphonenumber's data; `SOURCES.md`: each file, package, version, licence, "opened" or "search summary", brand page
URL and what it permits, the check date 2026-12-16), `scripts/build-signature-icons.ts`, `src/signature/icon-catalog.ts`,
`src/signature/icon-data.ts`, `src/signature/icon-png.ts`, `site/public/assets/js/signature-icon-data.js`,
`site/public/assets/signature-flags/v1/*.png` (504), `site/public/assets/signature-licences.txt` (Material Symbols
Apache-2.0 text with "rasterised and recoloured by Link To Card", flag-icons MIT notice, Simple Icons CC0 note and the
trademark sentence, libphonenumber notices), `tests/node/fixtures/signature/icons-s1-sha256.json`,
`tests/node/fixtures/signature/flags-v1-sha256.json`, `tests/node/signature-icons.test.ts`, `scripts/build-site.ts`,
`site/public/_headers`, `src/config.ts`, `src/types.ts` (`SIGNATURE_ICONS_ENABLED?: string`), `src/lib/features.ts`
(`NAMES.signatureicons: 'Signature icons are'`; never shown, the route calls next()), `wrangler.toml` (one line
`SIGNATURE_ICONS_ENABLED = "true"` in `[vars]` and `[env.staging.vars]`, `"false"` in `[env.production.vars]`, each
with a comment), `tests/node/helpers/production-switches.ts`, `tests/node/signature-site.test.ts`,
`tests/node/production-site.test.ts`, `tests/node/signature-page.test.ts` (only the `SCRIPTS` list), `site/tool-icons.ts`
(the comment of lines 11-12), `README.md` (licences section), `reports/email-signature-tool/spec.md` (one note under
principle 4, 3.5 and 10.2 pointing here). ICONS takes the flag plumbing so that `src/config.ts` has one owner before
the parallel phase and the suite stays green when FEATURE_FLAGS grows.

Steps:
1. Generator `scripts/build-signature-icons.ts` (no new dependency, no browser): resvg-wasm 2.6.2 in Node
   (`initWasm(readFileSync('node_modules/@resvg/resvg-wasm/index_bg.wasm'))`), `node:zlib` `deflateSync` level 9.
   Glyphs: render `currentColor`/fill replaced by black at 2x of each size of `glyphSizes`, square, the glyph fitted to
   the full box (Material files keep their own padding); alpha quantised to 16 levels; plate glyphs keep 4 white-share
   levels and go 8-bit when above 16 entries. Writes `src/signature/icon-data.ts` and the page module.
   `--flags <dir with flag-icons flags/4x3>`: writes missing flag PNGs (hairline, best of truecolour or exact palette,
   level 9) and refuses (exit 1) to change an existing file. `--country-json <file>` and `--calling-codes <file>`
   rewrite the two vendored tables. `--check` writes nothing and exits 1 when the committed recipes do not inflate to
   the freshly rasterised index rows, when `ICON_BYTES` differs from the committed recipes' lengths, or when the page
   module differs from what the committed recipes, the two tables and the flag files give (compressed bytes are never
   compared, so a newer zlib cannot fail it). Exports for tests: `rasterGlyph(id, px)`, `glyphIndices(id, px)` (the
   palette index rows before compression).
2. Run it once with the scratch packages of SIG2 (`a2-pkgs/node_modules/flag-icons`, `a2-pkgs/node_modules/libphonenumber-js`,
   `icons-pkgs/node_modules/simple-icons`, `a2-pkgs/node_modules/@material-symbols/svg-400`); copy the input files
   into `scripts/signature-icons/` first. Pinterest: render at `e60023` (the catalogue says so; nothing in the SVG).
3. `scripts/build-site.ts`: `FEATURE_PUBLIC_PREFIXES: ReadonlyArray<[string, Feature]> = [['assets/signature-flags/', 'signature']]`
   consulted in the copy loop when `FEATURE_PUBLIC_FILES` has no entry; map `assets/js/signature-icon-data.js` and `assets/signature-licences.txt` to
   `signature`; `publishedPublicFile` applies `applyFeatureBlocks(text, switches, source, 'yaml')` to `_headers`.
4. `_headers`: append, between `# feature:signature` and `# /feature:signature`:
   `/assets/signature-flags/*` with `Cache-Control: public, max-age=31536000, immutable` and a comment that a v1 file
   never changes. (It matches no other Cache-Control rule; `/assets/img/*` is not a parent.)
5. Tests pinned: `SIGNATURE_FILES` gets `assets/js/signature-icon-data.js` and `assets/signature-licences.txt` (15);
   new `SIGNATURE_FLAG_FILES` (504 paths, from `ICON_DATA.flags` x `flagPx`) in `production-switches.ts`; the two
   "thirteen" assertions become 15 and the on-minus-off and staging-equals sets include `SIGNATURE_FLAG_FILES`;
   `PAGE_SCRIPT_EXPORTS['signature-icon-data.js'] = ['ICON_DATA']`; the off build: no file under
   `assets/signature-flags/`, and `off.file('_headers')` does not match `/signature/i`;
   `PRODUCTION_SWITCHES.SIGNATURE_ICONS_ENABLED = 'false'`; `API_SWITCHES.signature = 'SIGNATURE_ICONS_ENABLED'`;
   the "no Worker switch, no route" lines of `signature-site.test.ts` become: wrangler.toml holds
   `SIGNATURE_ICONS_ENABLED` "true" in development and staging and "false" in production, and
   `FEATURE_FLAGS.signatureicons` is that name; `SCRIPTS` of `signature-page.test.ts` gets the data module; the
   comments of `production-switches.ts` ("no Worker switch", "thirteen files") are brought up to date.
6. `tests/node/signature-icons.test.ts`: catalogue rows equal 1.2 and 1.3 (ids, kinds, brands, variants); every
   glyph x size recipe exists and `ICON_BYTES` equals `iconPng(...).length` for 3 colours; each PNG decodes with
   `@pdf-lib/upng` to 2x size, every opaque pixel is exactly the colour (two-tone: colour or white mix), alpha within 8
   of `rasterGlyph`; `glyphIndices` of a fresh run equals the inflated IDAT of the committed recipes (compares pixels,
   not zlib bytes); sha256 of every glyph x size x (`000000`, `ffffff`, `2563eb` where allowed, brand) equals
   `icons-s1-sha256.json` and the file has no extra or missing entry; every flag file's sha256 equals
   `flags-v1-sha256.json`, both ways, and its size is 32 x 24 or 40 x 30; `ICON_DATA` equals catalogue + bytes +
   `flags.json` + `calling-codes.json`; `ICON_DATA.flags` is in `Intl.Collator('en')` order; calling codes are
   prefix-free; the 12 shared codes of 1.8 have more than one country.
7. README licences: Simple Icons 16.41.0 (CC0-1.0, no attribution; trademarks not licensed; brand pages), Material
   Symbols (Apache-2.0, served licence file, changes noted), flag-icons 7.8.0 (MIT notice served), libphonenumber-js
   1.13.18 metadata (MIT; Google libphonenumber data Apache-2.0); where the served licence file is.
8. `site/tool-icons.ts` lines 11-12: the tool icons stay our own drawings; the email signature tool's network logos
   (scripts/signature-icons) are the networks' unmodified marks, used only to link to a visitor's own profiles.

Done when (from `linktocard/`):
```
npm run typecheck
npx vitest run -c vitest.node.config.ts tests/node/signature-icons.test.ts tests/node/signature-site.test.ts tests/node/production-site.test.ts tests/node/forbidden-deps.test.ts tests/node/signature-page.test.ts tests/node/page-scripts-safari15.test.ts
SITE_FEATURES=previews,signature npm run build:site && ls site/dist/assets/signature-flags/v1 | wc -l    # 504
npx tsx scripts/build-signature-icons.ts --check                                                    # no output differs
```

### 4.2 SERVER

Read: this file 1.1, 1.17, 3.3; `SIG2/research/addition2.md` 3.3-3.4; `src/routes/images.ts`; `src/lib/http.ts`
lines 120-135; one Workers test that toggles a switch (`tests/ai-switch-off.test.ts`) and one that uses
`caches.default` (`src/routes/og.ts`); `GO-LIVE.md` section 22; README's route list.

Files (SERVER only): `src/signature/route.ts`, `src/routes/images.ts`, `tests/signature-icons-route.test.ts`,
`README.md` (route lines, not the licences section), `GO-LIVE.md` (section 22).

Steps:
1. `parseIconFile`: regex of 1.1, `glyphById`, `glyphSizes` contains px, `colourAllowed`.
2. Handler: switch via `featureEnabled(c.env, 'signatureicons')`, else `next()`; parse, else `next()`; cache key =
   origin + path; `caches.default.match`; on a miss `iconPng`, headers of 1.1, `c.executionCtx.waitUntil(cache.put(...))`;
   `If-None-Match` gives 304; HEAD gives headers with `Content-Length` and no body. No `console`.
3. Workers tests: switch off: `/i/s1/phone-2563eb-16.png` answers exactly like `/i/s1/nothing.png` (status, JSON
   body, `content-type`); switch on: 200, `image/png`, length, `public, max-age=31536000, immutable`, ETag, 304, HEAD;
   bytes equal `iconPng` and the sha256 of 4 pinned files (`phone-2563eb-16`, `facebook-0866ff-36`,
   `instagram-2563eb-30`, `link-ffffff-42`) from `icons-s1-sha256.json`; refusals give the not-found answer:
   `Phone-2563eb-16.png`, `phone-2563EB-16.png`, `phone-#2563eb-16.png`, `phone-25e-16.png`, `phone-2563eb-15.png`,
   `phone-2563eb-36.png` (a logo size), `facebook-000000-36.png` (a colour Facebook does not allow), `nope-2563eb-16.png`,
   `/i/s1/a/phone-2563eb-16.png`; a query string gives the same bytes; no console output (spy).
4. README: the route, its switch, the URL format, that it is staging-only and never changes. GO-LIVE 22: before
   production signatures exist the owner decides; once they exist `SIGNATURE_ICONS_ENABLED` stays "true" and the
   feature's flag files stay published for ever; `s1`/`v1` never change; staging signatures break when staging
   changes; check one icon URL with curl after each deploy.

Done when:
```
npm run typecheck
npx vitest run tests/signature-icons-route.test.ts
npx vitest run -c vitest.node.config.ts tests/node/forbidden-deps.test.ts tests/node/signature-site.test.ts
```

### 4.3 CORE

Read: this file 1.3-1.4, 1.7-1.15, 2, 3.1, 3.4-3.5; spec.md 3.1-3.3, 3.9-3.10, 5.2, 5.5; `SIG2/research/code.md` 1.3-1.6;
`site/public/assets/js/signature-core.js`, `signature-meter.js`, `signature-shrink.js` lines 100-170;
`site/src-browser/signature-html.ts` lines 175-235, 700-760, 1000-1120, 1360-1670.

Files (CORE only): `site/public/assets/js/signature-core.js`, `signature-meter.js`, `signature-lint.js` (only if
needed), `signature-shrink.js`, `site/src-browser/signature-html.ts`, `src/config.ts` (the two values of 3.1),
`tests/node/signature-core.test.ts`, `signature-meter.test.ts`, `signature-lint.test.ts`, `signature-html.test.ts`,
`signature-shrink.test.ts`, `signature-look.test.ts`, `signature-invariants.test.ts`, `signature-own-output.test.ts`,
`tests/node/fixtures/signature/core/*.html` (regenerated, plus `icons.html` and `details.html`).

Steps and tests:
1. Fonts, name span, `DEFAULT_OPTIONS`, `settings()` (1.9, 2.4). Tests: `FONTS` exact; v1 defaults give v1 output +
   rel; a name font and regular weight give the 2.4 spans; L13: Georgia body vs Arial changes `measure().chars`;
   `sameContent` stays true for a font change (layer 1 does not see fonts) and `look.compare` of two hand-made
   snapshots whose run keys differ only in the families Chromium reports for two stacks gives `style`.
2. Networks, inputs (1.3, 1.7): `SOCIAL_NETWORKS` exact with `logo`; `socialHostOk` for every new host and a
   look-alike for each (`t.me.evil.com`, `pinterest.com.evil.net`, `threads.net.example`, `discord.gg.example`);
   `whatsappHref('+1 555 0101') === 'https://wa.me/15550101'`, `00961 1 234 567` → `wa.me/9611234567`, `555 0101`
   null (no country code), `+44 (0)20 7946 0000` null; `telegramHref('@alex_example')`, `'alex_example'`, `'@abc'` null,
   `'1alex'` null; errors `bad-whatsapp`, `bad-telegram`, note `whatsapp-no-number`; website entry; `maxSocialLinks`.
3. Contact lines, markers, flags, DETAILS, LOGOS, LBL (2.2-2.4): exact strings of the two examples in 2.2 and 2.3;
   `colspan="2"` rule; company row only in icons mode; typed label rules; compact never writes icons, flags or
   booking; DETAILS appears for a flag alone; `detectCountry('+961 1 234 567')` is `{code:'961', countries:['lb']}`,
   `'+1 555 0101'` lists 25 countries, `'+800 1234'` and `'555'` null.
4. Colours (1.4, 1.10): `resolveIconColour` for every network x every choice against the table of 1.3;
   `officialColourNetworks`; `iconColourCheck` at `#ffffff`, `#000000`, `#767676`; `colourChecks` with `#676767`
   (3.31, warns on dark), `#767676` (4.12, warns), `#7d7d7d` (4.55 on dark, ok on dark; 4.12 on white, warns).
5. Plain text (1.12): BUILD lines with words; SHRINK `linkedTextOf`: `LinkedIn | X | Instagram` (three links) gives
   three `Name: url` lines; a link whose text is its address once; `mailto:` and `tel:` give the address or number; an
   icon link gives `alt: url`; separators-only lines dropped.
6. rel (1.13): sanitiser cases `rel="NOFOLLOW ugc noopener"` → `nofollow noopener`; `target="_blank"` without rel →
   `rel="noopener"` right after target; `rel="noreferrer"` with target → `noreferrer noopener`; `rel="ugc"` without
   target → removed. Every fixture regenerated; `serialize(sanitize(buildSignature(x))) === buildSignature(x)`.
7. Word (1.14): before and after strings of the fixture; one Latin and one Arabic sample show `mso-bidi-font-family`
   removed and kept; `mso-ascii-font-family:Calibri` next to `font-family:"Calibri",sans-serif` removed,
   next to `font-family:Arial` kept; `li.MsoNormal` removed when no `li` has the class.
8. Meter and SHRINK (1.15): `signaturePictures` distinct and in order; `budget` with `iconBytes`; the keep-icons test:
   build with logos (6 logos + LinkedIn word + Website), icons mode, phone and address flags, name flag; sanitize;
   every step of `REDUCE_ORDER` except `images`; each result keeps every `img` (src, width, height, alt, border) inside
   the same `a href` with `rel`; `sameContent` true; `analyse(..., { iconHosts: ['linktocard.com'] })` gives each our
   picture its `ICON_DATA` bytes; `measure` counts them (`imageBytes` = their sum, mode `either`).
9. Invariants and own output: matrices grow to `socialStyle` x 3 (`text`, `boxes`, `icons`) and, for FULL, `contact_marks`
   x 3 x flags on/off; the expected counts are written as products in the tests; lint finds nothing above `info`;
   the preview (base `''`) holds no `http`.
10. HTML bundle size limit 96 KB (3.5), `npm run build:browser`.

Done when:
```
npm run typecheck
npm run build:browser
npx vitest run -c vitest.node.config.ts tests/node/signature-core.test.ts tests/node/signature-meter.test.ts tests/node/signature-lint.test.ts tests/node/signature-html.test.ts tests/node/signature-shrink.test.ts tests/node/signature-look.test.ts tests/node/signature-invariants.test.ts tests/node/signature-own-output.test.ts tests/node/page-scripts-safari15.test.ts
```

### 4.4 PAGE

Read: this file 1.4-1.12, 1.15-1.16, 3.6; wording.md "Round 2"; spec.md 6 and 7.5; `site/public/assets/js/signature.js`
(field collection, `errorText`, `renderFieldMessages`, `renderSocialTotal`, `renderBuildMeter`, the SHRINK picture list,
`headlineText`, `yearLines`); `signature-messages.js`; `tests/node/signature-page.test.ts`; `tests/node/signature-site.test.ts`
lines 100-180.

Files (PAGE only): `site/pages/tools/email-signature-generator.html`, `site/public/assets/css/signature.css` (layout
only, if a new group needs it), `site/public/assets/js/signature.js`, `signature-messages.js`, `signature-guides.js`
(only if a step changes), `signature-clipboard.js` (only if needed), `signature-look.js` (comment lines 8-10),
`scripts/signature-site-tokens.ts` (only if a token is needed; none is planned), `tests/node/signature-page.test.ts`,
`tests/node/signature-site.test.ts` (IDS, PAGE_SCRIPT_EXPORTS of core and messages, KEYS untouched), a new
`tests/node/signature-messages.test.ts`, `reports/email-signature-tool/wording.md` ("In the code" column of Round 2).

Steps and tests:
1. Controls of 3.6, in the groups named, with the drafts of wording.md Round 2; `FORM_DEFAULTS` gets the new
   defaults; every new text, url and tel input has a maxlength; digits only in the allowed lists (messages: add
   W-I10, W-I60, W-I61, W-L36s; page sentences: W-B33 with its new figures and W-I70, which names "Apache License
   2.0").
2. Field collection: the new names (checkboxes as `'on'`/`'off'`), `icon_base = deps.origin`; `MESSAGE_FIELDS` and
   `MAX_KEY` (`fax`: `maxPhoneChars`); `errorText` for `bad-whatsapp` (W-I60), `bad-telegram` (W-I61), note
   `whatsapp-no-number` (W-I62); a test that every error and note code core can emit has a sentence.
3. Flags: fill the five country selects; detection per number (W-I15, W-I16, candidates first), the preselect stops
   once the visitor changes that select; `#sig-flags-pickers` hidden until `flags` is ticked.
4. Visibility: `#sig-logo-options` only for `icons`; `#sig-icon-hex-row` only for "Your own"; `#sig-marks-lines`
   only for labels or icons; font notes W-I43/44/45 under the select that chose them.
5. Colour notes (1.4, 1.10): W-B26, W-B27, W-B27b, W-B28; W-I33/W-I34 when icons or the link icon are shown; W-I32 with
   `officialColourNetworks`.
6. Plurals (1.11): `pluralForm`, `counted`, `bytesPart`, `CODE_IDS.ruleOne`; every count message changed; tests for 0,
   1 and 2 on each (W-B33b "1 link: about ... characters of HTML.", W-M16s "1 picture is not measured ...", W-M20
   "At 1 email a day on 1 day ...", W-S62b "395 bytes of this file are ..." and "1.2 KB of this file is ...", each
   finding with n = 1 and 2); the page test's `/^1 links: .../` pin becomes `/^1 link: about \d+ characters of HTML\.$/`.
7. Meter (1.15): pictures = the picture + `core.signaturePictures`; facts row W-I20; per-email W-I51/W-I52; budget
   `iconBytes`; SHRINK picture list: our pictures in one row W-I53; `iconHosts`.
8. Privacy and about texts (1.16): W-P2, W-P2b, W-D2, W-D3, W-D5, W-D8, W-F1, W-F7, W-F11, W-A7, W-B53, W-B55, W-B33
   (re-measure after the merge), W-I70 with a relative link to `/assets/signature-licences.txt`.
9. `signature-look.js` comment: "a frame makes no request to another origin; the BUILD preview loads the icons and
   flags the visitor shows from this site".

Done when (on a tree that holds ICONS, CORE and PAGE):
```
npm run typecheck
npx vitest run -c vitest.node.config.ts tests/node/signature-page.test.ts tests/node/signature-messages.test.ts tests/node/signature-site.test.ts tests/node/signature-invariants.test.ts tests/node/page-scripts-safari15.test.ts
SITE_FEATURES=previews,signature npm run build:site
```

### 4.5 After the four orders (the lead)

1. Merge SERVER, CORE, PAGE; `npm test` once (full suite), `npm run typecheck`, the off build
   (`SITE_FEATURES=previews npm run build:site`, no `signature` anywhere in `site/dist` names or `_headers`).
2. Outside the repository, with the pre-installed Playwright: render a built signature in Chromium, run `snapshot`
   and `compare` on two outputs that differ only in the name font (expect `style`), and screenshot.
3. Staging (`npm run deploy:staging`, no production): curl one icon (`/i/s1/phone-0f766e-16.png`: 200, `image/png`,
   immutable) and one flag (`/assets/signature-flags/v1/lb-16.png`).
4. Screenshots (short): a signature with contact icons in a non-default colour (teal `#0f766e`), a Lebanese flag
   before the phone number (+961, detected), Georgia for the name and Verdana for the text, and at least four logos
   (X, Facebook, Instagram, GitHub, TikTok) plus LinkedIn as a word; light and dark preview; the plain text.

---

## 5. Changed and new wording (summary; the drafts are in wording.md "Round 2")

New ids: W-P2b, W-B27b, W-I1 to W-I24, W-I30 to W-I35, W-I40 to W-I45, W-I51 to W-I53, W-I60 to W-I62, W-I70,
W-N1 to W-N18, W-L4s, W-L5s, W-L5c, W-L6s, W-L7s, W-L10s, W-L11s, W-L13s, W-L16s,
W-L17s, W-L18s, W-L36s, W-LT1s, W-M16s, W-S38s, W-S80.
Changed: W-P2, W-D2, W-D3, W-D5, W-D8, W-F1, W-F7, W-F11, W-A7, W-B19, W-B27, W-B28, W-B33, W-B33b, W-B51, W-B53,
W-B54, W-B55, W-M1, W-M1b, W-M2, W-M4, W-M5, W-M20, W-M21, W-M31, W-M35, W-A3, W-A11, W-S9, W-S34, W-S41, W-S58,
W-S59, W-S62b, W-L29, W-L30, W-L32.

---

## 6. Owner notes

### 6.1 Networks: what is a logo, what is a word, and why

- **Logos** (Simple Icons 16.41.0, CC0-1.0, unmodified shapes, official colours): X, Facebook, Instagram, TikTok,
  WhatsApp, Telegram, GitHub, Pinterest, Threads; our own link icon for "Website" and "Other".
- **Words in the logo row** (no logo yet): **LinkedIn** (removed from Simple Icons at LinkedIn's request, PR #11380,
  2024-12-17; LinkedIn requires its own unaltered artwork and acceptance of its brand terms; a third party handing
  out the file is not among its listed exceptions). To turn it into a logo: download the official [in] PNG from
  brand.linkedin.com/downloads and accept LinkedIn's Brand and User Agreements, or ask LinkedIn through its trademark
  request address; then one line in `SOCIAL_NETWORKS` and one catalogue entry with that file (fixed colours).
  **YouTube** (its brand page says every use must be approved through its request form). **Snapchat** (needs Snap's
  own ghost artwork, not obtained; the free silhouette is not it and is invisible on white). **Discord** (the symbol
  alone is restricted to places where the Discord brand is clearly visible).
- **Not offered:** Behance (Adobe licenses its logos only by agreement), Dribbble, Medium, Reddit (no rules found, or
  permission usually needed). "Other" covers them.
- **Narrower than asked:** "Main colour" and "Grey" apply to Instagram, to our link icon and to the contact icons
  only; Black applies to X, TikTok, GitHub, Pinterest, Threads, Instagram; White to X, TikTok, GitHub, Instagram.
  Facebook, WhatsApp and Telegram always keep their colours (Telegram states no colour rule, so it is treated as brand
  only; allowing more is one catalogue line). The page names the networks kept in their colours. No round or square
  containers: Facebook, LinkedIn, Pinterest and YouTube rule them out; for the rest nothing was found.

### 6.2 Sources, licences, attribution

| What | Source | Licence | Attribution duty |
|---|---|---|---|
| network logos | simple-icons 16.41.0 (npm) | CC0-1.0; trademarks not licensed ("seek the correct permissions") | none for the drawings; the brands' rules apply (6.1); trademark line on the page (W-D8) |
| contact icons | Google Material Symbols Rounded 400 via `@material-symbols/svg-400` 0.51.0 | Apache-2.0 | keep the licence with what we distribute (served `/assets/signature-licences.txt`), note the changes (rasterised, recoloured); no visible credit required (we add W-I70 anyway) |
| flags | flag-icons 7.8.0 by lipis (npm) | MIT | keep the copyright and permission notice (served licence file, README) |
| calling codes | libphonenumber-js 1.13.18 metadata (data from Google libphonenumber) | MIT; data Apache-2.0 | notices in the licence file and README |
| link icon | our own drawing (`site/tool-icons.ts`) | ours | none |
| renderer | `@resvg/resvg-wasm` 2.6.2, already a dependency | MPL-2.0 (unchanged) | none new |

Every brand rule comes from search summaries: no official brand page could be opened from this session (proxy 403).
Before production someone should open each brand page (icons.md section "Sources") and confirm the rows of 1.3,
above all LinkedIn, YouTube, Snapchat, Discord, X's and TikTok's white versions and Pinterest's black version. Meta
says it may revoke permission to use its trademarks at any time. Brand rules change: the check date is 2026-12-16.

### 6.3 Risks and decisions

1. **Permanence.** Icon and flag URLs in sent emails must work for years: `s1` and `v1` never change, the route's
   switch must stay on and the flag files published once production signatures exist (GO-LIVE 22). Turning the
   feature off later breaks every signature that uses icons.
2. **Staging signatures** point at the staging host and break when staging changes or goes away.
3. **Privacy.** The preview now requests the icons and flags a visitor shows from our server, and readers' mail apps
   request them whenever they show the email (Apple Mail Privacy Protection may fetch them on delivery). The address
   holds only the icon, colour, size or a country. The page drafts say so; the legal privacy policy is unchanged in
   this staging round and needs the owner's decision before production.
4. **Outlook for Windows (classic):** blocks pictures from the web by default (search summary), so icons may show as
   empty boxes with alt text that does not fit (short labels always show); `border-radius` is not used; 4-bit palette
   PNGs with transparency are untested there; the inline flag after the name may sit on the baseline; Helvetica and
   the system font stack are untested (Helvetica is not on Windows).
5. **Dark mode:** black logos (X, TikTok, GitHub, Threads) nearly vanish on `#121212`; their rules forbid outlines, so
   they stay. The text colours now warn on dark at 4.5:1 for every default (no colour can pass both backgrounds).
6. **Mail apps may embed** linked pictures into each email (Outlook for Mac reported doing so for signature icons): the
   meter shows both figures.
7. **Cost:** the route runs a Worker per request that reaches us (every request to `/i/*` runs the Worker first);
   pricing figures are from memory and not verified this session. `caches.default` saves no CPU (addition2.md 3.3).

### 6.4 Unconfirmed

Telegram's username rule (5 to 32 characters, letters, digits, underscores, starting with a letter) and the Pinterest
country hosts are from memory; how Outlook shows alt text in a 16 px blocked box is inferred; whether Word walks a
font stack whose first family is missing is not established; Gmail's proxy cache lifetime is unknown; Workers Static
Assets file limits are from memory (504 flags fit easily); the Material Symbols files come from Marella's npm
packaging of Google's set unless ICONS could compare them with Google's repository.

### 6.5 Item 5, in one paragraph for the owner

The check used `#121212` (the preview's dark background) with 4.5:1 on white but only 3:1 on dark, so `#666666`
(3.26:1) and `#767676` (4.12:1) passed on dark. It now asks for 4.5:1 on both. No text colour can pass both (white
needs luminance at most 0.183, `#121212` at least 0.202), so the defaults stay readable on white and the page warns on
dark, adding that a mail app's dark mode may change the colours anyway. A lighter grey such as `#7d7d7d` passes on
dark (4.55) but fails on white (4.12).
