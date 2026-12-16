# Email signature tool: build spec (version 1, final)

Written 2026-12-16 for the builders of Link To Card (`/home/user/My-Coding-Projects/linktocard`, HEAD `3d04b4c`).
Nothing in the repository was changed to write this. This is the draft spec after two critiques; what changed and
why is in `SIG/spec-changes.md`. All user-visible sentences are in `SIG/wording.md` (numbered drafts; none is
approved); the thirty the owner should read first are in `SIG/wording-key.md`.

Evidence labels: **measured** (run for this spec or in the research notes, file named), **read-in-code**,
**opened** (a primary page was read), **search-summary** (not established; anything that depends on it is marked
VERIFY AT SOURCE), **inferred**.

Folders: `SIG` = `/tmp/claude-0/-home-user-My-Coding-Projects/70f133a4-117f-556d-9972-d1c5365e2e92/scratchpad/sig`.
Research notes: `SIG/research/`. Prototypes and results of the draft's experiments: `SIG/scripts/spec/` (results
`SIG/scripts/spec/out/results.json`). Prototypes and results of the final round: `SIG/scripts/final/`
(`proto-core2.mjs` the builder, `look2.mjs` the look check, `node-exp.mjs`, `browser-exp.mjs`; results
`out/node-results.json`, `out/browser-results.json`, screenshot `out/social-styles.png`). Critics' material:
`SIG/critique-codebase-and-security/`, `SIG/critique-product-and-claims/`.

How to use this document: a builder gets one work order of section 14 plus this spec. Sections 3 to 6 say what the
tool does; section 7 says who writes which file and the exact interfaces; section 8 the tests.

---

## 1. Decision summary

| # | Decision | Where it comes from |
|---|---|---|
| 1 | One page, `/tools/email-signature-generator`, behind a new site feature `signature`, on staging only until the owner approves production. | D1 |
| 2 | Three parts on the page: BUILD (make a signature), SIZE (a meter that is always on screen), SHRINK (paste or open an existing signature, see what is heavy, get a lighter one). | D2 |
| 3 | Version 1 runs in the browser only: no account, no upload, no new server route, no Content-Security-Policy change, no migration, no `localStorage`. | D3 |
| 4 | One picture slot. The page resizes and re-encodes the file the visitor picks and shows the bytes before and after. Three ways to deliver it: (a) it is on a website and the visitor gives its https address; (b) the visitor adds the downloaded file in the mail app at a marked place (the default, with a numbered three-step box next to the copy buttons); (c) inside the code as a `data:` URI, offered **only for Thunderbird**, where it replaces (b). | D5; 3.7 |
| 5 | Social links use no image files: words by default, or "names in boxes" (one bordered table cell per link holding the network's full name). The two-letter coloured squares of the draft are **not built**: a white "in" on a blue square imitates another company's mark. | D6, ruling R2; 3.5 |
| 6 | Copy writes our own exact string with a `copy` event handler; `ClipboardItem` is the fallback. The meter measures that same string. | D7; measured |
| 7 | All limits, thresholds and the per-mail-app switches are in `src/config.ts` (`SIGNATURE`), handed to the page through tokens. | D8; 7.4 |
| 8 | Existing-signature HTML is never put into a live DOM. It is parsed with `htmlparser2` (already a dependency) inside a browser bundle, filtered by an allow-list, and written back by our own serialiser. The same bundle runs in the Node suite. The bundle starts with a guard that supplies `Object.hasOwn` on Safari 15.0 to 15.3. | 5.2; critique blocker 1 |
| 9 | PNG colour reduction uses `@pdf-lib/upng` 1.0.1 (MIT, already installed through `pdf-lib`) in a second browser bundle. | D10; measured |
| 10 | SHRINK has one clean-up that always runs and **lists what it removed, including any words, links or pictures that were lost**, and seven optional steps (`editor-css` off by default; `copy-residue`, `colours`, `whitespace`, `spans`, `classes`, `images` on). Each optional step is followed by an automatic look check and is not applied if it fails. Five further steps of the draft are moved to "later" (section 10). | ruling R2; 5.2, 5.5 |
| 11 | The storage statement is arithmetic on the visitor's own numbers. A picture the mail app may either link or copy into each email is always shown with **both** figures; only Thunderbird is confirmed to keep links. SHRINK gives **no per-email "before" figure** for a signature that holds hidden Word or Outlook data, and never multiplies such data into a yearly figure. No CO2, energy, deliverability, "only", "first" or "best" claim. | owner's rules; ruling R1; 4.1, 5.6 |
| 12 | Tile: "Email signature maker", phone name "Email signature", description "Build, measure and shrink", column "PDF & documents" (last), pictogram `envelope` shared with "Email images" by a named exception. | D9; 7.4 |
| 13 | Build order: step 0 "scaffold" alone, then lanes 1 and 2a in parallel, then lanes 2b and 3 in parallel, then a finishing step. No file is written by two lanes. | ruling R3; section 7, section 14 |
| 14 | Version 2 (hosted pictures, a server route that measures remote pictures, team signatures from a CSV, a banner slot) is designed in section 10 and not built. | D4 |

What version 1 deliberately leaves out: a second picture, real social icons, coloured squares, a template gallery,
saved signatures, `.eml` input, measuring remote pictures, moving style rules onto elements, writing picture
attributes, removing Outlook-only settings, removing tracking pictures, freezing animations, banners, analytics,
team deployment.

---

## 2. Competitors

### 2.1 Feature matrix (condensed)

Key: Y yes, N no, ? not established. Evidence: **m** measured hands-on, **c** read in code, **s** search summary only.
Sources: `SIG/research/free-generators.md` sections 1, 2, 4, 6 and `SIG/research/paid-tools.md` section 5.

| Feature | clarkemedia (m) | MailSig (m) | MailCraft Studio (m) | EmailForge (m) | MySigMail OSS (c) | HubSpot (s, outputs m) | CodeTwo free (s, outputs m) | WiseStamp, MySignature (s) | Free size checkers (s) | **Link To Card v1** |
|---|---|---|---|---|---|---|---|---|---|---|
| No account, nothing uploaded | Y | Y | Y | Y | Y (uploads go to S3) | conflicting | Y | N | Y | **Y** |
| Layouts | 1 | 3 | 13 | 6 | 9 | 12 or 6 | many | 2 free | n/a | **5** |
| Picture: resize and recompress on the page | N (embeds the raw file) | N (URL only) | Y (still embeds) | N (embeds the raw file) | crop, uploads to S3 | ? | ? | ? | N | **Y, with bytes before and after** |
| Picture hosting by the tool | N | N | N | N | Y (S3 or paid CDN) | Y (seen in one output) | hotlinks | Y | N | **N (version 2)** |
| The pasted signature already contains the picture | Y (embedded raw) | Y (URL) | Y | Y | Y | Y | Y | Y | n/a | **N, except Thunderbird: the visitor adds it in the mail app or gives an address** |
| Social links | 9 + 2, hotlinked icons | 4, text | 21, own CDN icons | 8, SVG data URIs | 44, own PNGs | up to 4, CDN icons | Y | Y | n/a | **8 + 1 other, as words or as names in boxes, no image files** |
| Accent colour, web-safe fonts | Y, 13 fonts | colour | 9 colours, fonts | presets, 6 fonts | fonts | Y | Y | Y | n/a | **Y, 6 font stacks, colours checked on light and dark** |
| Call to action, disclaimer | Y, Y | N, N | Y, Y | link, N | Y, Y | Y, ? | banner, ? | Y, Y | n/a | **Y (link or button cell), Y** |
| Copy rendered with the tool's own string | Y | N (selection copy, 2.15x) | Y | Y | Y | ? | ? | N | n/a | **Y (exact string, measured in Chromium)** |
| Copy HTML, plain text, file download | Y, clipboard only, N | Y, N, N | Y, N, Y | Y, Y, N | Y, clipboard only, JSON | Y, ?, ? | Y, ?, ? | ? | n/a | **Y, Y, Y (.htm)** |
| Install guides | 5 clients, named steps | 4, named steps | 4 + admin scripts | previews only | ? | 5, named steps | per platform | ? | N | **general steps for all 8 choices; Thunderbird's named steps verified in its code; 6 named guides drafted and unverified; picture steps drafted for 3** |
| Branding line or tracking in the output | N | N | N | N | component exists | link seen in 1 of 4 outputs | N | Y on free (pixel measured) | n/a | **N** |
| Size shown | N | N | Y, HTML bytes against 102 KB only | N | warning above 10,000 characters | N | N | "too long" error | HTML size; one adds image file size | **characters, HTML bytes, each picture whose file the visitor provides, per email (both cases where the mail app decides), per year from the visitor's numbers** |
| Accepts a pasted signature | N | N | N | N | N | N | N | N | Y (they report on it) | **Y** |
| Returns a smaller signature | N | N | N | N | N | N | N | N | none found (HtmlDrag edits one) | **Y** |
| Dark-background preview | page toggle only | N | Y | N | ? | ? | ? | ? | some score "dark mode" | **Y (approximate), plus contrast check** |
| Works at phone width | Y | Y | Y | Y (4 px over, unstyled run) | ? | N per its own FAQ (s) | ? | ? | ? | **Y (target; lane 3 checks 375 px)** |

Not in a column: **Letsignit** (paid team product, search summary, not driven) has a weight gauge in its editor
that is reported to show the total weight while editing and to react to how pictures are inserted. It is the
closest thing found to our meter. Never write that ours is the only or the first.

### 2.2 Where version 1 is better (each with its evidence)

1. **A fuller size read-out than any tool driven hands-on.** None of the 8 generators driven shows characters, HTML
   bytes, each picture's bytes and the amount added to each email. The one meter found among them compares HTML
   bytes with a 102 KB whole-message figure and passes a 27,052-character signature. Evidence:
   `free-generators.md` 1.1 finding 2, screenshot `SIG/competitor-shots/mailcraft-linter.png`. Free checkers and
   Letsignit's gauge: `paid-tools.md` section 5 (search summaries; not compared hands-on).
2. **Shrinking an existing signature.** None of the 8 tools driven accepts pasted HTML or an `.htm` file
   (`free-generators.md` 1.1 finding 3, measured). Search found checkers that report size but none that returns a
   smaller signature (`paid-tools.md` section 5, search summary).
3. **Pictures are resized before they are used.** 3 of the 4 upload-capable tools embed the raw file: a 313,212-byte
   PNG became a 420,072-byte signature (`free-generators.md` section 1; files
   `SIG/competitor-outputs/tawanda.classic.uploaded-photo.source.html`,
   `emailforge.minimal.uploaded-photo.source.html`, `clarkemedia.source-uploaded-logo.html`).
4. **No remote requests are built into the signature.** Free tools hotlink icons from hosts they do not control
   (icons8, Wikimedia, freepnglogos.com) and commercial outputs call the vendor's CDN, one with a tracking pixel
   (`free-generators.md` sections 2 and 3, measured on outputs). Our social links have no image files.
   **Round 2 note (2026-12-16):** reversed for signatures that show icons, logos or flags: they point at picture files
   on our own domain (`/i/s1/...` from the icon route, `/assets/signature-flags/v1/...`), never at another host. See
   `spec-round2.md` 1.1; signatures without them are unchanged.
5. **Picture attributes are right by construction, for a picture on a website and for a picture inside the code.**
   Height attributes were missing in HubSpot (0 of 4, 1 of 8), CodeTwo (0 of 7) and others (`free-generators.md`
   section 3). Our builder writes integer `width` and `height`, the same sizes in CSS, and `alt`. This does **not**
   hold on the default path: a picture added in the mail app gets its tag from the mail app.
6. **Storage arithmetic that separates pictures inside the email from linked pictures**, and shows both cases where
   the mail app decides. Not found in any tool (`paid-tools.md` section 5, "What I did not find", search summary).
7. **Pasted HTML is sanitised and tested.** None of the 8 generators driven accepts pasted HTML; the free checkers
   do (search summary), and how they treat hostile HTML is not known. Ours: section 5.2, experiment 3.
8. **Empty, neutral start.** clarkemedia, tawanda and MailCraft open pre-filled with their author's personal details
   (`free-generators.md` 2.1, 2.4, 2.7, measured). Ours starts empty with a "Fill in an example" button.

**Where version 1 matches the best, no more:** the copied signature is the measured string. clarkemedia, MailCraft,
EmailForge and MySigMail also write their own string (clarkemedia 5,898 against 5,897 bytes); only MailSig's rich
copy inflates (3,070 bytes for a 1,429-byte signature, `SIG/competitor-outputs/mailsig.classic.rich-clipboard.html`).
Ours delivered 2,287 of 2,287 characters (section 12, experiment 2).

### 2.3 Where competitors remain ahead (say so in the proposal to the owner)

1. **Hosted pictures without the visitor needing a web host**: HubSpot (seen in one output), MySigMail's hosted
   version, WiseStamp, MySignature, CodeTwo's hotlinked template images.
2. **The pasted signature contains the picture.** Every upload-capable competitor delivers the picture inside the
   paste. *In version 1 the pasted signature never contains the picture, except in Thunderbird.* The visitor adds
   it in the mail app (three steps) or gives its address.
3. **Real social icons**, in up to 44 networks and several styles (MySigMail, MailCraft, commercial tools). Ours are
   words, or words in boxes; they look plain next to icons.
4. **Template galleries**: 9 to 16 layouts are normal; "100+ presets" is claimed by MySigMail's hosted version. We have 5.
5. **Two pictures at once** (photo and company logo), banners, app-store badges, booking links, QR and vCard
   (MailCraft, MySigMail).
6. **Picture editing**: crop, zoom, round shape, brightness (MailCraft).
7. **Team deployment** to Google Workspace and Microsoft 365, central management, analytics (Exclaimer, CodeTwo,
   WiseStamp and others). MailCraft even generates admin scripts and a CSV-to-ZIP export in the browser.
8. **Coming back to your data**: saved signatures and profiles (EmailForge, MySigMail, clarkemedia's "save in this
   browser"), export and import of the form as a file (clarkemedia). Ours forgets everything when the tab closes.
9. **Named install steps at launch** (clarkemedia, MailSig, HubSpot publish them today). Ours shows general steps
   until each mail app has been checked by hand; only Thunderbird's are verified.
10. **More fields and free ordering**: custom extra fields and re-ordering (MySigMail, MailCraft, HubSpot's custom
    field); department, tagline and credentials fields (MailCraft, EmailForge). Ours has one "Extra line".
11. **Per-client exports** such as Apple Mail `.mailsignature` files (MailCraft).
12. **Measuring linked pictures.** One free checker is reported to add image file sizes (search summary). Ours
    measures only pictures whose file the visitor provides.
13. **Editing an existing signature visually** (HtmlDrag, search summary). Ours cleans and shrinks; it does not edit.
14. **Proven rendering in real mail apps.** Our output has been rendered in Chromium only (section 9 lists the
    manual checks). Commercial vendors test in real clients.

---

## 3. BUILD

All of BUILD's logic is `site/public/assets/js/signature-core.js` (lane 1): pure functions, no DOM, no `navigator`,
no storage. The reference prototype is `SIG/scripts/final/proto-core2.mjs` (measured outputs in
`SIG/scripts/final/out/templates/`). The prototype still contains a `badge` style; the production module does not
(decision 5). Style attributes have no final semicolon.

### 3.1 Fields, limits, validation

Limits are `SIGNATURE.*` in `src/config.ts` (7.4). "Cleaned" means `cleanText` (3.9). A field that fails validation
is left out of the signature and gets an error next to it; the signature is still built from the rest. Only `name`
is required: without it nothing is built and the preview shows the empty state. Every text input carries a
`maxlength` from its `signature.raw.*` token.

The form's first group is the mail app, because it decides which picture choices and steps are shown.

| Field (`name` attribute) | Limit | Validation | In the signature |
|---|---|---|---|
| `mail_app` | `any` (default), `gmail`, `outlook-classic`, `outlook-new`, `outlook-mac`, `apple-mail`, `iphone`, `thunderbird` | | not in the signature; picks the guide, the picture choices (3.7), the meter's mode and its Gmail line |
| `name` * | `maxNameChars` 80 | cleaned, not empty | bold, accent colour, `font-size` + 2 px |
| `title` | `maxLineChars` 120 | cleaned | muted line, joined with the company by ", " |
| `company` | 120 | cleaned | as above |
| `extra` ("Extra line") | 120 | cleaned | its own muted line under title and company; not in `compact` |
| `phone_label`, `mobile_label` | `maxLabelChars` 12 | cleaned; used only when its number is filled | muted, before the number, followed by a non-breaking space |
| `phone`, `mobile` | `maxPhoneChars` 40 | cleaned; shown as typed; `telHref` (3.9) gives the link or none | link `tel:`; without a usable number, plain text and note W-B16 |
| `email` | `maxEmailChars` 254 | `emailAddress` (3.9) | link `mailto:` |
| `website` | `maxUrlChars` 2,000 | `withScheme` then `safeUrl` (3.9) | link, label = host and path without the scheme and without a final `/` |
| `address` | `maxAddressChars` 200 | cleaned, line breaks kept (at most `maxAddressLines` 3) | text; a link when `map_url` is valid |
| `map_url` | 2,000 | `withScheme`, `safeUrl` (http or https) | wraps the address |
| `social_<id>` for `linkedin`, `x`, `facebook`, `instagram`, `youtube`, `github`, `tiktok`, `whatsapp` | 2,000 each | `withScheme`, `safeUrl` (http or https), then `socialHostOk(id, href)`; a wrong host gives error `wrong-network` (W-B29) and the link is left out | a link whose text is the network's name |
| `social_custom_label`, `social_custom_url` | `maxCustomLabelChars` 20; 2,000 | cleaned; `withScheme`, `safeUrl`; both needed | a link whose text is the label |
| `social_style` | `text` (default) or `boxes` | | 3.5 |
| `cta_text`, `cta_url`, `cta_style` | `maxCtaChars` 60; 2,000; `link` (default) or `button` | both needed; `withScheme`, `safeUrl` | 3.6 |
| `disclaimer` | `maxDisclaimerChars` 2,000 | cleaned, line breaks kept | its own row, 11 px |
| picture: file, `image_width`, `image_alt`, `image_delivery`, `image_url`, `image_scale2`, `image_flatten` | file up to `maxImageFileBytes` 15 MB and `maxImagePixels` 30,000,000; width `imageMinWidthPx` 24 to `imageMaxWidthPx` 240 (default `imageDefaultWidthPx` 80); alt up to `maxAltChars` 120 | 3.7 | 3.7 |
| `template` | one of `side`, `stacked`, `divider`, `bar`, `compact` | | 3.3 |
| `font` | one of the 6 stacks in 3.4 | | |
| `size` | `small`, `medium` (default), `large` | | |
| `accent`, `text_colour`, `muted_colour` | `#rrggbb` | `/^#[0-9a-f]{6}$/i`, written in lower case | 3.4 |

`maxSocialLinks` is 9: the eight networks and the one "other" link, so no filled box is ever dropped silently.
Links are written in the order of the table (the "other" link last).

`socialHostOk(id, href)`: the host of the address (lower case, from `new URL`) must equal one of the network's
hosts or end with a dot followed by one of them. Hosts: `linkedin` linkedin.com; `x` x.com, twitter.com;
`facebook` facebook.com, fb.com; `instagram` instagram.com; `youtube` youtube.com, youtu.be; `github` github.com;
`tiktok` tiktok.com; `whatsapp` wa.me, whatsapp.com. So a link labelled "LinkedIn" cannot point anywhere else
(the classic phishing shape, and the commonest honest mistake); other addresses go in the "other" box, whose label
the visitor writes.

### 3.2 The fragments every layout is made of

`{stack}` is the font stack, `{fs}`/`{lh}` the size pair, `{accent}`, `{text}`, `{muted}` the colours. Every value
inserted into text goes through `escapeText`, into an attribute through `escapeAttr`. No fragment is written when
its field is empty.

```
TABLE   = <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt">
FS      = font-family:{stack};font-size:{fs}px;line-height:{lh}px;mso-line-height-rule:exactly;color:{text}
SEP     = <span style="color:{muted}">&nbsp;|&nbsp;</span>
LINK(href, label, colour, underline, blank)
        = <a href="{href}"[ target="_blank"] style="color:{colour};text-decoration:{underline|none}"><span style="color:{colour};text-decoration:{underline|none}">{label}</span></a>
          target="_blank" only for http and https links
NAME    = <span style="font-size:{fs+2}px;font-weight:bold;color:{accent}">{name}</span>
ROLE    = <span style="color:{muted}">{title}, {company}</span>            (whichever of the two exist, joined by ", ")
EXTRA   = <span style="color:{muted}">{extra}</span>
PLABEL(l) = <span style="color:{muted}">{l}&nbsp;</span>                    (only when a label is typed)
PHONE   = [PLABEL(phone_label)] LINK(tel, phone text, {text}, none, no)     or the escaped text when there is no usable number
MOBILE  = the same for the mobile number and its label
EMAIL   = LINK(mailto href, {email}, {text}, none, no)
CONTACT = PHONE SEP MOBILE SEP EMAIL                   (those that exist)
WEB     = LINK({website}, {label}, {accent}, underline, yes)
ADDR    = address text with <br> for line breaks, or LINK({map_url}, address on one line joined by ", ", {text}, none, yes)
SOCIALT = LINK(url, network name, {accent}, none, yes) joined by SEP         (social_style text)
CTAL    = <span style="font-weight:bold">LINK({cta_url}, {cta_text}, {accent}, underline, yes)</span>   (cta_style link)
SPACER(n,h) = <tr><td[ colspan="{n}"] height="{h}" style="height:{h}px;font-size:1px;line-height:1px">&nbsp;</td></tr>   (colspan only when n > 1)
GAP     = <td width="6" style="width:6px;font-size:1px;line-height:1px">&nbsp;</td>
BUTTON  = TABLE SPACER(1,8) <tr><td bgcolor="{accent}" style="background-color:{accent};padding:6px 12px;font-family:{stack};font-size:{fs}px;line-height:{lh}px;mso-line-height-rule:exactly;font-weight:bold">LINK({cta_url}, {cta_text}, #ffffff, none, yes)</td></tr></table>     (cta_style button)
BOX     = <td style="border:1px solid {accent};padding:2px 8px;font-family:{stack};font-size:{fs-1}px;line-height:{lh}px;mso-line-height-rule:exactly">LINK(url, network name, {accent}, none, yes)</td>
BOXES   = for each row of up to BOXES_PER_ROW (3) links, k links in the row:
          TABLE SPACER(2k-1, 8 for the first row, 6 for the later rows) <tr> BOX GAP BOX ... </tr></table>          (social_style boxes)
IMG     = <a href="{image link}" target="_blank" style="text-decoration:none"><img src="{src}" width="{w}" height="{h}" alt="{alt}" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:{w}px;height:{h}px;font-family:{stack};font-size:12px;line-height:14px;color:{muted}"></a>
          image link = the website, else the mailto href, else the <img> is written without the <a>
MARKER  = <span style="font-family:{stack};font-size:11px;color:{muted}">[Put your picture here]</span>     (delivery "mailapp"; wording W-B41)
          No line-height on the span or on its cell, and never mso-line-height-rule there: with exact line spacing
          Word's engine can clip a picture put on that line to the line height (inferred; manual check 6).
DISCLAIMER(cols) = <tr><td[ colspan="{cols}"] style="padding:10px 0 0 0;font-family:{stack};font-size:11px;line-height:15px;mso-line-height-rule:exactly;color:{muted}">{disclaimer with <br>}</td></tr>
LINES(a, b, ...) = the fragments that exist, joined by <br>
AFTER   = BUTTON (when cta_style is button) followed by BOXES (when social_style is boxes); both are block tables, so no <br> before them
```

### 3.3 The five layouts (exact output)

Output is one line, no whitespace between tags, no comments.

```
side      TABLE <tr>
            [<td valign="top" style="padding:0 12px 0 0;vertical-align:top">IMG|MARKER</td>]
            <td valign="top" style="padding:0;vertical-align:top;FS">LINES(NAME, ROLE, EXTRA, CONTACT, WEB, ADDR, SOCIALT, CTAL) AFTER</td>
          </tr> [DISCLAIMER(2 with a picture, else 1)] </table>

stacked   TABLE [<tr><td style="padding:0 0 8px 0">IMG|MARKER</td></tr>]
            <tr><td style="padding:0;FS">LINES(NAME, ROLE, EXTRA, CONTACT, WEB, ADDR, SOCIALT, CTAL) AFTER</td></tr>
          [DISCLAIMER(1)] </table>

divider   TABLE <tr>
            [<td valign="top" style="padding:0 12px 0 0;vertical-align:top">IMG|MARKER</td>]
            <td valign="top" style="padding:0 12px 0 0;vertical-align:top;FS">LINES(NAME, title in a muted span, company in a muted span, EXTRA)</td>
            <td valign="top" style="padding:0 0 0 12px;vertical-align:top;border-left:2px solid {accent};FS">LINES(PHONE, MOBILE, EMAIL, WEB, ADDR, SOCIALT, CTAL) AFTER</td>
          </tr> [DISCLAIMER(3 with a picture, else 2)] </table>

bar       TABLE <tr>
            <td width="4" bgcolor="{accent}" style="width:4px;background-color:{accent};font-size:1px;line-height:1px">&nbsp;</td>
            <td valign="top" style="padding:0 0 0 12px;vertical-align:top;FS">LINES(NAME, ROLE, EXTRA, CONTACT, WEB, ADDR, SOCIALT, CTAL) AFTER</td>
            [<td valign="top" style="padding:0 0 0 16px;vertical-align:top">IMG|MARKER</td>]
          </tr> [DISCLAIMER(3 with a picture, else 2)] </table>

compact   TABLE <tr><td style="padding:0;FS">LINES(NAME SEP ROLE, PHONE SEP MOBILE SEP EMAIL SEP WEB, SOCIALT)</td></tr> [DISCLAIMER(1)] </table>
          no picture, no extra line, no address, no call to action, social links always as words; meant for replies
```

How they differ structurally: `side` picture cell then text cell; `stacked` one column, picture row above the text;
`divider` two text cells split by a 2 px `border-left`; `bar` a 4 px `bgcolor` cell, text, picture on the right;
`compact` two or three lines of text.

The full `side` output for the example data (name, title, company, phone, email, website, a 64 px picture, two
links as words) is 1,798 characters (measured, `SIG/scripts/final/out/templates/side.small.html`, byte-identical
to the draft's `SIG/scripts/spec/out/templates/side.small.html`):

```html
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td valign="top" style="padding:0 12px 0 0;vertical-align:top"><a href="https://example.com/" target="_blank" style="text-decoration:none"><img src="https://example.com/logo-128.png" width="64" height="64" alt="Example Co" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:64px;height:64px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td valign="top" style="padding:0;vertical-align:top;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><span style="font-size:15px;font-weight:bold;color:#2563eb">Alex Example</span><br><span style="color:#767676">Sales Manager, Example Co</span><br><a href="tel:+15550100" style="color:#666666;text-decoration:none"><span style="color:#666666;text-decoration:none">+1 555 0100</span></a><span style="color:#767676">&nbsp;|&nbsp;</span><a href="mailto:alex@example.com" style="color:#666666;text-decoration:none"><span style="color:#666666;text-decoration:none">alex@example.com</span></a><br><a href="https://example.com/" target="_blank" style="color:#2563eb;text-decoration:underline"><span style="color:#2563eb;text-decoration:underline">example.com</span></a><br><a href="https://www.linkedin.com/in/alex-example" target="_blank" style="color:#2563eb;text-decoration:none"><span style="color:#2563eb;text-decoration:none">LinkedIn</span></a><span style="color:#767676">&nbsp;|&nbsp;</span><a href="https://x.com/alexexample" target="_blank" style="color:#2563eb;text-decoration:none"><span style="color:#2563eb;text-decoration:none">X</span></a></td></tr></table>
```

Measured sizes of the prototype output, characters (all ASCII, so bytes are the same;
`SIG/scripts/final/out/node-results.json`, key `builder`):

| Layout | Example with 2 links as words, no address | Everything on: address, button, 3 names in boxes, one-line disclaimer |
|---|---|---|
| side | 1,798 | 3,647 |
| stacked | 1,742 | 3,579 |
| divider | 2,008 | 3,857 |
| bar | 1,923 | 3,772 |
| compact | 1,438 | 1,859 |

`side` with only the fields of the research skeleton is 1,412 characters (the skeleton: 1,424). The example with
both phone labels, a mobile number and an extra line: 2,125. The example with the marker in place of the picture:
1,562. A link as a word costs 182 characters for the first and 204 for each further one with these addresses (nine:
1,888). A name in a box costs 582 for the first of a row of three and 399 for each further one (nine: 4,134). The
page shows the running total next to the option (W-B33b). Rendered in Chromium 157 under the site's policy: widths
274 (side), 198 (stacked), 368 (divider), 294 (bar), 286 (compact) px for the word variants (experiment 1); with
names in boxes `side` is 274 px with three and 280 px with nine, and nothing overflowed a 375 px frame
(experiment 7).

Rules from `SIG/research/client-rules.md` section 9 that the output obeys, and how: A1 tables only; A2 the four table
attributes and `border-collapse`; A3 inline styles only, no class or id; A4 and A5 spacing by `padding` on `<td>`,
and every cell of the main row has vertical padding 0; A6 font, size, line height and colour on every text cell;
A7 pixels only; A8 **every `<td>` whose style has a `line-height` above 1px also has
`mso-line-height-rule:exactly`** (the `<img>`'s alt-text style, the 1 px spacer cells and the marker are not text
cells and carry none); A9 `#rrggbb` only; A10 no `!important`; A11 to A14 the `IMG` fragment (https `src`, integer
`width` and `height`, the same in CSS, `border="0"`, `display:block`, `alt`, styled alt text, wrapped in a link);
A15 colour and decoration on each `<a>` that holds text and on its inner `<span>`; an `<a>` whose only child is the
`<img>` has `text-decoration:none`; A16 phone and email are explicit links, the address when a map link is given;
A17 no background image, gradient, shadow, opacity or radius; A18 no background colour on the outer table;
A19 only `table tr td a img span br`; A20 nothing depends on comments or `<head>`; A21 borders only on `<td>`
(2 px in `divider`, 1 px on a box); A22 no fixed total width, and the page warns above `maxWidthPx` 600;
A23 minified; A24 is the `.htm` wrapper in 3.10.

### 3.4 Colours and fonts

Font stacks (web-safe only; ids are the `font` values):

| id | stack |
|---|---|
| `arial` (default) | `Arial,Helvetica,sans-serif` |
| `verdana` | `Verdana,Geneva,sans-serif` |
| `tahoma` | `Tahoma,Geneva,sans-serif` |
| `trebuchet` | `'Trebuchet MS',Arial,sans-serif` |
| `georgia` | `Georgia,'Times New Roman',serif` |
| `courier` | `'Courier New',Courier,monospace` |

Sizes (`font-size`/`line-height` in px): small 12/16, medium 13/18, large 14/20. Web fonts are not offered: the
caniemail data lists `@font-face` as not supported in Gmail and Outlook.com and partial in Outlook classic
(read-in-code); it is supported in Apple Mail, Thunderbird and Samsung Email, so the page must not say that no
mail app loads them (W-B55).

Colours. The defaults read on white and on a near-black background without any CSS that a mail app could drop
(contrast ratios computed with the WCAG formula, measured in `SIG/scripts/spec`):

| Role | Default | On `#ffffff` | On `#121212` |
|---|---|---|---|
| text | `#666666` | 5.74 | 3.26 |
| muted | `#767676` | 4.54 | 4.12 |
| accent presets: blue `#2563eb`, teal `#0f766e`, green `#15803d`, amber `#b45309`, orange `#c2410c`, violet `#7c3aed` | blue | 5.17, 5.47, 5.02, 5.02, 5.18, 5.70 | 3.62, 3.42, 3.74, 3.73, 3.62, 3.29 |

The visitor may type any `#rrggbb` (an `<input type="color">` plus a text box). `colourChecks(options, limits)`
returns, for text, muted and accent, the two ratios and `ok` = at least `contrastLightMin` 4.5 on `#ffffff` and at
least `contrastDarkMin` 3 on `#121212`. A colour that fails gets a warning line under the field (W-B26, W-B27); it
is still used. The two thresholds are our own choice: say "our check", not "the standard".

The default text colour `#666666` is paler on white than the competitors measured (`#222222`, `#333333`). It was
chosen so that the text reads on a dark background without relying on what a mail app's dark mode does, which the
notes hold only as a search summary. This is owner decision 16 (11.2); manual check 14 records whether `#333333`
would stay readable.

### 3.5 Social links

Two styles, no image files in either.

- `text` (default): `SOCIALT`, the networks' names as links, separated by `SEP`.
- `boxes`: `BOXES`, one bordered cell per link holding the network's full name in the accent colour, three to a row.

Why names in boxes and not the draft's two-letter squares: a white bold "in" on a blue square is LinkedIn's mark in
all but name (the draft's own screenshot `SIG/scripts/spec/out/t-light.png` shows it), and the site's rule is that
nothing here is or imitates another company's mark (`site/tool-icons.ts:11-12`, `site.css:1374-1379`, Terms
section 4). Two letters also read badly aloud ("link, t t") and make the reader guess. A box with the full name
explains itself, is a larger target than a 22 px square (62 x 23 px for "LinkedIn" at the medium size, measured),
has no fill for a dark mode to invert, and still costs no picture bytes.

Why a box survives Outlook classic (Word's rendering engine), from `client-rules.md` 3.3 and 4:
- padding and width exist only on table elements in Word's engine (opened: Microsoft's Word 2007 rendering
  reference), so each box is a `<td>` with `padding`, never a styled `<span>` or an `inline-block` link (the form
  tawanda uses, which that engine does not support);
- a `border` on a `<td>` is in the supported set; `border-radius` is not, so the box is designed square and looks
  the same there;
- the label is text, so there is nothing for a mail app to block, embed or re-compress;
- link colour and decoration are inline on the `<a>` and on an inner `<span>` (rule A15);
- three boxes to a row keep nine boxes inside a phone's width without relying on wrapping, which tables do not do.

Measured in Chromium 157 under the site's policy (experiment 7, `SIG/scripts/final/out/browser-results.json`, key
`render`; screenshot `out/social-styles.png`): each box 62 x 23 px for "LinkedIn", border `rgb(37, 99, 235)` 1 px,
no background; three boxes on one row, nine on three rows; no overflow at 600 or 375 px in `side` and `divider`.
**Not tested in any real mail app** (section 9, checks 3, 5, 9, 10).

**Round 2 note (2026-12-16):** a third style, logo icons, is added (`spec-round2.md` 1.3 to 1.6 and 2.2). The rule
above still holds for the site's own icons (`site/tool-icons.ts`); the logos of that style are the networks' own marks
from Simple Icons, unmodified and in the colours their brand rules allow, used only to link to the visitor's own
profiles. LinkedIn, YouTube, Snapchat and Discord stay words there. The two styles of this section are unchanged.

### 3.6 Call to action and disclaimer

Call to action: `link` writes `CTAL` as the last text line; `button` writes `BUTTON` after the lines (a padded
`bgcolor` cell with white bold text; the white-on-accent contrast equals the accent's ratio on white, so the 4.5
check covers it). Disclaimer: `DISCLAIMER`, always the last row, spanning all columns; its hint says it is also the
place for a company's legal details (W-B25). The meter counts both like any other text.

### 3.7 The picture

Flow (lanes 2b and 3; the builder only receives the result):

1. The visitor picks a PNG, JPEG, GIF, WebP or BMP file (`accept="image/png,image/jpeg,image/gif,image/webp,image/bmp"`).
   SVG is refused (Microsoft: "SVG files aren't supported in mail signatures", opened). The file is read with
   `File.arrayBuffer()` and decoded through an `<img>` element on a `blob:` URL (allowed by the policy; `fetch` of a
   `blob:` URL is not, measured in `SIG/research/csp-chromium.json`).
2. The visitor sets the displayed width `w` (24 to 240 px, default 80). The height comes from the **decoded**
   picture: `h = max(1, round(w * naturalHeight / naturalWidth))` with `naturalWidth` and `naturalHeight` of the
   `<img>` (which has applied the file's EXIF orientation). The size in the file header is used only for the
   `maxImagePixels` refusal: for a phone photo with orientation 5 to 8 it is the unrotated size.
3. `optimiseImage` (5.4) draws it at `scale` times `w x h` and encodes it. `scale` is 2 for delivery `hosted`, and
   1 for `mailapp` and `inline` unless the visitor ticks "twice the pixels" (`image_scale2`; the tick box is not
   offered when `mail_app` is `outlook-classic`). Reason: for a picture on a website the `width`/`height`
   attributes set the displayed size, and there is no `srcset` in Gmail, Outlook or Yahoo (caniemail,
   read-in-code), so one 2x file is the way to stay sharp. A picture that travels inside the email is shown by
   Apple Mail at its pixel size (the `width` attribute is ignored on CID embedded pictures: caniemail `html-width`
   note 3, read-in-code), and Microsoft's own article says Outlook for Windows inserts pictures larger on screens
   scaled to 125% or 150% (opened), so a 2x file can appear twice as large. A picture whose plan exceeds
   `maxOutputPixels` 1,000,000 or `maxOutputSidePx` 4,096 (possible only for an extremely tall picture) is refused
   with W-B80. BUILD always passes `firstFrameOnly: true`; for an animated picture the page shows W-B45.
4. The page shows the original and the new bytes and a download button for the new file. The preview uses the new
   file through a `blob:` URL (the preview frame has `allow-same-origin`, where `blob:` images load: measured).
5. Delivery, the visitor's choice (`image_delivery`). Which choices are offered depends on `mail_app`
   (`deliveryChoices(mailApp, limits)` in 7.2, from the `SIGNATURE` lists `mailAppPictureApps`, `inlinePictureApps`):
   every mail app offers `hosted`; Thunderbird offers `inline` and **not** `mailapp` (its "Signature text" box
   takes HTML source and has no way to insert a picture: read-in-code); every other choice offers `mailapp` and
   not `inline`. The default is `mailapp`, and `inline` for Thunderbird. When the visitor changes the mail app and
   the current delivery is no longer offered, the page switches to that mail app's default and says so (W-B79).

| Value | What the signature contains | What the meter says (4.1) | Evidence |
|---|---|---|---|
| `mailapp` "I add it in my mail app" | `MARKER` where the picture goes. A numbered box next to the copy buttons (W-A13: download the small picture, copy the signature, replace the marked words with the picture) with a second download button; the status after copying says the picture is not in what was copied (W-A11); a caption under the preview says the same (W-P13). | Both cases, because the page cannot know what the mail app does: if the app puts the picture inside each email (W-M13), if the app keeps it on its own server and links to it (W-M14). For `outlook-classic` the first line adds that Outlook may save the picture again when it sends (W-M13b, VERIFY). | That Outlook classic and Apple Mail embed, and that Gmail hosts uploads, are search summaries: VERIFY AT SOURCE before the guides name them (section 9, checks 2, 6, 10). |
| `hosted` "It is on a website: I have its address" | `IMG` with `src` = the visitor's address. `withScheme` is **not** applied; `safeUrl` with **https only**; the copy and download buttons stay disabled until it is valid (W-B70). A hint explains how to copy the address of a logo already on the visitor's own website (W-B62b). When the address's path ends in `.svg`, `.webp` or `.avif` the page warns (W-B76). The visitor still picks the same file above, so the signature gets the right width and height. | **Both cases** (meter mode `either`), unless `mail_app` is in `SIGNATURE.keepsLinkedPictures` (today only `thunderbird`): "if your mail app keeps the picture as a link" and "if your mail app copies it into each email" (W-M12). The page cannot check which file is at the address (W-M7b). | Linked: an 85-byte tag instead of 55,026 bytes for a 40,000-byte image (measured, `size-and-storage.md` 8c). Which apps keep a pasted link: Thunderbird read-in-code (default pref); Gmail search summary; Outlook classic "widely reported" to embed pasted pictures, not confirmed; new Outlook and Outlook on the web "not established", and a Microsoft Q&A answer says signature pictures are treated as inline pictures; Apple Mail reported to embed on paste (`client-rules.md` 3.3, 3.4, 3.6, 3.9, table 11). |
| `inline` "Inside the signature's code (Thunderbird)" | `IMG` with `src` = `data:image/png;base64,...` or `data:image/jpeg;base64,...`. | Inside each email (W-M15): Thunderbird turns it into an attachment in every message; its text also counts in the HTML's characters. | Thunderbird: read-in-code (`MessageSend.sys.mjs`: a `data:` image is always converted to a `cid:` part). Gmail does not show such pictures: caniemail `image-base64` "n" (read-in-code, tested 2020 and 2024). For every other mail app what the signature editor does with a pasted `data:` image is not established, so `inline` is not offered there. |

For `thunderbird`, "Copy the signature" is disabled with the note W-A12 and "Copy the HTML" and the `.htm` download
are the way (its signature box takes HTML source). For `iphone` the page shows W-B75 (set the signature up on a
computer first, with its picture).

A `blob:` URL never reaches any output: `buildSignature` writes the `<img>` only when its `src` is `https:` (hosted)
or `data:image/(png|jpeg);base64,` (inline); otherwise it writes the marker. The preview comes from a separate
function, `buildPreview(data, options, previewSrc)` (7.2): the same fragment with every `href` written as `#`, no
`target`, `tabindex="-1"` on every `<a>`, and the `<img>` `src` set to `previewSrc`, which must match `/^blob:/` or
`/^data:image\/(png|jpeg);base64,/`. Without a usable `previewSrc` the preview shows the marker. So the preview can
neither navigate nor request a remote picture (measured on the prototype: the only `href` is `#`, no `target`,
six of six links carry `tabindex`; `node-results.json` key `builder`).

### 3.8 Dark mode, with inline styles only

A signature controls no `<head>` and no `<style>` (Gmail does not support `<style>` in the body; caniemail,
read-in-code), so the defences are choices, not CSS:
1. No background colour on the outer table or on text cells (rule A18).
2. An explicit colour on every text element and link (rules A6, A15), so a recoloured wrapper does not win.
3. Default colours that pass both contrast checks (3.4), and a warning for colours that do not.
4. The only filled cells (button, bar) carry the accent colour; the button's text is white, which passes the same
   check. Boxes have a border and no fill.
5. The preview has a light and a dark background switch (`#ffffff` / `#121212`). It shows our colours on a dark
   background; it does **not** imitate what each mail app's dark mode does to colours, and the label says so (W-P4).
6. A flat picture with transparency keeps it (PNG); the page notes that a dark logo on a transparent background
   disappears on a dark background and offers "put it on white" (`image_flatten`), which makes a white box in dark
   mode (W-B44). The visitor chooses.

What mail apps do in dark mode is search-summary only (`client-rules.md` section 6): the page makes no statement
about any app's dark mode.

### 3.9 Escaping and validation (exact rules)

```
cleanText(value, max, multiline)
  String(value). A lone surrogate becomes U+FFFD (loop over the code units; toWellFormed and lookbehind are not
  allowed in page scripts). U+2028 and U+2029 become "\n". Remove U+0000-U+0008, U+000B, U+000C, U+000E-U+001F,
  U+007F, U+200B, U+2060, U+FEFF, U+202A-U+202E, U+2066-U+2069. KEEP U+200C-U+200F: Persian, Arabic and Indic
  spelling and many emoji need the joiners, and mixed-direction names need the two marks. "\r\n" and "\r" become
  "\n"; when not multiline every whitespace run becomes one space; when multiline spaces and tabs collapse and at
  most 2 line breaks stay in a row; trim; cut to max characters (code points, never inside a surrogate pair).
escapeText(s)   & -> &amp;   < -> &lt;   > -> &gt;   U+00A0 -> &nbsp;
escapeAttr(s)   escapeText, then " -> &quot;
withScheme(value)   cleaned; '' stays ''; a value that starts with "/" or contains a backslash stays as typed (and
  is then refused); a value matching /^https?:\/\//i stays; a value matching /^[a-z][a-z0-9+.-]*:(?!\d)/i (another
  scheme: mailto:, javascript:, ...) stays as typed (and is then refused); otherwise "https://" is put in front.
  So "example.com", "linkedin.com/in/alex" and "example.com:8080/x" become https addresses.
safeUrl(value, { https }, limits)   remove U+0000-U+001F and U+007F; trim; a backslash -> null; longer than
  maxUrlChars -> null; new URL(value) inside try/catch (URL.canParse is not allowed in page scripts); protocol
  must be "https:" (or also "http:" when https is false); hostname not empty; no username or password;
  return url.href, never the typed string.
  So javascript:, data:, vbscript:, file:, blob: and scheme-relative addresses never pass, and what is written is
  the browser's own normal form (non-ASCII, quotes and angle brackets percent-encoded; the host in ASCII form).
emailAddress(value, limits)   cleaned; at most maxEmailChars; must match
  /^[^\s@<>"(),:;\[\]\\?#&%\/]+@[^\s@<>"(),:;\[\]\\?#&%\/]+\.[^\s@<>"(),:;\[\]\\?#&%\/]+$/ ;
  href = "mailto:" + encodeURIComponent(local) + "@" + encodeURIComponent(domain), inside try/catch.
  Returns { text, href } or null. So "a@b.co?subject=x&body=y" is refused, not turned into a preset message.
telHref(value, limits)   null unless the cleaned value matches /^\+?[\d\s().\/-]+$/ , does not contain "(0)", and
  holds telMinDigits 5 to telMaxDigits 15 digits; then "tel:" + a leading "+" if typed + the digits. So "+1 555 0100 ext 22" and
  "+44 (0)20 7946 0000" are shown as text, not linked to a wrong number. The text shown is the cleaned value.
websiteLabel(href)   the host and path of the href, without the scheme and without a final "/"; nothing else is changed.
```

The builder never writes a visitor-supplied attribute name, tag name or style value. Colours are checked against
`/^#[0-9a-f]{6}$/`, fonts and sizes are chosen by id from fixed tables, and picture sizes are integers clamped to
the limits. The output can contain only these tags: `table tr td a img span br`; only these attributes: `role
cellpadding cellspacing border style valign width height bgcolor colspan href target src alt`; only these link
schemes: `https http mailto tel`; no script, no event handler, no remote CSS. A test asserts all of it on outputs
built from hostile field values (8.2). (`buildPreview` adds `tabindex`; it is never copied or downloaded.)

### 3.10 Plain text, the .htm file

`buildPlainText(data)`: lines joined by `\n`, empty ones left out:

```
{name}
{title}, {company}
{extra}
{phone_label} {phone} | {mobile_label} {mobile} | {email}
{website href}
{address on one line, parts joined by ", "}
{network name}: {url}              one line per social link
{cta_text}: {cta_url}
                                   one empty line, then the disclaimer
{disclaimer}
```

No "-- " line: mail apps add their own separator (Thunderbird: read-in-code). With delivery `mailapp` the plain
text has no picture line.

`htmDocument(fragment)` (rule A24):

```html
<!DOCTYPE html><html><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"><title>Email signature</title></head><body>{fragment}</body></html>
```

Download name `email-signature.htm`, type `text/html;charset=utf-8`, through an `<a download>` on a `blob:` URL
that is revoked afterwards. The meter's numbers are for the fragment; the file line shows the document's bytes.

---

## 4. SIZE (the meter)

Module: `site/public/assets/js/signature-meter.js` (lane 1, pure). The meter is one component used in BUILD for the
signature being built and in SHRINK for the result. It always measures **the exact string the copy buttons
deliver**.

### 4.1 What is measured and what is estimated

| Symbol | Meaning | How | Label on the page |
|---|---|---|---|
| `C` | characters of the HTML | `html.length` | measured |
| `H` | bytes of the HTML | `new TextEncoder().encode(html).length` (UTF-8) | measured |
| `T` | bytes of our plain-text version | the same on `buildPlainText` (BUILD) or `textOf` (SHRINK) | **estimate**: a mail app writes its own text version; ours is a stand-in (W-M6) |
| `n_i` | bytes of picture `i` | the optimised file's `byteLength`; for a `data:` URI `dataUriBytes` (5.2 reading: white space removed, then `floor(L*3/4)` minus the padding) | measured for a file the page holds; for a picture on a website it is the size of the copy this page made, and the page cannot check which file is at the address (W-M7b) |
| `b64wire(n)` | bytes of `n` file bytes as MIME carries them | `4*ceil(n/3) + 2*ceil(4*ceil(n/3)/76)` | exact arithmetic; matched 67 real inline images (measured, `size-and-storage.md` section 7) |
| `P` | MIME header lines per picture inside an email | `SIGNATURE.mimeHeaderBytes` = 330 (median of 67 real Outlook inline images, range 129 to 963) | **estimate** |
| `qp(s)` | bytes of HTML or text in quoted-printable, the usual coding for these parts | `qpBytes(s)`, an exact pure function (below) | **estimate**, because the mail app chooses the coding |

`qpBytes` replaces the draft's constant 1.075 (the median of 33 Outlook emails), which was low for our own output
and far low for non-Latin scripts. Measured with the function on the prototype's outputs
(`SIG/scripts/final/out/node-results.json`, key `qp`): `side` example 1,798 bytes become 1,953 (+8.6%); `side`
with everything on 3,647 become 3,943 (+8.1%); the example with an Arabic name and title 1,817 become 2,059
(+13.3%); with a Cyrillic name and title 1,834 become 2,111 (+15.1%). The reference implementation
(`SIG/scripts/final/node-exp.mjs`), to be copied into `signature-meter.js`:

```js
export function qpBytes(text) {
  const bytes = new TextEncoder().encode(text);
  let total = 0; let line = 0;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === 10) { total += 2; line = 0; continue; }           // a line break is sent as CR LF
    if (b === 13) continue;
    const next = bytes[i + 1];
    const endOfLine = next === undefined || next === 10 || next === 13;
    const w = (b === 61 || (b < 32 && b !== 9) || b > 126 || ((b === 32 || b === 9) && endOfLine)) ? 3 : 1;
    if (line + w > 75) { total += 3; line = 0; }                 // soft line break "=" CR LF
    total += w; line += w;
  }
  return total;
}
// pinned in the test: qpBytes('a=b') 5; 'a' x 75 -> 75; 'a' x 76 -> 79; 'é' -> 6; 'ab \ncd' -> 9
```

Each picture has a delivery kind: `embedded` (it is inside each email), `linked` (it stays a link), or `either`
(the mail app decides and the page cannot know).

```
htmlWire     = qp(html with every data: URI taken out)       a data: picture is counted as a picture, not twice
textWire     = qp(text)
base         = htmlWire + textWire
inside       = sum over 'embedded' pictures with known bytes of ( b64wire(n_i) + P )
maybe        = sum over 'either'   pictures with known bytes of ( b64wire(n_i) + P )
minPerEmail  = base + inside                                  "if your mail app keeps links"
maxPerEmail  = base + inside + maybe                          "if your mail app copies the pictures into each email"
perYear(x)       = x * emailsPerDay * daysPerYear             visitor's numbers; an estimate
shareOfMailbox   = perYear / (mailboxGb * 1024^3)             visitor's number; an estimate
```

`mode` is `none` (no picture), `linked` (every picture `linked`), `embedded` (no `either` picture and at least one
`embedded`), `either` (at least one `either` picture). When `minPerEmail` equals `maxPerEmail` one figure is shown;
otherwise both.

Which kind a picture gets:

| Where | Picture | Kind | Lines shown |
|---|---|---|---|
| BUILD | none | | one line (W-M10) |
| BUILD | delivery `mailapp` | `either` | both (W-M13, W-M14) and W-M11 |
| BUILD | delivery `hosted`, `mail_app` in `SIGNATURE.keepsLinkedPictures` (today `thunderbird`) | `linked` | one line (W-M12b) |
| BUILD | delivery `hosted`, any other mail app | `either` | both (W-M12): "if your mail app keeps the picture as a link" and "if your mail app copies the picture into each email" |
| BUILD | delivery `inline` | `embedded` | one line (W-M15) and the character count including the picture's text |
| SHRINK | `data:` source | `embedded` | as W-M15 |
| SHRINK | `cid:` or relative source | `embedded`; bytes known only when the visitor chose the file | W-S22, W-S22b; without the file W-M16 |
| SHRINK | `http(s)` source | `either`; bytes known only when the visitor chose the file | W-S23; without the file W-M16 and no picture figure |

Why a picture on a website is not simply "linked": only Thunderbird is read in code to keep a pasted `https`
picture as a link by default. For Gmail it is a search summary; for Outlook for Windows (classic) embedding of
pasted pictures is "widely reported" and unconfirmed; for new Outlook and Outlook on the web it is "not
established"; Apple Mail is reported to embed on paste (`client-rules.md` 3.3, 3.4, 3.6, 3.9, table 11). Saying
"no storage" for those would be the reverse of the error the owner asked to avoid. `keepsLinkedPictures` is
extended only after a manual check (section 9) confirms a mail app.

**Hidden Word or Outlook data.** `measure` takes `hiddenBytes`: the bytes of Office conditional comments, `<xml>`
blocks and Office-namespaced elements in the input (the `office` row of `weigh`, 5.3). When it is above 0 the
measurement is `comparable: false` and `minPerEmail` and `maxPerEmail` are `null`: the page gives **no per-email
figure and no yearly figure** for that string. Reason: the file Outlook keeps on disk (43.8 to 72.6 KB, 75% to 84%
of it hidden XML) is not what Outlook sends; none of the 37 real Outlook message bodies measured contains the
`LatentStyles` block (`size-and-storage.md` 2.4 (i) and (ii); re-checked by the critic on
`SIG/dl/size-outlook-html`, 0 of 37). BUILD output and the SHRINK result never contain such data, so they are
always comparable. See 5.6 for what SHRINK shows instead.

A third uncertainty cannot be estimated at all and is stated on the page (W-M26): mail apps can re-write a pasted
signature (Outlook sends Word HTML: the code before the body alone was 923 to 7,627 bytes in 37 real emails), and
this was not measured for any mail app. Every per-email line therefore says "if your mail app sends the signature
as built".

Units: `formatBytes(n)`: under 1,024 "N bytes"; under 1,048,576 one decimal "N.N KB" (1 KB = 1,024 bytes); else
"N.N MB". Counts with thousands separators. (The site's `formatSize` lives in `local-files.js`, which belongs to the
`localpdf` feature and is not published with `signature` alone: the meter has its own function.) One line under
the meter explains the units (W-M27).

### 4.2 What the meter shows

1. A headline: characters, HTML size, picture size (W-M1); without pictures W-M2; with pictures the page has no
   bytes for, "Pictures: {n} not measured" (W-M1b).
2. A `<progress class="meter">` of `C` against `SIGNATURE.htmlHeavyChars` (10,000), with `meter-warn` in the middle
   band and `meter-danger` above it.
3. A `<dl class="facts">`: HTML characters and bytes (W-M5); plain-text bytes tagged "estimate" (W-M6); one row per
   picture (pixel size, bytes, how it is delivered; W-M7, W-M7b); "added to each email" lines from the table above,
   each tagged "estimate".
4. "Over a year": two number inputs, `emails_per_day` (empty at first, 1 to `maxEmailsPerDay` 1,000) and
   `days_per_year` (prefilled with `defaultDaysPerYear` 230, 1 to `maxDaysPerYear` 366), and an optional
   `mailbox_gb` (empty, 1 to `maxMailboxGb` 1,000); `min` and `max` come from tokens. The yearly line appears only
   when `emails_per_day` holds a number: one figure (W-M20) or both cases (W-M21); the share line (W-M22, W-M22b)
   only when `mailbox_gb` does. All are tagged "estimate" and state their assumptions: every email carries the
   signature and the visitor keeps their sent email. Below, once: what the estimate is and is not (W-M23), the
   readers' side (W-M25), and why "about" (W-M26).
5. **No storage saving is ever stated for shrinking a picture that stays a link.** Where a saving would otherwise
   be expected the page says: if your mail app keeps these pictures as links, shrinking them saves no mailbox
   storage (W-M17).
6. The budget (4.3), as a `<ul class="checklist">` with `cl-pass`, `cl-warn`, `cl-fail` items.
7. The limits of mail services (4.4).

The visitor's three numbers are never prefilled with a statistic and never stored.

### 4.3 The budget and the reason for each threshold

All values are `SIGNATURE.*` constants. They are **our own recommendation**, and the page says so (W-M30); vendor
advice ranges from 10 KB to 350 KB per image (search summaries), so none is quoted.

| Item | Good | Warn | Heavy | Reason (all measured in `size-and-storage.md` unless marked) |
|---|---|---|---|---|
| HTML characters | up to `htmlGoodChars` 5,000 | to `htmlHeavyChars` 10,000 | above | Our layouts measured 1,412 to 3,857 characters in the examples of 3.3 (nine names in boxes alone add 4,134); cleaned real Word signatures 3.3 to 10.8 KB. The two figures are round numbers we chose; they match two limits of 4.4 (5,000: Microsoft's documented disclaimer limit, opened; 10,000: Gmail's reported limit, search summary), and W-M30 says so. |
| One picture, file bytes | up to `imageGoodBytes` 10 KB | to `imageHeavyBytes` 30 KB | above | A 240 x 80 flat logo is 3.8 KB at 256 colours; a 240 px photo-like picture 5.4 KB as JPEG at quality 0.8; the unresized test logo was 27.9 KB. |
| All pictures together | up to `imagesGoodBytes` 30 KB | to `imagesHeavyBytes` 100 KB | above | 30 KB was the 75th percentile of embedded images per message in 37 real Outlook messages (a convenience sample, not a statistic for the page). |
| Added to each email when pictures are inside it (`maxPerEmail`) | up to `perEmailGoodBytes` 45 KB | to `perEmailHeavyBytes` 140 KB | above | The line above times about 1.37 plus headers and HTML. |
| Displayed width | up to `maxWidthPx` 600 px | above | | A convention for fitting mail windows (search summary); shown as advice only. Measured from the preview frame. |

With no picture only the HTML row and the width row are shown. A picture the page has no bytes for gets a row that
reads "not measured" (W-M32b) and carries **no band** (never "Good", never "0 bytes"). For pictures that may stay links the
picture rows carry the note that for linked pictures these sizes are about loading time, not storage (W-M36).

### 4.4 Limits of mail services

Worded as what the service says or is reported to say, never as our measurement (D8). Shown in a `<details>` under
the budget (summary W-M39), and the Gmail line also directly under the progress bar when `mail_app` is `gmail`.
They are meter lines, not findings: the draft's lint rules L1 and L2 are gone.

| Line | Constant | Status |
|---|---|---|
| Gmail: a signature of up to 10,000 characters (W-M40) | `gmailSignatureChars` | **VERIFY AT SOURCE BEFORE PUBLISHING**: https://support.google.com/mail/answer/8395 . Also verify there what counts. Until verified the line says "is reported to". The line also says that Gmail may re-write a pasted signature, so the number Gmail counts can differ from ours (a HubSpot Community user reported a generator, a counter and Gmail disagreeing: `paid-tools.md` 3.6, search summary); manual check 1 records the difference. |
| Microsoft 365: 5,000 characters including tags for a disclaimer that an administrator adds with a mail flow rule (W-M41) | `exchangeDisclaimerChars` | opened 2026-12-15: https://learn.microsoft.com/en-us/exchange/security-and-compliance/mail-flow-rules/mail-flow-rule-actions . The line says it matters only where a company's administrator adds the signature to every email, and that no published limit was found for Outlook's own signature box. Shown as information, never as a warning. |

Not shown in version 1 and not in the config: Gmail shortening long messages at about 102 KB (no Google page states
it; vendor reports only) and the Outlook add-in API's 30,000 characters (opened, but it concerns add-in developers).

### 4.5 A signature with no pictures

Headline without the picture part (W-M2); facts list without picture rows; one per-email line (W-M10: "if your mail
app sends the signature as built"); the yearly line works the same; no picture budget rows; no sentence about
pictures inside emails or linked pictures.

---

## 5. SHRINK

Lanes 2a and 2b. Files: the bundle source `site/src-browser/signature-html.ts` (lane 2a: parser, sanitiser,
analysis, the tree reductions, serialiser; no DOM); `site/public/assets/js/signature-images.js` (pictures),
`signature-look.js` (the rendered look check), `signature-shrink.js` (the pipeline) and the PNG bundle source
`site/src-browser/signature-png.ts` (lane 2b). Reference prototypes: `SIG/scripts/spec/proto-html.mjs`,
`SIG/scripts/final/look2.mjs`, the pre-pass `shape()` in `SIG/scripts/final/node-exp.mjs`, and the research
clean-up `SIG/scripts/size-cleaner.js` (written against `DOMParser`; its rules, not its parser, are carried over).

Version 1 of SHRINK is: one clean-up that always runs and reports what it removed (5.2, 5.3), and seven optional
steps (5.5). Moved to "later" (section 10) with their wording, tests and interfaces: `inline-styles`,
`image-attrs`, `outlook-only`, `tracking-pixels`, `freeze-gif`.

### 5.1 Inputs

| Input | How it reaches the page | Handling |
|---|---|---|
| Rich paste (a signature copied from a sent email or a mail app's settings) | `paste` event on the textarea `#sig-shrink-input`: `clipboardData.getData('text/html')` | Used when present **and** the `text/plain` flavour does not itself look like HTML source. `preventDefault()`; the textarea shows the HTML that was received. |
| HTML source (copied from an editor or a `.htm` file) | the same `paste` event: `text/plain` matches `/^\s*(<!doctype|<html|<table|<div|<p[\s>]|<span|<img|<a[\s>]|<meta|<!--)/i` (`looksLikeHtmlSource`) | The plain text is the source. This rule matters because code editors put a syntax-coloured copy of the source in `text/html`. |
| A file | `<input type="file" accept=".htm,.html,text/html">` or a drop on the drop zone | Read with `File.arrayBuffer()`. Charset (`decodeHtmlBytes`): a UTF-8 or UTF-16 byte-order mark, else the first `charset=` within the first 2,048 bytes (Word files are often `windows-1252`), else UTF-8; decoded with `TextDecoder`. |
| Typing or editing in the textarea | `input` event | Treated as HTML source after a 300 ms pause. |

Refusals, each with its message in `#sig-shrink-error`: more than `maxInputBytes` (5 MB) (W-S5); a file that is not
text (a NUL byte in the first 1,024 bytes) (W-S6); more than `maxDepth` 200 nested levels or more than
`maxElements` 50,000 elements (W-S13, "too complex to read here"); no element and no text after cleaning (W-S7).
`analyse` and `shrink` run inside `try`/`catch`; any other failure shows W-S14, so a throw never leaves the page
stuck. `.eml` files are not accepted in version 1.

What a paste gives a web page for pictures, and what the page does. A paste never carries the bytes of a picture
that the HTML only refers to; `clipboardData.files` holds a picture only when a picture itself was copied.

| `src` in the pasted HTML | Typical origin | Version 1 |
|---|---|---|
| `data:image/png`, `jpeg`, `gif`, `bmp`, base64 | generators that embed uploads; some web editors | Decoded, measured, can be resized and re-encoded; counted as inside the email. |
| `cid:...` | HTML taken from a sent message | Cannot be read. Kept in the output. Reported as a picture that travels inside each email; the visitor can choose its file to measure and shrink it (W-S22). |
| a relative path such as `sig_files/image001.png` | Outlook's signature `.htm` file | Same as `cid:`. The reference is kept so the file still works in its folder. That Outlook sends such files inside each email is inferred from 117 `cid:` references in 37 real Outlook messages, and W-S22b says "as far as we could tell". |
| `https://...`, `http://...` | Gmail and most generators | Kept. Not downloaded and not shown (the policy blocks remote images, measured). Reported with **both** cases, because the page cannot know whether the mail app keeps the link (W-S23); not measured unless the visitor chooses the file. `http:` also gets finding L5. |
| `file:///...` | copied out of Word or Outlook on Windows (inferred, not tested) | The `<img>` is replaced by the marker words "[Put your picture here]" (W-B41) at the same place, because a mail app cannot use the address and it can contain the Windows user name. The picture's row shows the file name from the path and a "Choose the file" button; the smaller copy is a download to add in the mail app (W-S24). |
| a `data:` picture of another type (SVG, WebP, AVIF, ...), `blob:`, `javascript:`, any other scheme, `//host/...`, `/path` | for example EmailForge's SVG icons | The `<img>` is removed, **its `alt` text is written in its place** (so a link around it still has words), and it is reported (W-S25). |

For a picture whose file the visitor picks (matched to its `<img>` by the "Choose the file" button in that picture's
row), the page measures it and offers the smaller copy as a download. The HTML reference is not changed, so the
copy keeps the original's type (5.5) and its name is the base name of the picked file with the extension of its
type.

Not established and therefore not promised anywhere: what a paste from Outlook, Apple Mail or Gmail really contains
(`size-and-storage.md` gap 7). Manual check 12 in section 9 settles it.

### 5.2 The sanitiser

**The first statement of `site/src-browser/signature-html.ts`** (before any import is used):

```ts
if (typeof Object.hasOwn !== 'function') {
  Object.defineProperty(Object, 'hasOwn', {
    value: (object: object, key: PropertyKey) => Object.prototype.hasOwnProperty.call(object, key),
    writable: true, configurable: true,
  });
}
```

Reason: `htmlparser2` 12.0.0 calls `Object.hasOwn` for every attribute (`node_modules/htmlparser2/dist/Parser.js:448`),
and Safari has it only from 15.4; this repository supports Safari 15.0. Vendor bundles are not scanned by
`page-scripts-safari15.test.ts`, and Node has the method, so no existing test would see the fault. Measured
(experiment 10): with `Object.hasOwn` deleted the draft's bundle parses `<p>plain</p>` and throws
`Object.hasOwn is not a function` on `<p class="x">a</p>`; with the guard in place it parses it; the bundle holds
exactly one `Object.hasOwn(` call and no other method newer than Safari 15.0; the PNG bundle holds none.

**Before parsing: the shape of the input.** A pasted signature from a received email is hostile input and SHRINK
runs on the main thread, so `sanitize` first calls `shape(html)`: one pass of `htmlparser2`'s `Tokenizer` with a
small open-element stack (no tree is built) that returns `{ maxDepth, elements }`. Above `maxDepth` 200 or
`maxElements` 50,000 the input is refused (an `Error` whose `.code` is `'too-complex'`). After parsing, an
**iterative** walk with an explicit stack measures the real depth and element count and refuses the same way; only
then may `sanitize`, `serialize`, `inspect`, `textOf` and `reduce` recurse (depth 200 is safe). Measured
(experiment 11): the pre-pass read 5 MB of nested `<div>` (a million levels) in 163 to 286 ms and 200,000 nested
`<span>` in 71 to 90 ms; the deepest real input found was 45 levels and 1,668 elements (37 real Outlook bodies;
the 7 Word files: 13 and 106; the competitor outputs: 18 and 61); parsing a document at both caps took 66 to
76 ms. The draft prototype without this threw "Maximum call stack size exceeded" at 20,000 nested `<div>`.

**Parser.** `parseDocument(html, { decodeEntities: true, lowerCaseTags: true, lowerCaseAttributeNames: true })` from
`htmlparser2` 12.0.0. It builds a plain tree in memory: nothing is fetched, no script runs, no event fires, in a
browser or in Node. `DOMParser` and a `<template>` element are inert too (experiment 3), but they exist only in a
browser, and this repository's committed tests run in Node without a DOM. `htmlparser2` is not a full HTML5 tree
builder; why that is safe is explained under "Why writing it back is safe", and what it costs under "Limits".

**Names from the input never index a plain object.** Every lookup of a tag, attribute, CSS property, class or
selector name uses a `Set` or `Map`, or an object made with `Object.create(null)`; the report's counters
(`dropped`, `unwrapped`, `renamed`, `atRules`) are built on `Object.create(null)`. (The prototype, written with
object literals, let an element named `constructor` corrupt a counter and kept a CSS property named `constructor`.)

**Output of `sanitize(html, limits, options)`**: `{ tree, css, report }`. `tree` is a list of `{ t: 'text', data }`
and `{ t: 'el', name, attrs: [[name, value], ...], children }` nodes in source order (attribute order is kept).
`options.pictureMarker` is the marker sentence (W-B41), passed in so the bundle holds no wording; without it a
`file:` picture is treated like any other removed picture (its `alt` text is written).

**Elements.**

| Class | Elements | Action |
|---|---|---|
| kept | `table thead tbody tfoot tr td th caption colgroup col div p span a img br hr b strong i em u s strike sub sup small big font center h1 h2 h3 h4 h5 h6 ul ol li blockquote pre` | kept with filtered attributes |
| turned into `div` | `address article aside section header footer nav main figure figcaption dl dt dd details summary fieldset legend form menu dir hgroup` | kept as a `div` with filtered attributes, so that lines stay apart; counted in `report.renamed` |
| unwrapped | `html head body label picture o:p w:sdt`, every element whose name starts with `st1:`, and every unknown name | the element goes, its children stay; counted in `report.unwrapped`. `head` is here, not in the dropped class, because a document with `<head>` but no `</head>` and no `<body>` would otherwise lose the whole signature (the parser does not close `head` at the first body content; measured on the prototype). Word smart tags (`st1:`) and content controls (`w:sdt`) wrap **visible** text such as a city or a name. |
| dropped with everything inside | `script style noscript template iframe frame frameset object embed applet param base meta link title portal fencedframe xmp noembed noframes plaintext source track video audio canvas svg math input button select option optgroup textarea datalist dialog map area xml`; every element whose name starts with `v:`, `m:` or `x:`; every `o:` element except `o:p`; every `w:` element except `w:sdt` | removed; counted in `report.dropped`. The CSS text of every `<style>` is collected first (see CSS). **Visible words inside are recorded** (below). |
| comments, conditional comments, `<![if ...]>` and `<![endif]>` markers, CDATA, doctype, processing instructions | | **always dropped**, never parsed, never written |

**What the clean-up loses is recorded, not hidden.** The clean-up always runs and is not look-checked (it cannot
be: the untouched input must never be rendered). So `sanitize` records every loss a reader could notice:

- `report.lostText`: when an element is dropped with everything inside, the text of its text nodes, white space
  collapsed, each run cut to 200 characters, at most 50 runs (`lostTextTotal` holds the full count). Not recorded:
  text inside `script style title xml template noscript` and inside the Office names (`v: o: w: m: x:`), which
  nobody reads. So the words of an unclosed `<select>`, a `<textarea>`, an `<object>` fallback or an `<svg>` label
  are listed on the page (W-S36).
- `report.linksDropped`: each `<a>` whose `href` was refused, with its text and the address's scheme (`sip`,
  `skype`, `callto`, `sms`, `javascript`, ... or `''`) (W-S37); `report.dropped.area` above 0 means a picture map
  lost its clickable areas (W-S38).
- `report.imagesRemoved`: each removed `<img>` with the reason, its `alt` and, for `file:`, the file name;
  `report.inserted` lists the `alt` texts and markers written in their place.

The invariant, tested on every fixture (8.3): the words of the raw input's readable text equal the words of the
cleaned text, minus `report.inserted`, plus `report.lostText`.

**Attributes.** Only these survive; everything else (every `on*` handler, `id`, `name`, `srcset`, `background`,
`action`, `formaction`, `usemap`, `xmlns:*`, `v:*`, `o:*`, `data-*`, ...) is dropped and counted.

| Attribute | On | Value must match, else dropped |
|---|---|---|
| `style` | any kept element | filtered declaration by declaration (below) |
| `width`, `height` | any | `/^\d{1,4}(%|px)?$/` |
| `border`, `cellpadding`, `cellspacing`, `colspan`, `rowspan` | any | digits (1 to 3) |
| `align`, `valign`, `dir`, `nowrap` | any | the HTML keyword lists |
| `bgcolor`; `color` on `font` | | `#` and 3 to 8 hex digits, or 3 to 20 letters |
| `role` | any | `presentation` or `none` |
| `class` | any | `/^[\w -]{1,200}$/` (kept only so that kept style rules still apply; removed by the `classes` step) |
| `lang`, `title`, `alt` | any; `alt` on `img` | `lang`: letters, digits, hyphen; `title`/`alt`: any text, cut to `maxAttrTextChars` 500, escaped on output |
| `face`, `size` | `font` | font names; one optional sign and one digit |
| `href` | `a` | After removing U+0000-U+001F and U+007F and trimming. **http and https**: dropped if the value contains a backslash; `new URL()` must succeed with protocol `http:` or `https:`, no username, no password, a non-empty host; **what is written is `url.href`, never the input**. **mailto**: must match `/^mailto:[^\s<>"\\]+$/i`. **tel**: must match `/^tel:\+?[0-9().\- ]{3,40}$/`. Anything else: the attribute is dropped, the `<a>` stays as plain text, and the loss is recorded. |
| `target` | `a` | `_blank` only |
| `src` | `img` | Classified as in 5.1. **data:** ASCII white space removed, the prefix `data:image/(png|jpeg|jpg|gif|bmp);base64,` matched without regard to case, the rest base64 characters only; written back with a lower-case prefix and no white space (the meter, `dataUriBytes` and `dataUriToBytes` read this same form). **http and https**: the same rule as `href`, written as `url.href`. **cid:** `/^cid:[A-Za-z0-9!#$%&'*+\-\/=?^_`{|}~.@]{1,200}$/`. **Relative path**: `/^[A-Za-z0-9_.~%()\- ]+(\/[A-Za-z0-9_.~%()\- ]+)*$/` and no `..` segment (so no backslash, colon, `?` or `#`: an Outlook `.htm` resolves such paths on the sender's computer). Anything else: the `<img>` is replaced as in 5.1 and reported. |

Why `url.href`: two parsers can read one typed link differently. `http://ok.example\@evil.example/` is host
`ok.example` to a browser and host `evil.example` to a parser that follows RFC 3986; `https:evil.example` passes
`new URL()` unchanged in form. With the rule above the first is dropped and the second is written as
`https://evil.example/`; a bidi override in a fragment comes out percent-encoded.

`id` and `name` are always dropped: they do nothing in a mail app, and names such as `location`, `cookie`,
`attributes` or `innerHTML` are the classic way to confuse the code of a page that later reads the preview document
(DOM clobbering). The page script also never reads the preview by property names, only with `querySelectorAll`.

**Style values** (inline and in style rules). `parseDecls` splits on `;` outside quotes and parentheses. A
declaration is dropped when:
- its property is not `/^-?[a-z][a-z0-9-]*$/`, or is `behavior`, `-moz-binding` or `src`;
- its value or property contains (case-insensitive) any of: `url(`, `expression(`, `javascript:`, `vbscript:`,
  `@import`, `behavior`, `behaviour`, `-moz-binding`, `image-set(`, `image(`, `cross-fade(`, `element(`, `paint(`, a
  backslash, `<`, `>`, `{`, `}`, `@`, or a control character;
- its value has unbalanced quotes or round brackets (in a style block such a value makes a browser swallow the
  rules after it, so the sanitiser's view and the browser's would differ);
- it is an inline declaration that contains `/*` or `*/` (a browser does not read `u/**/rl(` as `url(`, but a mail
  app that strips comments first would).

So no CSS can load anything, CSS escapes cannot hide a keyword, and no value can close a `<style>` element.
Background images are lost; the report says so (W-S31) (Outlook classic does not draw them: opened, Microsoft's
Word 2007 reference). A filtered style is written as `prop:value` joined by `;` with no final semicolon.

**CSS in `<style>` blocks.** A Word-made signature needs its style rules to look right, so they are kept.
`safeCss`: remove `<!--`, `-->` and comments; drop **every** at-rule (`@import`, `@font-face`, `@page`, `@media`,
`@supports`, `@namespace`, `@keyframes`, with or without a block; counted by name in `report.atRules`); keep
top-level rules whose selector matches `/^[\w\s.,:#>*+~\-\[\]="']{1,500}$/` and contains no `<` or backslash; filter
their declarations as above; write `selector{prop:value;prop:value}`. If the result contains `<` or a backslash the
whole block is dropped. The serialiser writes one `<style>` element at the start of the fragment while rules
remain. Version 1 does not move rules onto the elements; while a style block remains the findings L9/L10 say what
that means (5.3).

**How Office conditional comments and XML are handled.** `<!--[if gte mso 9]><xml> ... </xml><![endif]-->` is one
comment node to the parser and is dropped whole; so is `<!--[if gte vml 1]><v:shape ...><![endif]-->`. The markers
`<![if !vml]>` and `<![endif]>` are dropped and the plain `<img>` between them stays. `<o:p>` is unwrapped (a
`&nbsp;` inside stays, so an empty paragraph keeps its height). Measured on the 7 real Word signature files
(`SIG/dl/size-wordsig/`), cleaning alone took them from 43,761 to 72,582 bytes down to 4,998 to 10,522 bytes
(78.6% to 89.2% less), and the text compared equal to the research clean-up (level A) on all 7 (experiment 5).

Two consequences must be stated on the page and in the proposal:
1. Because comments are never written back, **Outlook's own picture instructions (VML) are always removed** and the
   plain `<img>` is what remains (W-S32). The research ranks that step "ask first" and calls it untested in Outlook
   (H9: sizes are in px on the `<img>` and in pt on the shape, so a picture may scale differently on a Windows
   screen set to 125% or 150%). Passing comment content through unsanitised is not an option, and re-writing
   conditional content is out of scope. It is owner decision 17 (11.2); manual check 8 covers it.
2. **The file gets much smaller, but the emails may not.** The hidden data is in the file Outlook keeps on disk; in
   the 37 real Outlook emails measured it had not been sent along (4.1). The page says exactly that (W-S62b,
   W-F5): cleaning Word HTML is about character limits and tidiness; mailbox storage is saved on pictures.

**Why writing it back is safe.** The page never re-uses the input's markup. `serialize` writes only: kept tag names
from a fixed list (void elements `br hr img col` without a closing tag); kept attribute names from a fixed list,
each value in double quotes with `& < > "` escaped and U+00A0 written as `&nbsp;`; text with `& < >` escaped and
U+00A0 as `&nbsp;`; and the filtered CSS, which contains no `<`. No comment, no raw-text element other than our
`<style>`, no foreign content (`svg`, `math`), no `<noscript>`. Whatever the input was, and however differently a
browser would have parsed it, the output cannot contain a tag or attribute the serialiser did not write, because
every `<` that came from the input is written as `&lt;`. Parsing the output again and serialising again gives the
same string (experiment 3: `reserialisedSame: true`; a test asserts it for every fixture and for the builder's
output). The usual "mutation XSS" routes (a parser re-reading `innerHTML`, namespace switches, `<noscript>`,
comments) are not available because the output is never produced by a DOM and those constructs are never written.

**The preview.** Created by the page script: an `<iframe>` whose `sandbox` attribute is set to `allow-same-origin`
**before** `srcdoc` is set and before the frame is attached, with a `title` and `tabindex="-1"` (never written
into the page file; the page tests refuse `<iframe` in page sources). `allow-same-origin` without `allow-scripts`
lets the page measure the frame and lets local `blob:` pictures load. The sandbox is the guard that matters: the
inherited policy blocks inline and remote scripts, but a script file from our own origin would pass
`script-src 'self'`; and the sanitiser writes no script element at all. The recorded browser run asserts
`getAttribute('sandbox') === 'allow-same-origin'`.

The preview string is `serialize(s, { preview: true, placeholderImages })`. It differs from the output in exactly
these ways: every `href` becomes `#`; `target` is dropped; every `<a>` gets `tabindex="-1"`; every `src` that is
not a `data:` URI becomes a 1 x 1 grey `data:` GIF; and so does every `data:` picture whose index is in
`placeholderImages` (the page lists there each `data:` picture whose bytes do not sniff as PNG, JPEG, GIF or BMP
or whose header declares more than `maxImagePixels`, so a small file that declares a huge size cannot exhaust
memory). So **the preview causes no request at all** and a click cannot navigate the frame. This matters: the raw
hostile sample rendered in the same sandbox ran no script but made 8 requests (stylesheet, `@import`, script file,
image, CSS backgrounds); the sanitised preview made 0 (experiment 3). The frame document is
`previewDocument(previewHtml, background, snapshotMode)` (7.3):
`<!doctype html><html[ style="overflow:hidden"]><head><meta charset="utf-8"></head><body style="margin:12px;background:{#ffffff|#121212};font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#222222">`
+ the preview string (`overflow:hidden` on the root only for the look check's frames, so a scrollbar in one frame
cannot shift widths). The visible frame's height is its content height capped at `maxPreviewHeightPx` 1,200, with
scrolling inside the frame beyond that, so a pasted `height:999999px` cannot stretch the page. No page script
uses `innerHTML`, `outerHTML`, `insertAdjacentHTML` or `document.write` (a test greps for them).

**Limits of this design** (state them in the README, not on the page): the parser does not add implied elements
such as `<tbody>` and does not apply every HTML5 repair rule, so badly broken markup can come out nested
differently from how a browser shows the original, and content after an unclosed `<select>` is treated as inside it
(then listed as lost words). The look check compares the cleaned copy with the reduced copy; it does not compare
the cleaned copy with the untouched original.

### 5.3 The report

Shown after every input, before any optional step, in four blocks.

**(1) Where the bytes are** (`weigh(html, limits)`, a `<dl class="facts">`, each row bytes and percent of the
input; headline W-S10, row names W-S11). `weigh` runs `htmlparser2`'s `Tokenizer` over the input: its callbacks
give exact source offsets for comments, tag names, attribute names and values, and text, so each row is the UTF-8
length of its slices and `markup` is the remainder; the rows always sum to the input's bytes.

| Row id | What it holds |
|---|---|
| `office` | conditional comments (a comment whose text starts with `[if`) with everything in them, `<![if ...]>` and `<![endif]>` markers, `<xml>` blocks and Office-namespaced elements (`v: o: w: m: x:`) that are dropped with their content |
| `comments` | every other comment, doctype, CDATA and processing instruction |
| `style-blocks` | `<style>` elements |
| `inline-styles` | `style` attributes (name, quotes and value) |
| `data-images` | the characters of `data:` URIs in `src` |
| `attributes` | `class` and every attribute whose name is not on the allow-list |
| `removed-elements` | other elements dropped with everything inside |
| `whitespace` | white space in text beyond single spaces |
| `text` | the remaining text |
| `markup` | the rest: tags and kept attributes |

The `office` row is the `hiddenBytes` of the meter (4.1).

**(2) What the clean-up removed** (from `report`): hidden Office data (W-S32, when the `office` row is above 0);
elements a signature cannot use, by name (W-S33); background pictures (W-S31); style rules that could not be kept
(W-S34); **words that were inside removed parts** (W-S36, quoting `lostText`); **links whose address was removed**
(W-S37); picture-map areas (W-S38); removed pictures (W-S24, W-S25). If nothing was lost the block says so (W-S30b). This
block is how the always-on clean-up stays honest: it is listed, not look-checked, and the page tells the visitor
to compare the preview with their original (W-S40).

**(3) Pictures**, one `file-item` row each: how it is referred to (5.1), pixel size and bytes when known, and a
"Choose the file" button when the bytes are not known. A removed `file:` picture also gets a row, from
`report.imagesRemoved`: its file name and a "Choose the file" button; the chosen file is optimised at the removed
tag's integer `width` when it had one, else at its own size, and offered as a download to add in the mail app
(W-S24). Such a picture is not part of `SigModel.images` and of the `images` step.

**(4) Findings**: `lint(model, measurement, limits)` from `signature-lint.js` (lane 1), over the plain `SigModel`
that `inspect()` returns and `analyse()` completes (7.3), shown as a `<ul class="checklist">`. Version 1 has these
**16 rules**, chosen for first-hand evidence and usefulness (numbers are those of `client-rules.md` section 12).
Severity: E `cl-fail`, W `cl-warn`, I plain. "Fix" names the step (5.5) that removes the finding, if any. Each
message is in the wording file under the same id (W-L4 ...); nothing found shows W-L0.

| Rule | Sev | Fires when | Reason (evidence) | Fix |
|---|---|---|---|---|
| L4 | W | an `img` with a `data:` source | not shown by Gmail (caniemail, read-in-code; manual check 4); its text counts in full in the HTML's characters (arithmetic) | `images` makes it smaller |
| L5 | E / W | E: the clean-up removed a picture (`report.imagesRemoved`). W: an `http:` source | a `file:` or `blob:` address is dead outside the computer it came from (measured for `blob:`); `http:` may not show on secure webmail pages (inferred: worded "may") | none |
| L6 | W | a removed `data:` picture of type SVG, WebP, AVIF, HEIC, TIFF or ICO; or a kept source whose path ends in `.svg .webp .avif .heic .tif .tiff .ico` | caniemail format table (read-in-code); Microsoft: no SVG in mail signatures (opened) | none |
| L7 | W | a style value uses `rgb(`/`rgba(` with space-separated values, or `hsl( hwb( lab( lch( oklab( oklch( color( color-mix( light-dark(` | caniemail's notes say Gmail removes the whole `style` attribute (read-in-code; worded "according to") | `colours` for the `rgb` forms |
| L9 | W | the clean-up removed `script iframe object embed svg math video audio canvas input button select textarea link` | stripped or unsupported in Gmail and Outlook classic (caniemail, read-in-code; Word reference, opened) | the clean-up |
| L10 | W | a style block remains and at least one element has `class` but no `style` | Gmail does not support `<style>` in the body (caniemail, read-in-code): there that look is lost | none in version 1 |
| L11 | W | an `img` without integer `width` and `height` attributes | Outlook classic sizing (read-in-code; Microsoft's DPI article, opened) | none in version 1 |
| L13 | W | an `img` without an `alt` attribute | Thunderbird hides remote pictures by default (read-in-code: `mailnews.message_display.disable_remote_image` is `true`); screen readers | none |
| L16 | W | a picture whose pixel size is known holds more than twice the pixels it is shown at (integer attributes), or fewer | resizing was the biggest saving measured; too few pixels look blurry (inferred) | `images` |
| L17 | W | a picture's bytes are in the warn or heavy band (4.3) | our size guide | `images` |
| L18 | W | `display:flex|grid|inline-block`, `float`, `position` or `gap` in a style | not supported by Word's engine (Word 2007 reference, opened; caniemail, read-in-code) | none |
| L29 | I | browser copy residue declarations (5.5 `copy-residue`) | about 230 wasted characters per copied block (measured, `client-rules.md` section 8) | `copy-residue` |
| L30 | I | Word residue: the `office` row above 0, `MsoNormal` classes, editor-only `mso-` declarations | measured on 7 real files | the clean-up, `editor-css` |
| L32 | I | white-space runs, empty `span`/`font` wrappers, `rgb(r, g, b)` that could be hex | free characters (measured) | `whitespace`, `spans`, `colours` |
| L36 | W | a picture the page holds has more than one frame | first frame only in Outlook 2007 to 2016 (caniemail, read-in-code); many times the bytes of a still (measured: 171,232 bytes for 24 frames against 5,549 for the first frame as a GIF) | none in version 1 |
| T1 | I | a remote `img` with `width` and `height` of 0 or 1, or hidden by its style | a tracking picture (measured in one WiseStamp output) | none in version 1 |

Later (section 10): L1, L2 (now meter lines, 4.4), L3, L8, L12, L14, L15, L19 to L28, L31, L33 to L35, L37.

### 5.4 Pictures (`signature-images.js`)

Used by BUILD (3.7) and by SHRINK for pictures whose bytes the page has. Pure parts are exported and tested in
Node; the canvas part runs only in a browser.

1. `sniffImage(bytes)`: type from the first bytes (PNG, JPEG, GIF, WebP, BMP; everything else refused), the pixel
   size in the header, the frame count (GIF frames; a PNG with an `acTL` chunk and a WebP with the animation flag
   in `VP8X` report 2 or more), `orientation` (JPEG EXIF, 1 when absent; the reader is modelled on
   `site/src-browser/pdf-local.ts:241-330`) and `hasExif` (PNG `eXIf` chunk). More than `maxImagePixels` by the
   header is refused before decoding (W-B48).
2. Decode: `new Blob([bytes], { type })`, `URL.createObjectURL`, an `<img>`, `await img.decode()`; if `decode()`
   rejects, fall back once to `load`/`error`; then `'decode-failed'`. Revoke the URL. An `<img>` applies the file's
   EXIF orientation. `createImageBitmap` options are not used (Safari 15).
3. `planImage({ naturalWidth, naturalHeight, displayWidth, displayHeight, scale }, limits)`: `naturalWidth` and
   `naturalHeight` come **from the decoded `<img>` only**. `displayHeight` defaults to `max(1, round(displayWidth *
   naturalHeight / naturalWidth))`; `pixelWidth = min(naturalWidth, displayWidth * scale)`, `pixelHeight` in
   proportion; never enlarges. `tooLarge` is true when `pixelWidth * pixelHeight` exceeds `maxOutputPixels`
   1,000,000 or a side exceeds `maxOutputSidePx` 4,096: BUILD then refuses the picture (W-B80) and the SHRINK
   `images` step marks it not applicable and says so.
4. Draw: `imageSmoothingQuality = 'high'`. While the source is more than twice the target, first draw at half size
   (keeps quality on large reductions, and keeps every canvas under the iPhone's canvas area limit). After each
   draw the temporary canvas's `width` and `height` are set to 0 to release its memory.
5. `analysePixels(rgba, limit)`: `hasAlpha` (any alpha under 255) and `distinctColours` (counting stops at
   `flatColourLimit` + 1 = 4,097). "Flat" means `distinctColours <= flatColourLimit`.
6. Candidates, by what the picture is (the notes saw banding on photo-like pictures at 256 colours and ringing
   around text in JPEG logos: `size-and-storage.md` 8a, 6.4 I2, I3):
   - **Flat picture**: PNG candidates only: `encodePng(rgba, w, h, 256)` from the PNG bundle, `encodePng(..., 0)`
     too when it has at most 256 colours, and `encodePng(..., 64)` when `fewColours` is asked. **No JPEG
     candidate** (a small flat logo comes out smaller as JPEG, 1,962 against 2,192 bytes at 120 x 40, and worse to
     look at).
   - **Photo-like picture without alpha**: JPEG: `canvas.toBlob('image/jpeg', jpegQuality 0.8)`, `blob.type` read
     back and required to be `image/jpeg`, then `stripJpegMetadata(bytes, { keepProfile: false })` (Chromium's
     canvas adds a 474-byte colour profile to every JPEG, measured).
   - **Photo-like picture with alpha**: PNG with all colours only (`encodePng(..., 0)`, no colour reduction), and
     the note `alpha-photo` (W-B81: to make it much smaller, put it on white). JPEG only when `flatten` is asked
     (drawn on `#ffffff`).
   - With `keepMime` (SHRINK, a picture that goes back under its old name or address): only candidates of the
     original's type; a GIF, BMP or WebP original is not re-encoded and is reported (W-S67).
   A canvas PNG is never used as a result (28% to 44% larger than the source, measured). WebP, AVIF and SVG are
   never produced. A `toBlob` that gives `null` drops that candidate; with no candidate left the call rejects with
   `'encode-failed'`.
7. Animated pictures. With `firstFrameOnly: true` (BUILD) the first frame is used and the note is
   `first-frame-only`. With `firstFrameOnly: false` (SHRINK) and more than one frame, the call resolves with the
   original bytes, `kept: 'original'` and the note `animated-kept`: an animation is never frozen silently.
8. Keep the smallest candidate. The original file may be kept instead only when it is already within the target
   pixel size, is smaller than every candidate, and is: a JPEG whose orientation is absent or 1, passed through
   `stripJpegMetadata(bytes, { keepProfile: true })` (the same segments as `stripJpegMetadata` in
   `site/src-browser/pdf-local.ts:380-400`: EXIF with camera and GPS position, XMP, IPTC and comments go; JFIF,
   the ICC profile and the Adobe transform stay); or a PNG without an `eXIf` chunk, passed through
   `stripPngMetadata` (removes `tEXt`, `zTXt`, `iTXt`, `eXIf` and `tIME` chunks). A JPEG with another orientation
   and a PNG with `eXIf` are always re-encoded, so a kept file never carries a location and never shows rotated
   in a mail app that ignores the flag. (This repository's own in-browser PDF tool removes the same metadata,
   "because these pages promise privacy": `pdf-local.ts:20-23`.)
9. Result `{ bytes, mime, pixelWidth, pixelHeight, displayWidth, displayHeight, originalBytes, kept, notes }`;
   `kept` is `'new'` or `'original'`; `notes` holds codes for the page's sentences: `resized`, `to-jpeg`,
   `colours-256`, `colours-64`, `flattened`, `first-frame-only`, `animated-kept`, `alpha-photo`, `kept-original`,
   `metadata-removed`, `type-kept`.

Measured for this spec in Chromium 157 under the site's policy, the research logo (600 x 200 PNG, 27,868 bytes,
transparent) drawn at 240 x 80: `@pdf-lib/upng` 256 colours 3,894 bytes in 17 ms, 64 colours 2,227 bytes, all
colours 7,229 bytes; canvas PNG 10,044; JPEG at 0.8 on white 3,910. The research run with UPNG.js 2.1.0 gave 3,754
bytes for the same step; the two encoders differ slightly. Wording may say "in our test, a 27.9 KB logo became
3.9 KB" and must not promise a percentage.

### 5.5 The optional steps and the look check

`signature-shrink.js` runs the ticked steps in the order below (`REDUCE_ORDER`). Each tree step takes the current
`Sanitized` value and returns a new one (`reduce(s, option)`, pure, in the bundle); the `images` step calls
`signature-images.js` and `replaceImage`. After **each** step the look check runs against the baseline (the
cleaned input). If it reports any difference, or cannot finish, that step's result is thrown away, the step is
shown as "not applied" with the reason (W-S50, W-S59), and the pipeline continues from the last good state. A
step that would not make the output smaller is also not applied (W-S51); one with nothing to do says so (W-S52). The visitor can tick and untick steps;
the pipeline re-runs.

| Step id | Default | Algorithm | Expected saving (evidence) | Risk |
|---|---|---|---|---|
| `editor-css` | **off** | Drop the editor-only `mso-` declarations listed in `size-and-storage.md` 6.4 (`mso-no-proof`, `mso-style-*`, `mso-themecolor/shade/tint`, `mso-yfti-*`, `mso-pagination`, `mso-ligatures`, `mso-font-charset/pitch/signature/alt/kerning`, `mso-generic-font-family`, `mso-outline-level`, `mso-layout-grid-align`, `mso-header-margin`, `mso-footer-margin`, `mso-paper-source`, `mso-default-props`, `mso-bookmark`, `panose-1`) inline and in rules; drop rules left empty; tidy units (`0cm` to `0`, `11.0pt` to `11pt`, `.0001pt` to `0`). **Kept: `tab-stops`** (it positions tabbed text in Word's engine). **Only when the signature's text has no character outside U+0000 to U+024F and U+2000 to U+206F**: also drop `mso-fareast-language`, `mso-ansi-language`, `mso-bidi-language` and the four `mso-*-theme-font` properties, and remove `lang` attributes that name a Latin-script language. | With the clean-up: 78% to 88% of a Word signature file, pixel-identical in Chromium on 8 of 8 (research experiment b). Most of that is the clean-up alone (78.6% to 89.2%, experiment 5). | The look check cannot see any `mso-` property (Chromium ignores them), so for Outlook for Windows (classic), which draws with Word, this step is unchecked. The kept/removed split is the research author's classification, not an Outlook test; the language properties changed a font on Chinese text when removed carelessly. Label: "Not tested in Outlook for Windows (classic)" (W-S41). |
| `copy-residue` | on | Drop exactly these declarations wherever they occur: `font-variant-ligatures:normal`, `font-variant-caps:normal`, `orphans:2`, `widows:2`, `-webkit-text-stroke-width:0px`, `text-decoration-thickness:initial`, `text-decoration-style:initial`, `text-decoration-color:initial`. | about 230 of the roughly 330 characters a browser adds to a copied block (measured, `client-rules.md` section 8) | `font-variant-caps:normal` can override an inherited small-caps; the look check records `font-variant-caps` and rejects the step then. Worded "normally has no effect" (W-S42). |
| `colours` | on | `rgb(r, g, b)`, `rgb(r g b)` and `rgba(r, g, b, 1)` with integer parts become `#rrggbb`. | 5 to 9 characters each; also clears L7 for the `rgb` forms | None found: same colour (control 4 of experiment 9 passes). |
| `whitespace` | on | In text nodes outside `pre`: runs of spaces, tabs and line breaks become one space (U+00A0 is never touched). A text node that is then exactly one space is removed **only** when it is the first or last child of a block element or sits next to a block element (`table thead tbody tfoot tr td th caption div p h1`-`h6` `ul ol li blockquote center hr br`). A space between two inline elements is never removed. **Skipped** for text under an element whose inline style sets `white-space` to anything but `normal` or `nowrap`, or holds `mso-spacerun`; and the whole step is not applicable when a kept style rule sets `white-space` to anything but `normal` or `nowrap` (Apple Mail and Gmail pastes carry `pre-wrap`). | a few percent | This is the step that glued two words together in the research's first attempt. The rule above is the corrected one, and both layers of the look check catch the failure (experiments 5 and 9). |
| `spans` | on | Unwrap `span` and `font` elements that have no attributes; merge two adjacent sibling `span`s with identical attributes and nothing between them. Repeat until nothing changes. | not measured separately | Sub-pixel text differences in 2 of 7 research files, invisible; boxes unchanged (control 2 of experiment 9 passes). |
| `classes` | on | Remove a `class` attribute when no kept style rule's selector contains any of its names as `.name` (all classes when there is no style block). | HubSpot outputs: 650 to 1,271 bytes, 11% to 22% of the file (measured on real outputs) | None found: such classes select nothing. |
| `images` | on, for pictures whose bytes the page has | 5.4 for each such picture that is not animated (an animated one is skipped and reported, W-S66). **Displayed size**: for a `data:` picture its box in the baseline snapshot of the look check; else integer pixel `width` and `height` attributes; with percent values, a missing value or values that disagree with the style the picture is not resized, only re-encoded at its own size (not applicable above the output limits), and the step says so (W-S69). **Scale**: 2 for `http(s)` pictures; for pictures that travel inside the email (`data:`, `cid:`, relative) the visible choice `shrink_scale`: "Sharp on all screens" (2, the default) or "Smallest" (1), with the note that Apple Mail can show a picture inside an email at its full pixel size (W-S65). **Type**: a `data:` picture may change type and the type inside the URI is rewritten; every other picture keeps its type (`keepMime`), because it goes back under its old name or address and mail apps set the type from the name. A `data:` source is replaced by the new `data:` URI (`replaceImage`); any other picture becomes a download. A picture whose new file is not smaller is left as it is. Tick boxes: `opt_few_colours` (64 colours, off), `opt_flatten` (put it on white, off). | the largest by far: 2,136,458 to 5,387 bytes for a photo-like test picture, 27,868 to about 3,900 for a logo (measured) | Colour reduction and JPEG change pixels: the page shows each picture before and after, side by side. The look check sees boxes, not pixels. |

Not offered in version 1 (section 10): moving style rules onto elements, writing picture attributes, removing the
remaining `mso-` settings, removing tracking pictures, freezing an animation, unwrapping tracking redirects,
shortening a disclaimer, removing icons, trimming transparent margins, turning `data:` pictures into links
automatically (the visitor can host the downloaded file and type its address in BUILD).

**The look check, exactly.** Two layers. The reference for layer 2 is `SIG/scripts/final/look2.mjs`.

*Layer 1, pure (in the bundle, lane 2a; runs in Node tests and in the browser)*: `sameContent(a, b)` compares
- `textOf(tree)`: every text node with runs of `[ \t\r\n\f]` made one space (**U+00A0 is not folded**: it is a
  visible space that does not collapse, and its count must be equal on both sides); `\n` at the start and end of
  every block element and at `br`; U+FFFC for each `img`; then each line trimmed, inner space runs made one space,
  empty lines dropped. (Collapse the text nodes **before** inserting the block markers: the first prototype mixed
  up source line breaks with block breaks and raised false alarms.)
- `linksOf(tree)`: the `href` values in order.
- `imageRefs(tree)`: for each `img`, its source kind and its `width`/`height` attributes; the count must match.

*Layer 2, rendered (`signature-look.js`, lane 2b, browser only)*: both HTML strings (preview form) are put into two
hidden sandboxed `srcdoc` frames, `lookFrameWidthPx` 600 wide, placed off screen with `visibility:hidden` (not
`display:none`, which has no layout), root `overflow:hidden`. After `load`, `snapshot(doc)` reads:
- `text`: `body.innerText` with runs of `[ \t\r\n\f]` made one space, trimmed;
- `runs`: for each visible text node (skipped when it is only white space or its parent is not displayed), a key
  made of: the index of its leaf block; the parent's computed `color`, `font-family`, `font-size`, `font-weight`,
  `font-style`, `font-variant-caps`; the union of `text-decoration-line` from the parent up to that block; the
  first non-transparent `background-color` from the parent up to `body`; and the block's `text-align`. Adjacent
  text nodes with the same key are merged;
- `starts`: the left and top of the first client rectangle of each run's first text node (through a `Range`);
- `blocks`: for every `td th p li div h1`-`h6` `blockquote pre` that contains no other such element, its tag and
  `getBoundingClientRect()` rounded to whole pixels;
- `images`: the rounded rectangle of every `img`;
- `boxes`: every element with a non-transparent background or a border width above 0: its tag, rectangle,
  background colour, and the four border widths, styles and colours;
- `size`: `body.scrollWidth` and `scrollHeight`.

`compare(a, b, lookTolerancePx)` (pure, tolerance 1 px) reports: `text` (with the first place that differs),
`style` (runs differ), `text-position` (how many runs moved, by how much at most), `image-count`, `image-box`,
`block-count`, `block-box`, `box-count`, `box`, `size`. Any entry fails the check. If a frame does not load or the
snapshot throws within `lookTimeoutMs` 5,000, the step is **not applied** (reason `look-unavailable`, W-S50b): no step is
ever applied unchecked in a browser. (In Node tests, where there are no frames, `renderSnapshot` is `null` and only
layer 1 runs.)

Measured (experiment 9, Chromium 157 under the site's policy, `browser-results.json` key `look`). The draft's
check compared only block rectangles, picture rectangles and the style of each text node's direct parent, and the
critic showed six changes passing it. The check above catches all of them and three more: a filled cell losing its
background, white text left on white (`style`, `box-count`); a link whose text sits in a span losing its underline
(`style`); 20 px of padding lost in a fixed-width cell (`text-position`, `block-box`); a run of non-breaking spaces
collapsed (`text`, `style`); the divider border changing colour (`box`); `text-align:center` lost in a fixed-width
cell (`style`); a row background from a style rule lost (`style`, `box-count`); glued words (`text`, `block-box`
4 px); `white-space:pre-wrap` text collapsed (`block-box` 15 px, `size`). Four controls report no difference: the
same document twice, empty wrappers removed, `width` and `height` equal to the drawn size written on a `data:`
picture, `rgb()` written as hex. From experiment 5: a one-digit colour change is caught (`style`), a 4 px padding
change is caught (`block-box`), and a real Word file (w1, 47,407 bytes) and the hand-made Outlook fixture,
cleaned, compared equal to the research clean-up.

What it can catch: lost, added or merged words; changed link targets; lost pictures; changed text colour, font,
size, weight, small caps, underline, alignment or background; changed borders and fills; blocks, text or pictures
that moved or changed size by 2 px or more; in the browser the visitor is using.
What it cannot catch: anything only Word's engine (Outlook classic) or a mail app's own clean-up does differently,
which includes every `mso-` property; changes inside a picture's pixels; changes smaller than 2 px; **anything the
clean-up itself did to the original**. The page says this next to the result (W-S55), and never says "identical"
or "safe for Outlook".

### 5.6 Output of SHRINK

1. The result headline (W-S61): the size of what was pasted or opened, the size of the result, the difference.
   These are facts about the file and its characters.
2. Per email, **only as far as the evidence goes**:
   - when the input holds no hidden Office data (`hiddenBytes` is 0): "Added to each email, before: about ...
     After: about ..." (W-S62), both from `measure`;
   - when it does: **no "before" figure.** "Added to each email after cleaning: about {after}. We give no before
     figure ..." with the reason (W-S62b). No yearly figure is ever computed from the hidden data;
   - when pictures that travel inside the email were made smaller: "Pictures inside each email: about {before}
     before, about {after} after" (W-S64), which is `b64wire + P` on the two files and does not depend on the
     hidden data;
   - pictures that may stay links carry both cases as in 4.1, and W-M17 where a saving would be expected.
3. The meter (section 4) for the result, with its own yearly inputs (`shrink_emails_per_day`,
   `shrink_days_per_year`, `shrink_mailbox_gb`). There is no "yearly saving" line.
4. Two previews side by side, labelled "After the clean-up" and "After the steps you ticked" (W-S63). The untouched
   input is never drawn.
5. The list of steps with what each saved in characters, and what was not applied and why (W-S57 to W-S59, W-S50,
   W-S51).
6. The same actions as BUILD, on the result: copy the signature, copy the HTML, copy plain text (`textOf`),
   download `.htm`, download each smaller picture. When the output still refers to pictures by `cid:` or a
   relative path, "Copy the signature" is replaced by the note that this signature belongs in a file next to its
   pictures (W-S60), and the download is the main button. Under the actions: this page adds nothing of ours, and
   what the signature already had stays (W-A7b); BUILD's sentence W-A7 is not shown here.

---

## 6. Page layout and accessibility

File `site/pages/tools/email-signature-generator.html`, stylesheet `site/public/assets/css/signature.css` (layout
only, site tokens only), both lane 3. The page follows the house skeleton (`codebase-map.md` 1.4):
`<main class="tool">`, `section.section.page-top.tool-top`, "About the tool" with the two columns "What it does" /
"What it does not do", the FAQ section, the call-to-action band. No `style=` attribute, no inline script, no
`<iframe>` and no literal `[[` in the page source other than tokens; sample markup is built by the script. No HTML
comment that contains `feature:` (the build stops on a stray marker: `scripts/build-site.ts:470-505`).

### 6.1 Existing components used

| Part | Existing classes |
|---|---|
| Head | `.section-head`, `.eyebrow` ("Free tool"), `h1`, lead `<p>` with the privacy sentence in `<strong>`, then the one-line explanation of "HTML" (W-P10) |
| BUILD / SHRINK switch | `<div class="tabs" role="tablist">` with two `<button type="button" class="tab" role="tab" aria-selected aria-controls>`; panels `role="tabpanel"` (the classes exist at `site.css:581-600`; this is their first use on a tool page) |
| BUILD form | `<form class="card card-pop sig-form" id="sig-form" method="dialog" autocomplete="off" novalidate>`; groups as `<fieldset class="pdf-group"><legend>`; rows `.pdf-grid`, `.field`, `.label`, `.input`, `.select`, `.textarea.textarea-short`, `.hint`, `.field-error`, `aria-invalid`; "Fill in an example" (`btn btn-secondary btn-sm`) and "Clear the form" (`btn btn-ghost btn-sm`) in `.pdf-form-head` |
| Choices | `.segmented` for layout, size, social style, call-to-action style, picture delivery, preview background; `.check` for tick boxes; `.select` for the mail app |
| Picture picker | `.drop-zone`, `.drop-label`, `.drop-title`, `.btn.btn-secondary`, `.hint`; result row `.file-item` with `.file-thumb`, `.file-meta`, `.file-name`, `.file-detail`, `.file-buttons` |
| Preview | new layout class `.sig-preview` (the white or dark "paper" box that holds the frame) and `.pv-approx` for the "Approximate preview" tag; caption `.hint` (`#sig-preview-note`) |
| Meter | `<progress class="meter">` with `.meter-warn` / `.meter-danger`; `<dl class="facts">`; `<ul class="checklist">` with `.cl-item.cl-pass|cl-warn|cl-fail`, `.cl-title`, `.cl-detail`, `.cl-fix`; `.badge.badge-ok|badge-warn|badge-danger` for the band word |
| Picture steps | `<div class="alert alert-info" id="sig-steps" hidden>` holding an `<ol class="prose">` with the three steps (W-A13) and a second download button |
| Actions | `<div class="cluster sig-actions">` of `.btn.btn-primary` (copy the signature) and `.btn.btn-secondary` (copy HTML, copy plain text, download); status line `.hint`; errors `.alert.alert-danger` with `role="alert" tabindex="-1" hidden` |
| HTML source | `<details>` with `.code-block` and `<pre><code>` (text set with `textContent`) |
| Install guide | `.tool-block`, `.tool-block-head`, `<ol class="prose">` filled by the script from `signature-guides.js` |
| SHRINK input | `<form id="sig-shrink-form" method="dialog" autocomplete="off" novalidate>`; `.textarea.code-input`, the drop zone, `.alert.alert-info` for notices |
| SHRINK report | `.tool-results`, `.tool-block`, `.tool-split`, `.facts`, `.checklist`, `.file-list` |
| Below the tool | `.tool-about`, `.tool-columns`, `.prose`; `.faq-grid`, `.faq`, `<details class="faq-item">`; `.cta-band`, `.cta` |
| No JavaScript | `<noscript><p class="alert alert-warn">` (W-P8) |

**The forms cannot send anything.** Both forms are written `method="dialog"` with no `action`; **every `<button>`
on the page has `type="button"`**; and `signature.js` begins by adding
`addEventListener('submit', (event) => event.preventDefault())` to both forms (the house pattern,
`chart-maker.js:518`). Reason: the site's policy allows `form-action 'self'`, a `<button>` without a type is a
submit button, and Enter in a text box submits a plain form. Measured (experiment 8): a plain form with a name and
an email field, Enter pressed, sent `GET /f-plain?name=Secret+Name&email=a%40example.com` with JavaScript on and
with JavaScript off; the same form with `method="dialog"` sent nothing in both cases. So even before the script
has attached, or with JavaScript off, nothing typed can reach our server or the page-view statistics.

The page stylesheet may add only: `.sig-form` (the two-column grid with the right column sticky, the same few
rules as `.chart-form`, which belongs to another feature's stylesheet and cannot be relied on), `.sig-side` (the
sticky column), `.sig-preview` and `.sig-preview-frame` (box, `overflow-x:auto`, the frame at 100% width with no
border), `.sig-swatches` (a row of colour radios), `.sig-compare` (two columns for the two previews),
`.sig-actions` (under 30rem the buttons take the full width; `.btn-block` cannot be used for this because it is
unconditional, `site.css:451`). Colours, type, radius and spacing only through the tokens of `site.css`
(`--surface`, `--paper-2`, `--line`, `--radius`, `--space-*`, `--text-*`). The preview paper is the one place with
literal `#ffffff` and `#121212`: it stands for a mail window, not for the site.

### 6.2 Desktop (60rem and wider)

Two columns inside the card. Left, the fieldsets in this order: **Mail app** (first, because it decides the picture
choices and the steps); Your details (name, title, company, extra line); Contact (phone with its label, mobile
with its label, email, website, address, map link); Picture (drop zone, result, width, alt text, delivery choice
with its explanation); Social links (with the running total next to the style choice); Button or link line;
Disclaimer or legal details; Look (layout, font, size, colours). Right, sticky (`top: var(--space-5)`): the
preview with its background switch and caption; the meter; the picture steps box (only with delivery `mailapp` and
a picture); the copy and download buttons; the status line. Under the card, full width: the install guide for the
chosen mail app, then the HTML source and the plain-text version in two `<details>`.

SHRINK panel: the input card on top (textarea, file picker); then the report (`.tool-split`: bytes and what the
clean-up removed on the left, pictures on the right; findings under both); the steps as a `<fieldset>` of tick
boxes, each with its explanation, under the sentence that says what is checked and what is not (W-S40); then
`.sig-compare` with the two previews; the result lines and the meter; then the actions.

### 6.3 Phone (375 px)

One column in source order. In BUILD the source order is: Mail app, Your details, **then the preview, the meter,
the steps box and the buttons**, then the remaining fieldsets (as the chart maker does it: the preview comes right
after the first fields; on wide screens the grid moves it to the right column). `.pdf-grid` already collapses to
one column. The preview box scrolls sideways if a signature is wider than the screen (the `divider` layout
measured 351 px wide in a 375 px frame, 356 px with nine names in boxes). Buttons wrap and take the full width
(`.sig-actions` under 30rem). `.sig-compare` stacks. Checks to record: no sideways scrolling of the page at 320,
375 and 390 px; every control at least 2.5rem high.

### 6.4 Accessibility

- Every input has a visible `<label>`; hints and errors are tied with `aria-describedby`; an invalid field gets
  `aria-invalid="true"` and its message in a `.field-error`. Errors appear on `blur` and on change, not on every key.
- Groups are `<fieldset>` with `<legend>`; each `.segmented` group has a legend.
- Tabs follow the ARIA tabs pattern: arrow keys move between the two tabs, `Home`/`End`, `tabindex` roving,
  `aria-selected`, `aria-controls`; the panels are `role="tabpanel"` with `aria-labelledby`.
- The preview frame has a `title` (W-P3) and `tabindex="-1"`; links inside the preview string carry
  `tabindex="-1"` so the keyboard does not enter a frame where nothing can be done. The same content is reachable
  as text in the "Plain-text version" `<details>`.
- The meter's numbers are ordinary text. One `<p class="visually-hidden" id="sig-status" role="status"
  aria-live="polite">` announces the headline, at most once every 2 seconds and only when the band or the rounded
  KB figure changed. Copy results, and a picture choice that the page switched because the mail app changed
  (W-B79), are announced there too.
- Bands are never colour alone: each has its word ("Good", "Getting heavy", "Heavy") and the checklist icon.
- Social links in the signature are full words in both styles ("LinkedIn", not two letters), so a screen reader
  in the reader's mail app says the network's name.
- The picture step asks for alt text with a visible field and a hint that explains it (W-B38). The field is
  prefilled with the company name when the visitor has typed one, otherwise with the name.
- Colour pickers have a text box for the hex value beside the native colour input; the swatch radios have text
  labels.
- Focus is never moved on input. After a successful copy the focus stays on the button; after an error the alert
  gets the focus (house pattern).
- Contrast of the page itself comes from the existing tokens. The preview's own colours are the signature's.
- Everything works with the keyboard: file pickers are real `<input type="file">` behind their labels; the drop
  zone is an extra, not the only way; paste works in a real textarea.
- `#sig-copy-anchor` is `<span class="visually-hidden" id="sig-copy-anchor" aria-hidden="true">` with one word of
  text, never the `hidden` attribute: an element that is not displayed cannot be selected, and the selection is
  the precaution for browsers that copy only with one.

---

## 7. Files, steps and lanes

Paths are relative to `/home/user/My-Coding-Projects/linktocard`.

### 7.1 Order of work and who owns what

```
step 0  SCAFFOLD   alone, first. One commit. The whole Node suite is green on it with stub modules.
pair A  LANE 1 (core library)        and  LANE 2a (HTML bundle)            in parallel
pair B  LANE 2b (pictures, look)     and  LANE 3 (the page)                in parallel, after pair A is merged
step 5  FINISH     alone, last: README, GO-LIVE section, the proposal file, cross-lane tests, the recorded browser run
```

Why a scaffold first: until the two bundles and the page exist, every test that builds the staging site fails (the
"bundle is missing" guard stops the build, `scripts/build-site.ts:1693-1695`; a tile is printed only when its page
is built), and in one shared checkout a half-written file of any lane breaks the others (`typecheck` covers
`site/**/*.ts`, the Safari scan covers every page script, `client-pdf-pages.test.ts:79` builds every bundle). The
critic applied the scaffold in a scratch copy with stub files: 12 tests failed before the pinned edits, 4 after the
draft's list, and the suite was green (57 files, 1,594 tests) with the complete list of 7.6
(`SIG/critique-codebase-and-security/node-run4.txt`, `pinned-tests-green.diff`).

Each lane works in its own git worktree made from the scaffold commit (pair B: from the commit that holds pair A)
and **overwrites only its own files**. Merge order: 1, 2a, then 2b, 3. After each merge the integrator runs
`npm run typecheck && npm test`. No lane deploys; nobody pushes or deploys to staging before the finishing step is
reviewed.

| Step or lane | Files it creates or overwrites | Files it edits | Tests and fixtures it owns |
|---|---|---|---|
| **0 Scaffold** | `scripts/signature-site-tokens.ts`; **stubs** (7.4) of every file in the rows below except tests and fixtures | `src/config.ts`, `scripts/build-site.ts`, `scripts/build-browser-bundles.mts`, `site/tools.catalog.ts`, `site/pages/tools.html`, `package.json`, `package-lock.json`, the pinned tests of 7.6 | `tests/node/signature-site.test.ts` |
| **1 Core** | `site/public/assets/js/signature-core.js`, `signature-meter.js`, `signature-lint.js` | none | `tests/node/signature-core.test.ts`, `signature-meter.test.ts`, `signature-lint.test.ts`; fixtures `tests/node/fixtures/signature/core/` |
| **2a HTML** | `site/src-browser/signature-html.ts` | none | `tests/node/signature-html.test.ts`; fixtures `tests/node/fixtures/signature/html/` |
| **2b Pictures and look** | `site/src-browser/signature-png.ts`, `site/public/assets/js/signature-images.js`, `signature-look.js`, `signature-shrink.js` | none | `tests/node/signature-images.test.ts`, `signature-look.test.ts`, `signature-shrink.test.ts`; fixtures `tests/node/fixtures/signature/images/` |
| **3 Page** | `site/pages/tools/email-signature-generator.html`, `site/public/assets/css/signature.css`, `site/public/assets/js/signature.js`, `signature-clipboard.js`, `signature-guides.js`, `signature-messages.js` | none | `tests/node/signature-page.test.ts` |
| **5 Finish** | `docs/proposals/2026-12-email-signature-tool.md` | `README.md`, `GO-LIVE.md` | `tests/node/signature-invariants.test.ts` |

`tests/node/page-scripts-safari15.test.ts` scans every new page script by itself; nobody edits it, and nobody
edits `tests/node/helpers/fake-dom.ts` (7.5). Not touched by anyone in version 1: `src/` routes, `wrangler.toml`,
migrations, `openapi.yaml`, `scripts/smoke.mjs`, `scripts/check-deploy.mjs`, `site/public/_headers`,
`site/tool-icons.ts`, the legal pages, the footer, the pricing page.

**Rules for every page script (lanes 1, 2b, 3).** Plain ES modules, relative imports, no npm import; exports for
the pure parts and no top-level use of `document`, `window` or `navigator`. None of the names in `LATER_METHODS`
of `tests/node/page-scripts-safari15.test.ts:49-68`: `.at(`, `.showModal(` unguarded, `crypto.randomUUID(`,
`BroadcastChannel`, `.requestSubmit(`, `AbortSignal.timeout(`, `AbortSignal.any(`, `.with(`, `CompressionStream`,
`DecompressionStream`, `URL.canParse(`, `structuredClone(`, `Object.hasOwn(`, `.findLast(`, `.findLastIndex(`,
`.toSorted(`, `.toReversed(`, `.toSpliced(`, `.isWellFormed(`, `.toWellFormed(`, `Array.fromAsync(`,
`Object.groupBy(`, `Map.groupBy(`, `Promise.withResolvers(`; no regex lookbehind, no regex `v` flag, no class
static block. **The scan reads string literals too, so wording strings count** (a sentence may not contain
"`.at(`"). The privacy scan (`signature-page.test.ts`, the house patterns of `client-pdf.test.ts:569-571` and
more) forbids in every signature page script: `fetch(`, `XMLHttpRequest`, `sendBeacon`, `WebSocket`,
`EventSource`, `.submit(`, `requestSubmit`, `postMessage`, `importScripts`, `RTCPeerConnection`, `window.open`,
`location.assign(`, `location.replace(`, `location.href =`, `new Image(`, `localStorage`, `sessionStorage`,
`indexedDB`, `document.cookie`, `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `DOMParser`,
`createContextualFragment`, `eval(`, `new Function`; `navigator.` only as `navigator.clipboard`; `srcdoc` only in
`signature-look.js`. **Build traps:** no comment line that starts `// feature:` in a page script (the build reads
it as a feature marker and stops on a stray one, `scripts/build-site.ts:470-505`). The bundle sources obey the
same lists except that they are TypeScript; lookbehind is forbidden there too (bundles are not scanned).

### 7.2 Lane 1 interfaces

`limits` is always the parsed `SIGNATURE` object (7.4).

```js
// site/public/assets/js/signature-core.js
export const TEMPLATES = ['side', 'stacked', 'divider', 'bar', 'compact'];
export const MAIL_APPS = ['any', 'gmail', 'outlook-classic', 'outlook-new', 'outlook-mac', 'apple-mail', 'iphone', 'thunderbird'];
export const FONTS;            // { arial: 'Arial,Helvetica,sans-serif', ... }  the six of 3.4
export const SIZES;            // { small: [12, 16], medium: [13, 18], large: [14, 20] }
export const ACCENTS;          // [{ id: 'blue', hex: '#2563eb' }, teal, green, amber, orange, violet]
export const SOCIAL_NETWORKS;  // [{ id: 'linkedin', name: 'LinkedIn', hosts: ['linkedin.com'] }, x, facebook, instagram, youtube, github, tiktok, whatsapp]  (3.1)
export const BOXES_PER_ROW = 3;
export const PICTURE_MARKER = '[Put your picture here]';   // must equal wording W-B41 (lane 3 tests it)
export const DEFAULT_OPTIONS;  // { template: 'side', font: 'arial', size: 'medium', accent: '#2563eb', text: '#666666', muted: '#767676', socialStyle: 'text' }
export const EXAMPLE_FIELDS;   // fictional: Alex Example, Sales Manager, Example Co, +1 555 0100, alex@example.com, example.com
export function cleanText(value, max, multiline = false);            // -> string
export function escapeText(s); export function escapeAttr(s);        // -> string
export function withScheme(value);                                   // -> string
export function safeUrl(value, options = { https: false }, limits);  // -> string | null
export function emailAddress(value, limits);                         // -> { text, href } | null
export function telHref(value, limits);                              // -> string | null
export function websiteLabel(href);                                  // -> string
export function socialHostOk(id, href);                              // -> boolean
export function deliveryChoices(mailApp, limits);
  // -> { offered: Array<'mailapp' | 'hosted' | 'inline'>, fallback: 'mailapp' | 'inline' | 'hosted',
  //      scale2Offered: boolean, copyRendered: boolean }
  // offered: 'hosted' always; 'mailapp' when mailApp is in limits.mailAppPictureApps; 'inline' when it is in
  // limits.inlinePictureApps. fallback: 'mailapp' when offered, else 'inline', else 'hosted'.
  // scale2Offered: false for 'outlook-classic'. copyRendered: false for mail apps in inlinePictureApps.
export function pictureKind(delivery, mailApp, limits);              // -> 'embedded' | 'linked' | 'either'   (table in 4.1)
export function normalizeFields(fields, limits);
  // fields: the raw strings of the form, keyed by the name attributes of 3.1, plus
  //   image: null | { delivery: 'hosted' | 'mailapp' | 'inline', url: string, dataUri: string, width: number, height: number, alt: string }
  // -> { data: SigData, options: SigOptions,
  //      errors: Array<{ field: string, code: 'required' | 'too-long' | 'bad-url' | 'needs-https' | 'bad-email' | 'bad-colour' | 'needs-both' | 'wrong-network' }>,
  //      notes:  Array<{ field: string, code: 'phone-not-linked' | 'image-address-type' }> }
  // SigData: { name, title, company, extra,
  //   phone: null | { label, text, href: string | null }, mobile: same,
  //   email: null | { text, href }, website: null | { href, label }, address, mapUrl: string | null,
  //   social: Array<{ id, name, href }>, cta: null | { text, href, style: 'link' | 'button' }, disclaimer,
  //   image: null | { src: string | null, width, height, alt, linkHref: string | null } }      src null = the marker
  // SigOptions: the shape of DEFAULT_OPTIONS, every value validated (an unknown id falls back to the default)
export function buildSignature(data, options);          // -> string, the HTML fragment of 3.3; '' when data.name is ''
export function buildPreview(data, options, previewSrc); // -> string (3.7): hrefs '#', no target, tabindex="-1", img src = previewSrc
                                                         //    when it matches /^blob:/ or /^data:image\/(png|jpeg);base64,/, else the marker; '' without a name
export function buildPlainText(data);              // -> string
export function htmDocument(fragment);             // -> string
export function contrastRatio(hexA, hexB);         // -> number, WCAG formula
export function colourChecks(options, limits);     // -> Array<{ role: 'text' | 'muted' | 'accent', hex, onLight, onDark, ok }>

// site/public/assets/js/signature-meter.js
export function utf8Bytes(s);                      // -> number
export function qpBytes(s);                        // -> number (4.1)
export function base64WireBytes(n);                // -> number, b64wire of 4.1
export function dataUriBytes(uri);                 // -> number | null   decoded byte count of a base64 data: URI (white space ignored)
export function meterKind(sourceKind);             // SHRINK: 'data' | 'cid' | 'relative' -> 'embedded'; 'remote' -> 'either'   (table in 4.1)
export function measure(input, limits);
  // input: { html: string, text: string, dataUris: string[], hiddenBytes: number,
  //          images: Array<{ bytes: number | null, kind: 'embedded' | 'linked' | 'either' }> }
  // -> { chars, htmlBytes, textBytes, htmlWire, textWire, imageBytes, unmeasuredImages, picturesInside, picturesMaybe,
  //      minPerEmail: number | null, maxPerEmail: number | null,      both null when hiddenBytes > 0
  //      mode: 'none' | 'linked' | 'embedded' | 'either', comparable: boolean }
export function perYear(perEmailBytes, emailsPerDay, daysPerYear, limits);   // -> number | null (null unless all are numbers inside the limits)
export function shareOfMailbox(bytes, mailboxGb, limits);                    // -> number | null (a fraction)
export function band(value, good, heavy);          // -> 'good' | 'warn' | 'heavy'
export function budget(measurement, extra, limits);
  // extra: { widthPx: number | null, perImageBytes: Array<number | null> }
  // -> Array<{ id: 'html' | 'image' | 'images' | 'per-email' | 'width', index: number | null, value: number | null, band: 'good' | 'warn' | 'heavy' | null }>
  //    only the rows that apply (4.3, 4.5); value and band null for a picture that is not measured
export function formatBytes(n); export function formatCount(n); export function formatPercent(fraction);   // -> string

// site/public/assets/js/signature-lint.js
export const RULES;            // 16 entries: [{ id: 'L4', severity: 'error' | 'warn' | 'info', fix: string | null }, ...]  the table of 5.3
export function lint(model, measurement, limits);
  // model: SigModel (7.3), completed by analyse(); measurement: the result of measure()
  // -> Array<{ rule: string, severity, count: number, sample: string | null, fix: string | null }>
```

### 7.3 Lanes 2a and 2b interfaces

```ts
// LANE 2a   site/src-browser/signature-html.ts  ->  site/public/assets/js/vendor/signature-html.js  (no DOM, no network)
// first statement: the Object.hasOwn guard of 5.2.   import type { SIGNATURE } from '../../src/config';
export type SigLimits = typeof SIGNATURE;
export type SNode = { t: 'text'; data: string } | { t: 'el'; name: string; attrs: Array<[string, string]>; children: SNode[] };
export interface SanitizeReport {           // dropped, unwrapped, renamed, atRules are made with Object.create(null)
  comments: number; officeComments: number;
  dropped: Record<string, number>; unwrapped: Record<string, number>; renamed: Record<string, number>;
  attrsDropped: number; styleDropped: number; backgroundsDropped: number;
  styleBlocks: number; atRules: Record<string, number>; rulesDropped: number;
  linksDropped: Array<{ text: string; scheme: string }>;
  imagesRemoved: Array<{ reason: 'file' | 'blob' | 'scheme' | 'bad-data' | 'unsafe-type' | 'no-src'; alt: string; name: string;
                         type: string; width: number | null; height: number | null }>;   // type: 'svg', 'webp', ... or ''
  lostText: string[]; lostTextTotal: number; inserted: string[];
}
export interface Sanitized { tree: SNode[]; css: string; report: SanitizeReport }
export interface SigImage {
  el: number; kind: 'data' | 'remote' | 'cid' | 'relative'; src: string; host: string | null; extension: string | null;
  mime: string | null; dataChars: number;                       // mime and dataChars: from the URI, data: pictures only
  widthAttr: number | null; heightAttr: number | null;          // integer pixel attributes, else null
  styleWidth: number | null; styleHeight: number | null;        // integer px in the inline style, else null
  alt: string | null; linked: boolean; hiddenByStyle: boolean;
  bytes: number | null; pixelWidth: number | null; pixelHeight: number | null; frames: number | null;   // null from inspect(); analyse() fills them
}
export interface SigModel {
  elements: Array<{ i: number; parent: number; tag: string; attrs: Record<string, string>; style: Array<[string, string]>; hasText: boolean }>;
  images: SigImage[]; links: string[]; text: string; chars: number; dataUris: string[];
  hasStyleBlock: boolean; styleRules: number;
  savings: { copyResidueChars: number; editorCssChars: number; whitespaceChars: number; emptyWrappers: number; rgbColours: number };
  report: SanitizeReport;
}
export type WeightId = 'office' | 'comments' | 'style-blocks' | 'inline-styles' | 'data-images' | 'attributes'
  | 'removed-elements' | 'whitespace' | 'text' | 'markup';
export type ReduceOption = 'editor-css' | 'copy-residue' | 'colours' | 'whitespace' | 'spans' | 'classes';
export const REDUCE_ORDER: readonly ['editor-css', 'copy-residue', 'colours', 'whitespace', 'spans', 'classes', 'images'];
export function decodeHtmlBytes(bytes: Uint8Array): string | null;   // charset rule of 5.1; null when the file is not text
                                                                     // (no UTF-16 byte-order mark and a NUL byte in the first 1,024 bytes)
export function looksLikeHtmlSource(plain: string): boolean;         // the regex of 5.1
export function shape(html: string): { maxDepth: number; elements: number };   // Tokenizer pre-pass of 5.2
export function sanitize(html: string, limits: SigLimits, options?: { pictureMarker?: string }): Sanitized;
  // throws an Error whose .code is 'too-complex' above limits.maxDepth or limits.maxElements (before and after parsing)
export function serialize(s: Sanitized, options?: { preview?: boolean; placeholderImages?: number[] }): string;
export function inspect(s: Sanitized, limits: SigLimits): SigModel;
export function weigh(html: string, limits: SigLimits): Array<{ id: WeightId; bytes: number }>;   // all ten rows, sums to the UTF-8 bytes of html
export function readableText(html: string): string;   // the raw input's readable text, for the loss invariant (5.2)
export function reduce(s: Sanitized, option: ReduceOption): { result: Sanitized; changed: number; applicable: boolean };   // never mutates s
export function replaceImage(s: Sanitized, imageIndex: number, change: { src: string }): Sanitized;   // imageIndex: position in SigModel.images
export function textOf(tree: SNode[]): string; export function linksOf(tree: SNode[]): string[];
export function imageRefs(tree: SNode[]): Array<{ kind: string; width: string | null; height: string | null }>;
export function sameContent(a: Sanitized, b: Sanitized): Array<{ kind: 'text' | 'links' | 'images'; detail: string }>;

// LANE 2b   site/src-browser/signature-png.ts  ->  site/public/assets/js/vendor/signature-png.js
export function encodePng(rgba: ArrayBuffer, width: number, height: number, colours: number): ArrayBuffer;   // colours 0 = all
```

```js
// LANE 2b   site/public/assets/js/signature-images.js
export const PNG_ENGINE_URL = './vendor/signature-png.js';
export function sniffImage(bytes);               // -> { mime, width, height, frames, orientation, hasExif } | null     pure
export function planImage(input, limits);        // input { naturalWidth, naturalHeight, displayWidth, displayHeight: number | null, scale: 1 | 2 }
                                                 // -> { displayWidth, displayHeight, pixelWidth, pixelHeight, resized, tooLarge }   pure
export function analysePixels(rgba, limit);      // -> { hasAlpha, distinctColours }                                    pure
export function chooseCandidates(facts, options, limits);   // facts { hasAlpha, distinctColours, originalMime }, options { fewColours, flatten, keepMime }
                                                 // -> Array<{ type: 'png' | 'jpeg', colours: number, flatten: boolean }>  (5.4 step 6; [] = do not re-encode)   pure
export function mayKeepOriginal(sniffed);        // -> boolean (5.4 step 8: JPEG with orientation 1, or PNG without eXIf)   pure
export function stripJpegMetadata(bytes, options);   // options { keepProfile: boolean } -> Uint8Array | null             pure
export function stripPngMetadata(bytes);         // -> Uint8Array | null                                                 pure
export function dataUriToBytes(uri);             // -> { mime, bytes } | null (white space ignored, prefix case ignored)  pure
export function bytesToDataUri(bytes, mime);     // -> string                                                            pure
export async function optimiseImage(bytes, options, limits);
  // options: { displayWidth: number | null, displayHeight: number | null, scale: 1 | 2, fewColours: boolean, flatten: boolean,
  //            firstFrameOnly: boolean, keepMime: boolean }     displayWidth null = the picture's own size, no resize
  // -> the result object of 5.4 step 9
  // rejects with an Error whose .code is 'not-image' | 'too-large' | 'too-many-pixels' | 'output-too-large' | 'decode-failed' | 'encode-failed'

// LANE 2b   site/public/assets/js/signature-look.js
export function previewDocument(previewHtml, background, snapshotMode = false);   // -> the srcdoc string of 5.2            pure
export function compare(a, b, tolerancePx);                     // -> Diff[] of 5.5                                         pure
export function snapshot(doc);                                  // -> Snapshot                                              needs a rendered document
export function mountPreview(container, srcdoc, title);         // makes the sandboxed frame (sandbox set before srcdoc, before it is attached),
                                                                // replaces the container's children with it, returns the frame element
export function frameContentSize(frame);                        // -> { width, height } read from the frame's document
export async function renderSnapshot(previewHtml, widthPx, timeoutMs);   // hidden sandboxed frame, waits for load, snapshots, removes it; rejects on timeout
  // Snapshot: { text: string, runs: Array<[string, string]>, starts: Array<[number, number]>,
  //             blocks: Array<[string, number, number, number, number]>, images: Array<[number, number, number, number]>,
  //             boxes: Array<[string, [number, number, number, number], string, string]>, size: [number, number] }
  // Diff: { kind: 'text' | 'style' | 'text-position' | 'image-count' | 'image-box' | 'block-count' | 'block-box' | 'box-count' | 'box' | 'size', ... }

// LANE 2b   site/public/assets/js/signature-shrink.js
export const HTML_ENGINE_URL = './vendor/signature-html.js';
export function loadEngine();                                   // dynamic import, once
export async function analyse(html, deps);
  // deps: { engine, limits, pictureMarker, files: Record<number, { bytes: Uint8Array, name: string }> }
  // never throws. -> { ok: false, error: 'too-large' | 'too-complex' | 'empty' | 'failed' }
  //  | { ok: true, input: { chars, bytes }, sanitized, model, weights, hiddenBytes, baselineHtml, baselinePreview, baselineText }
  // model.images[i].bytes, pixelWidth, pixelHeight, frames are filled here: data: pictures through dataUriToBytes and
  // sniffImage, other pictures from deps.files[i]. hiddenBytes is the 'office' row of weights.
export async function shrink(analysis, choices, deps);
  // choices: { steps: Record<string, boolean>, files: Record<number, { bytes: Uint8Array, name: string }>,
  //            scale: 1 | 2, fewColours: boolean, flatten: boolean }
  // deps: { engine, limits, renderSnapshot: null | function, optimiseImage: null | function }   (null = that layer is skipped: Node tests)
  // never throws. -> { ok: false, error: 'failed' } | { ok: true, sanitized, html, previewHtml, text, model,
  //      steps: Array<{ step, applied: boolean, savedChars: number,
  //                     reason: null | 'no-saving' | 'look' | 'look-unavailable' | 'not-applicable', diffs: Diff[] }>,
  //      pictures: Array<{ imageIndex, name, mime, before: number, after: number, bytes: Uint8Array | null, replaced: boolean, notes: string[] }> }
  //      pictures: one entry per picture whose bytes the page has; bytes is the smaller file to download (null when it
  //      was written back into the HTML or left as it was); replaced = the data: URI in the HTML was replaced
```

`signature-html.ts` imports `parseDocument` and `Tokenizer` from `htmlparser2` (and types from `domhandler`); it
writes its own serialiser (no `dom-serializer`, no `domutils`). `signature-png.ts` imports `UPNG from
'@pdf-lib/upng'`. Measured with esbuild 0.28.2, minified ESM, es2020: the HTML bundle with the prototype sanitiser
64,202 bytes (26,594 gzipped; `htmlparser2` 26,452, `entities` 25,932, `domhandler` 5,094, `domelementtype` 368);
the PNG bundle 71,559 bytes (24,149 gzipped; `pako` 45,991, `@pdf-lib/upng` 24,934). Neither contains `eval`,
`new Function`, `WebAssembly`, `fetch` or a lookbehind. Scanned with the patterns of `LATER_METHODS`
(experiment 10): the HTML bundle holds one `Object.hasOwn(` call, which the guard of 5.2 makes safe, and nothing
else newer than Safari 15.0; the PNG bundle holds none. Both are loaded with `import()` only when needed: the HTML
bundle on the first use of SHRINK, the PNG bundle when a PNG candidate is first needed. (This is why the privacy
text says the page fetches two helper files: W-D5.)

### 7.4 Step 0: the scaffold

**`src/config.ts`**, after `LOCAL_PDF` (line 697), with a comment in the style of `LOCAL_PDF`'s: the tool runs in
the visitor's browser; nothing is charged or counted; these are the page's limits, its size guide and its
estimates; the two mail-service limits are what the services document or are reported to document, each with its
source and the date it was read; the four mail-app lists are switches the owner changes after the manual checks of
GO-LIVE section 22. The comment must not contain the names of headless-browser packages or of another payment
processor, **also not inside another word** (`forbidden-deps.test.ts` scans every text file under `src/`; "striped"
would fail it).

```ts
export const SIGNATURE = {
  // the form
  maxNameChars: 80, maxLineChars: 120, maxLabelChars: 12, maxPhoneChars: 40, maxEmailChars: 254, maxUrlChars: 2000,
  maxAddressChars: 200, maxAddressLines: 3, maxCustomLabelChars: 20, maxCtaChars: 60, maxDisclaimerChars: 2000,
  maxAltChars: 120, maxSocialLinks: 9, telMinDigits: 5, telMaxDigits: 15,
  // the picture
  imageMinWidthPx: 24, imageMaxWidthPx: 240, imageDefaultWidthPx: 80,
  maxImageFileBytes: 15 * 1024 * 1024, maxImagePixels: 30_000_000, maxOutputPixels: 1_000_000, maxOutputSidePx: 4096,
  jpegQuality: 0.8, pngColours: 256, pngFewColours: 64, flatColourLimit: 4096,
  // mail apps: switches
  mailAppPictureApps: ['any', 'gmail', 'outlook-classic', 'outlook-new', 'outlook-mac', 'apple-mail', 'iphone'],
  inlinePictureApps: ['thunderbird'],
  keepsLinkedPictures: ['thunderbird'],
  verifiedGuides: ['thunderbird'],
  // an existing signature
  maxInputBytes: 5 * 1024 * 1024, maxDepth: 200, maxElements: 50_000, maxAttrTextChars: 500,
  // limits of mail services
  gmailSignatureChars: 10_000, exchangeDisclaimerChars: 5_000,
  // our size guide
  htmlGoodChars: 5_000, htmlHeavyChars: 10_000,
  imageGoodBytes: 10 * 1024, imageHeavyBytes: 30 * 1024, imagesGoodBytes: 30 * 1024, imagesHeavyBytes: 100 * 1024,
  perEmailGoodBytes: 45 * 1024, perEmailHeavyBytes: 140 * 1024, maxWidthPx: 600,
  contrastLightMin: 4.5, contrastDarkMin: 3,
  // estimates and the yearly inputs
  mimeHeaderBytes: 330, defaultDaysPerYear: 230, maxEmailsPerDay: 1000, maxDaysPerYear: 366, maxMailboxGb: 1000,
  // the look check and the preview
  lookTolerancePx: 1, lookFrameWidthPx: 600, lookTimeoutMs: 5000, maxPreviewHeightPx: 1200,
} as const;
```

Every limit a visitor meets is one of these; none is a number in a page script. Gone from the draft:
`quotedPrintableGrowth` (replaced by `qpBytes`), `outlookAddinChars`, `gmailClipBytes` (4.4).

**`scripts/signature-site-tokens.ts`**: `export function signatureSiteTokens(): Record<string, string>`, added to
the list at `scripts/build-site.ts:801`. Token values are escaped by the build when printed (the critic's scratch
build printed the JSON into `data-config` with `&quot;`). Tokens:

- `signature.raw.config`: `JSON.stringify(SIGNATURE)`.
- Raw numbers for attributes (`maxlength`, `min`, `max`, `value`), following the house `x.raw.name` form:
  `signature.raw.maxNameChars`, `.maxLineChars`, `.maxLabelChars`, `.maxPhoneChars`, `.maxEmailChars`,
  `.maxUrlChars`, `.maxAddressChars`, `.maxCustomLabelChars`, `.maxCtaChars`, `.maxDisclaimerChars`,
  `.maxAltChars`, `.imageMinWidthPx`, `.imageMaxWidthPx`, `.imageDefaultWidthPx`, `.maxEmailsPerDay`,
  `.maxDaysPerYear`, `.maxMailboxGb`, `.defaultDaysPerYear`.
- Numbers for sentences (with thousands separators where the house `formatCount` gives them):
  `signature.maxInputMb`, `signature.maxImageMb`, `signature.maxImageMegapixels`, `signature.gmailChars`,
  `signature.exchangeChars`, `signature.maxDisclaimerChars`, `signature.maxSocialLinks`,
  `signature.imageMinWidth`, `signature.imageMaxWidth`, `signature.htmlGoodChars`, `signature.htmlHeavyChars`,
  `signature.imageGoodKb`, `signature.imageHeavyKb`, `signature.imagesGoodKb`, `signature.imagesHeavyKb`,
  `signature.perEmailGoodKb`, `signature.perEmailHeavyKb`, `signature.maxWidthPx`, `signature.daysPerYear`,
  `signature.pngColours`, `signature.pngFewColours`.

**`scripts/build-site.ts`**: `'signature'` appended to `FEATURES` (line 317); a paragraph in the two comments
(lines 18-19 and 292-316); `export const SIGNATURE_HTML_BUNDLE = 'assets/js/vendor/signature-html.js'` and
`SIGNATURE_PNG_BUNDLE = 'assets/js/vendor/signature-png.js'`; in `FEATURE_PUBLIC_FILES` these thirteen files, all
`'signature'`: `assets/js/signature.js`, `assets/js/signature-core.js`, `assets/js/signature-meter.js`,
`assets/js/signature-lint.js`, `assets/js/signature-images.js`, `assets/js/signature-look.js`,
`assets/js/signature-shrink.js`, `assets/js/signature-clipboard.js`, `assets/js/signature-guides.js`,
`assets/js/signature-messages.js`, `assets/css/signature.css` and the two bundles; the "bundle is missing: run npm
run build:browser" guard of line 1694 repeated for the two bundles when `signature` is on. No dependency on another
feature (the hub entry simply appears when `previews` is on too).

**`scripts/build-browser-bundles.mts`**: two entries in `BROWSER_BUNDLES` and a line each in the header comment:

```ts
{ entry: 'site/src-browser/signature-html.ts', out: 'site/public/assets/js/vendor/signature-html.js',
  description: "Link To Card's email signature tool: reads and cleans signature HTML on your device." },
{ entry: 'site/src-browser/signature-png.ts', out: 'site/public/assets/js/vendor/signature-png.js',
  description: "Link To Card's email signature tool: writes smaller PNG pictures on your device." },
```

**`site/tools.catalog.ts`**: one entry, placed last among the `pdf` entries, and the header comment (lines 41-45)
gains the exception "the two email tools (Email images, Email signature maker) share `envelope`":

```ts
{
  id: 'email-signature',
  name: 'Email signature maker',
  short: 'Email signature',
  description: 'Build, measure and shrink',
  href: '/tools/email-signature-generator',
  category: 'pdf',
  label: 'free',
  features: ['signature'],
  keywords: 'email signature generator html gmail outlook apple mail thunderbird size checker smaller optimise optimize compress logo photo',
  icon: 'envelope',
},
```

Checked by the critic in the scratch copy: the tile passes every catalogue limit (name 21, phone name 15,
description 25 characters, no digit), the keywords move no pinned search result (`home-tools.test.ts:729-750` needs
no edit), and the hub wording trips no app-name rule.

**`site/pages/tools.html`**: after the `localpdf` block (line 170):

```html
<!-- feature:signature -->
<div class="tool-block">
<div class="tool-block-head">
<h2>(wording W-H1)</h2>
<p class="muted">(wording W-H2)</p>
</div>
<dl class="rules">
<div>
<dt><a href="/tools/email-signature-generator">Email signature generator</a></dt>
<dd>(wording W-H3)</dd>
</div>
</dl>
</div>
<!-- /feature:signature -->
```

The hub's sentences contain no digit and none of the app names of `preview-pages-draft.test.ts:93`.

**`package.json`**: `,signature` appended to `SITE_FEATURES` of `deploy:staging` only; `"@pdf-lib/upng": "1.0.1"`
added to `devDependencies` (it is already installed at that version through `pdf-lib`; declaring it makes the
bundle's import explicit). The lockfile is updated with `npm install --package-lock-only`, never by hand, and the
diff must show only the root entry gaining that line. If the registry cannot be reached, leave the dependency
undeclared (the import resolves through `pdf-lib`) and say so in the README.

**The stubs.** The scaffold writes every file of lanes 1, 2a, 2b and 3 as a stub, so that the build, the Safari
scan, `typecheck` and the bundle build pass and a lane can import the others' names before they exist:

- each page script (`signature-core.js`, `-meter.js`, `-lint.js`, `-images.js`, `-look.js`, `-shrink.js`,
  `-clipboard.js`, `-guides.js`, `-messages.js`) exports **every name of its interface** (7.2, 7.3, 7.5):
  constants with an empty value of the right kind, functions that throw `new Error('signature: not built yet')`;
  `signature.js` exports `start` as an empty function and does nothing on load;
- `site/src-browser/signature-html.ts` and `signature-png.ts` export the names and types of 7.3 with functions
  that throw the same error (they bundle and type-check);
- `signature.css` holds one comment;
- the page file holds the front matter of 7.5 with the titles W-T1 and W-T2, the house skeleton, every element id
  of 7.5 on an element of the right kind, `data-config="[[signature.raw.config]]"`, and one sentence that uses a
  token.

`tests/node/signature-site.test.ts` (the scaffold's own test; it must hold in the stub state and in the final
state), on the model of `office-site.test.ts` and `charts-site.test.ts`: with `SITE_FEATURES=signature` the page,
the thirteen files, the tile (id, column `pdf`, label `free`, icon `envelope`) and the sitemap URL exist; with
`previews` too, the hub block; without the feature, no trace (no file, no tile, no "signature generator" text on
any page); staging has it, production does not; the page's title and description are unique; every token
resolves; `signature.raw.config` parses to an object equal to `SIGNATURE`; every id of 7.5 exists in the built
page; `SIGNATURE` holds every key this spec names.

### 7.5 Lane 3: the page

Front matter:

```
---
title: (wording W-T1)
description: (wording W-T2)
scripts: signature
styles: signature
feature: signature
---
```

Root: `<div id="sig-app" data-config="[[signature.raw.config]]">` around both panels; `signature.js` reads
`JSON.parse(root.dataset.config)` and passes it on as `limits`.

Element ids the script looks up (the scaffold's test checks each exists in the built page):

- shared: `sig-app`, `sig-tab-build`, `sig-tab-shrink`, `sig-panel-build`, `sig-panel-shrink`, `sig-status`,
  `sig-copy-anchor`;
- BUILD: `sig-form`, `sig-example`, `sig-clear`, `sig-image-input`, `sig-image-drop`, `sig-image-result`,
  `sig-image-download`, `sig-image-remove`, `sig-delivery`, `sig-delivery-note`, `sig-social-total`,
  `sig-preview`, `sig-preview-empty`, `sig-preview-note`, `sig-meter`, `sig-meter-bar`, `sig-meter-headline`,
  `sig-meter-facts`, `sig-meter-year`, `sig-meter-budget`, `sig-meter-limits`, `sig-steps`, `sig-steps-download`,
  `sig-copy-rendered`, `sig-copy-html`, `sig-copy-text`, `sig-download-htm`, `sig-action-note`, `sig-error`,
  `sig-guide`, `sig-guide-title`, `sig-source-code`, `sig-plain-code`;
- SHRINK: `sig-shrink-form`, `sig-shrink-input`, `sig-shrink-file`, `sig-shrink-drop`, `sig-shrink-error`,
  `sig-shrink-notice`, `sig-shrink-report`, `sig-shrink-weights`, `sig-shrink-cleanup`, `sig-shrink-findings`,
  `sig-shrink-images`, `sig-shrink-options`, `sig-shrink-steps`, `sig-shrink-before`, `sig-shrink-after`,
  `sig-shrink-result`, `sig-shrink-meter`, `sig-shrink-copy-rendered`, `sig-shrink-copy-html`,
  `sig-shrink-copy-text`, `sig-shrink-download-htm`, `sig-shrink-note`.

Form control names: those of table 3.1, plus in `#sig-form`: `preview_bg` (`light`, `dark`), `emails_per_day`,
`days_per_year`, `mailbox_gb`; and in `#sig-shrink-form`: one tick box per step `opt_<step id>`
(`opt_editor-css`, `opt_copy-residue`, `opt_colours`, `opt_whitespace`, `opt_spans`, `opt_classes`, `opt_images`),
`opt_few_colours`, `opt_flatten`, `shrink_scale` (`2`, `1`), `shrink_emails_per_day`, `shrink_days_per_year`,
`shrink_mailbox_gb`. The step tick boxes and their explanations are written in the page file (reviewable text),
not generated; the script hides those that do not apply.

Every number in a sentence of the page file that states a limit or threshold comes from a token of 7.4; every such
number in a sentence the script writes comes from `limits`. Sentences that report a measured example (W-D7, W-F3,
W-F5, W-L36, W-M42, W-B33's character figures) hold literal numbers; the page test lists them by wording id.

Modules:

- `signature.js`: wiring only. `export function start(deps = {})` merges `deps` over the defaults and wires both
  panels; the module's last statement calls `start()` only `if (typeof document !== 'undefined' &&
  document.getElementById('sig-app'))`. Its first act is the `submit` guard on both forms (6.1). BUILD: on every
  `input`/`change` of the form, `normalizeFields`, `buildSignature`, `buildPlainText`, `measure`, `budget`; update
  the meter at once and the preview after 120 ms (`buildPreview`, `previewDocument`, `mountPreview`; the frame's
  height is set from `frameContentSize` on `load`, capped at `maxPreviewHeightPx`). When `mail_app` changes:
  `deliveryChoices`, hide what is not offered, switch a choice that is no longer offered (W-B79), show the guide.
  SHRINK: `analyse` on input, `shrink` on every option change, both guarded by a run counter so that a slow run
  cannot overwrite a newer one, both with their result's `ok` checked (W-S14 on failure).
- **`signature.js` stays inside the surface of `tests/node/helpers/fake-dom.ts` as it is today; that helper is not
  edited** (it is shared by many tests and no lane owns it). Allowed on elements: `querySelector(All)` with type,
  `#id`, `.class`, `[attr]`, `[attr="v"]`, `:not()`, descendant and child combinators; `closest`, `matches`,
  `hidden`, `get/set/has/removeAttribute`, `dataset`, `textContent`, `className` (assignment, no `classList`),
  `value`, `checked`, `disabled`, `elements` (by name), `children`, `append`, `replaceChildren`, `remove`,
  `document.createElement`, `style` as plain properties, `focus`, `addEventListener`, `open` on `<details>`. Not
  available, so not used: `classList`, `removeEventListener`, `document.body`, `createTextNode`, `insertBefore`,
  `FormData`, the `:checked` selector, `contentDocument`, canvas, `execCommand`. Events do not bubble in the fake:
  listen on the element that the test fires on (`form` for `input` and `change`, each button for `click`, the
  textarea for `paste`, the drop zones for `drop`, the file inputs for `change`).
- Everything the fake cannot do is reached through `deps`, which the test replaces:
  ```js
  // defaults of start(deps)
  { core, meter, lint, messages, guides,                 // the module namespaces
    clipboard,                                            // { copyRich, copyPlain, download }
    images,                                               // the signature-images.js namespace (optimiseImage, sniffImage, bytesToDataUri, ...)
    look,                                                 // { previewDocument, mountPreview, frameContentSize, renderSnapshot }
    shrink,                                               // { loadEngine, analyse, shrink }
    readFile:  (file) => file.arrayBuffer().then((buffer) => new Uint8Array(buffer)),
    objectUrl: (bytes, mime) => URL.createObjectURL(new Blob([bytes], { type: mime })),
    revokeUrl: (url) => URL.revokeObjectURL(url),
    later: (fn, ms) => setTimeout(fn, ms), cancel: (id) => clearTimeout(id) }
  ```
  The page is tested by importing `signature.js` first, then putting a `FakePage`'s `document` and `window` in
  place and calling `start(fakes)`, as `tests/node/ai-paid-flow.test.ts:108-221` does for the AI pages.
- `signature-clipboard.js`:
  ```js
  export async function copyRich({ html, text }, env);   // -> 'event' | 'item' | 'failed'
  export async function copyPlain(text, env);            // -> 'event' | 'api' | 'failed'
  export function download(content, type, filename, env);// content: string | Uint8Array
  // env defaults to { document, window, navigator, URL, Blob, ClipboardItem: globalThis.ClipboardItem }; the test passes a fake
  ```
  `copyRich`: (1) add a `copy` listener on `env.document` that, when `event.clipboardData` exists, calls
  `event.clipboardData.setData('text/html', html)`, `setData('text/plain', text)` and `preventDefault()`; select
  the contents of `#sig-copy-anchor` (a precaution for browsers that only enable copying with a selection;
  Chromium did not need it, experiment 2); `document.execCommand('copy')`; restore the selection. The listener is
  removed in a `finally` block, so a later copy by hand is never taken over. If the command returned true
  and the listener ran: `'event'`. (2) Otherwise, if `navigator.clipboard.write` and `ClipboardItem` exist: write
  both flavours as blobs: `'item'`. (3) Otherwise `'failed'`: the page opens the "HTML source" block, selects it,
  and shows W-A6. The same three steps for `copyPlain` with `text/plain` only and `navigator.clipboard.writeText`.
  Both must run inside the click handler (a user gesture).
- `signature-guides.js`: `export const GUIDES` (per mail app: `paste`, `picture`, `source` step lists and `notes`,
  the sentences of the wording file section 5) and `export function guideFor(mailApp, delivery, limits)` ->
  `{ title, steps: string[], notes: string[] }`. A mail app that is not in `limits.verifiedGuides` gets the general
  steps (W-G0, or W-G0b for `iphone`), with the picture sentence when `delivery` is `mailapp`; a verified one gets
  its named steps. W-G14 is always the last note.
- `signature-messages.js`: every sentence the script writes that is not a guide step, keyed by the wording ids
  (`'W-M10'`, `'W-L4'`, ...), with `{placeholders}`; `export const MESSAGES` and
  `export function message(id, values)` (an unknown id throws).

### 7.6 Pinned tests the scaffold must change (file and line as of `3d04b4c`)

The exact green diff is `SIG/critique-codebase-and-security/pinned-tests-green.diff` (measured: 57 files, 1,594
tests passed with it). The pattern of the office round is `git show d77d680 -- linktocard/tests/node
linktocard/package.json` (run from the git root).

| File:line | Change |
|---|---|
| `tests/node/site-features.test.ts:125` | the `FEATURES` array gains `'signature'` at the end |
| `tests/node/helpers/production-switches.ts:42-44` | `STAGING_ONLY_SITE_FEATURES = ['signature']`, `STAGING_ONLY_TOOLS = ['email-signature']`, `STAGING_ONLY_PAGES = ['tools/email-signature-generator.html']`, and the comment above them |
| `tests/node/home-tools.test.ts:187` | `SHARED` gains `envelope: ['email-images', 'email-signature']`, with the reason in the comment above it |
| `tests/node/home-tools.test.ts:506` | `toBe(AI_TOOLS.length + STAGING_ONLY_TOOLS.length)`: the staging-only tile is labelled free |
| `tests/node/home-tools.test.ts:518-519` | `expect(STAGING_ONLY_TOOLS).toEqual(['email-signature'])`; production's ids equal staging's without the staging-only ones |
| `tests/node/home-tools.test.ts:585` | the tools whose feature is off in production are `['email-signature']`, and the test's title says so |
| `tests/node/home-tools.test.ts:594` | the sorted list of tools that were off before deploy 3 gains `'email-signature'` |
| `tests/node/home-tools.test.ts:600` | `if (!STAGING_ONLY_TOOLS.includes(tool.id)) expect(html, tool.id).toContain(...)` |
| `tests/node/home-tools.test.ts:1298-1301` | the list of new tool pages gains `...(site.features.signature ? ['tools/email-signature-generator.html'] : [])` |
| `tests/node/production-site.test.ts:466-472` | `STAGING_ONLY_SITE_FEATURES` equals `['signature']`; features not in production `['signature']`; the three "what earlier builds lacked" lists each gain `'signature'` at the end |
| `tests/node/production-site.test.ts:769-771` | `STAGING_ONLY_PAGES` equals the one page; staging's pages equal `stagingShared`'s plus that page; staging's files equal `stagingShared`'s plus the thirteen files and the page |
| `tests/node/production-site.test.ts:911-925` | the hub list of staging gains `'/tools/email-signature-generator'` after `'/tools/image-to-pdf'` |
| `tests/node/production-site.test.ts:1128` | `+ 3` becomes `+ 4` (one more free tile on staging) |
| `tests/node/whop-site.test.ts:69` | `STAGING_ONLY = ['signature']` |
| `tests/node/preview-pages-draft.test.ts:1101` | one more exclusion: `/tools/email-signature-generator` belongs to `signature`, which that draft build leaves out; its hub link is tested in `signature-site.test.ts` |

No edit needed (checked by running): `tests/node/ai-site.test.ts:44`, `tests/node/charts-site.test.ts:43`, the
search pins at `home-tools.test.ts:729-750`, `production-site.test.ts:462`. Typecheck and the Workers suite were
not run in the critic's scratch copy: the scaffold runs both. No legal page is changed in version 1, so
`legal-pages.test.ts` and the dates stay as they are (decision 9 in section 11).

### 7.7 Step 5: the finishing step

- `README.md`: "Status, stated plainly", the `SITE_FEATURES` paragraph of "Build-time settings for the site", the
  changelog (every visible sentence marked NOT APPROVED until the owner approves; the results of the recorded
  browser run), "Layout", "Licences and attribution" (the two bundles: `htmlparser2` MIT, `domhandler`
  BSD-2-Clause, `entities` BSD-2-Clause, `domelementtype` BSD-2-Clause, `@pdf-lib/upng` MIT, `pako` MIT AND Zlib),
  and the limits of 5.2. **Only add paragraphs; do not reword existing sentences**: several are pinned with
  `toContain` (`ai-site.test.ts`, `brake-option-b.test.ts:155-190`, `deploy3-golive.test.ts`,
  `office-site.test.ts:98-130`, `whop-site.test.ts:655-663`). Run the Node suite afterwards.
- `GO-LIVE.md`: a new section 22 on the model of section 21, added without rewording anything above it: state line
  (staging only), what it adds, how staging gets it, how production would get it (add to `deploy:production`,
  empty the `STAGING_ONLY_*` constants, move the pins: the model is commit `4446539`), the way back, the manual
  checks of section 9 as the gate, and which `SIGNATURE` list each check unlocks (`verifiedGuides`,
  `keepsLinkedPictures`, `mailAppPictureApps`).
- `docs/proposals/2026-12-email-signature-tool.md`: status line; the decisions of section 11; the wording file as
  it was sent and the key list; the feature matrix with both honest lists; the manual checks; and in plain words:
  cleaning Word HTML is about limits and tidiness, mailbox storage is saved on pictures; Outlook's picture
  instructions are always removed and this is untested in Outlook.
- `tests/node/signature-invariants.test.ts` (8.5): the tests that need more than one lane.
- The recorded browser run (8.5).

---

## 8. Tests

### 8.1 What the repository has

- `npm test` runs the site build, the Workers suite and the Node suite (`tests/node/**`, vitest, config
  `vitest.node.config.ts`). The Node suite has **no DOM**: page behaviour is tested by importing page scripts as
  modules and, where a page is driven, with `FakePage` (`tests/node/helpers/fake-dom.ts`), a small fake built on
  `htmlparser2` that knows the DOM calls the existing scripts make. It has no layout, no canvas, no frames, no
  `classList`, no `execCommand`; its events do not bubble; its `run()` refuses a script that imports or exports
  (read-in-code: header lines 1-27, `:329-333`, `:558-569`, `:606-609`). **Decision (ruling R3): the helper is not
  changed.** `signature.js` stays inside its present surface and reaches frames, canvas, files and the clipboard
  through injected functions (7.5); the page is tested by importing the module and calling `start(fakes)`, the
  way `tests/node/ai-paid-flow.test.ts` tests the AI pages. This needs no edit to a shared helper; the other
  choice (adding members to the fake) would have put a file many tests share into one lane's hands.
- There are **no committed browser tests**, and none may be added as a package: `tests/node/forbidden-deps.test.ts`
  refuses the names of headless-browser packages in `package.json`, the lockfile and every file under `src/`.
  Earlier rounds checked real-browser behaviour with scripts run by the machine's own browser automation against a
  fresh build served with its policy, and recorded the results in the README changelog. This tool follows that
  practice: the browser scripts stay outside the repository (start from `SIG/scripts/spec/run.mjs`, `page.mjs` and
  `SIG/scripts/final/browser-exp.mjs`), and nothing about them goes into `package.json` or `src/`.
- Bundles are tested by building them in memory (`bundleBrowserCode`) and running the very same code in Node
  (`tests/node/client-pdf.test.ts:81-150`).

So: everything that decides security or numbers is pure and tested in Node; only the thin browser layer is checked
by the recorded browser run.

### 8.2 Lane 1 (`signature-core.test.ts`, `signature-meter.test.ts`, `signature-lint.test.ts`)

- Builder: each layout's output equals a stored expected string. Fixtures in `tests/node/fixtures/signature/core/`:
  the ten files `{side,stacked,divider,bar,compact}.small.html` and `.boxes.html` of
  `SIG/scripts/final/out/templates/` (made from the data `SMALL` and `FULL` and the options of
  `SIG/scripts/final/proto-core2.mjs`, which the test repeats; all fictional). Also: the example with both phone
  labels, a mobile number and an extra line is 2,125 characters; with the marker 1,562. Empty fields leave no
  trace (no empty `<span>`, no doubled `<br>`, no `SEP` at a line's edge); output matches
  `/^<table [^]*<\/table>$/`, has no white space between tags, no `;"`, no class, no id, no comment.
- Structure rules on every layout and option combination (5 layouts x words/boxes x link/button x without picture
  and with each of the three deliveries): only the tags and attributes of 3.9; every `<img>` has integer `width`,
  `height`, `alt`, `border="0"` and the same sizes in its style; every colour matches `#[0-9a-f]{6}`; **every
  `<td>` whose style has a `line-height` above 1px also has `mso-line-height-rule:exactly`**; the marker's span and
  its cell have no `line-height`; **every `<a>` that contains text has `color` and `text-decoration` and an inner
  `<span>` with the same; an `<a>` whose only child is an `<img>` has `text-decoration:none`**; `href` schemes are
  only `https http mailto tel`; `target="_blank"` only on http(s); a row of boxes never holds more than three.
- Hostile field values, each in every text field and every URL field: `<script>alert(1)</script>`,
  `"><img src=x onerror=alert(1)>`, `' onmouseover='alert(1)`, `javascript:alert(1)`, `JaVaScRiPt:alert(1)`,
  `java\tscript:alert(1)`, `data:text/html,<script>alert(1)</script>`, `vbscript:msgbox(1)`,
  `https://user:pass@example.com/`, `//evil.example/x`, `http://ok.example\@evil.example/`,
  `https://example.com/"onclick="alert(1)`, a 10,000-character string, bidi overrides and zero-width characters,
  a lone surrogate (`'\uD800'`: nothing throws), `</td></tr></table><script>`, `&#x3C;script&#x3E;`, an email with
  a line break, a phone number with letters. Asserted: the output has no `<script`, no `on\w+=`, no scheme
  outside the four, no raw U+202E.
- Tables of accepted and refused values:
  - `safeUrl`: what is returned is `url.href`; a backslash, credentials, an empty host, a wrong scheme give null.
  - `withScheme`: `example.com`, `linkedin.com/in/alex-example`, `example.com:8080/x` gain `https://`;
    `http://x.example` and `https://x.example` stay; `mailto:a@b.co`, `javascript:alert(1)`, `/path`, `a\b` stay
    and are then refused.
  - `emailAddress`: `a@b.co?subject=x&body=y`, `a b@c.de`, `a@b`, `<a@b.co>` refused; `a+tag@example.com` gives
    `mailto:a%2Btag@example.com`.
  - `telHref`: `+1 555 0100` gives `tel:+15550100`; `+1 555 0100 ext 22`, `+44 (0)20 7946 0000`, `1234`, a
    16-digit number give null.
  - `cleanText`: a Persian word with U+200C and an emoji sequence with U+200D come back unchanged; U+202E, U+2066,
    U+200B, U+FEFF are removed; U+2028 becomes a line break; a lone surrogate becomes U+FFFD; the cut never splits
    a surrogate pair.
  - `socialHostOk`: `https://www.linkedin.com/in/x` and `https://uk.linkedin.com/in/x` pass for `linkedin`;
    `https://linkedin.com.evil.example/`, `https://evil-linkedin.com/`, `https://example.com/linkedin.com` fail;
    `https://youtu.be/x` passes for `youtube`; `https://wa.me/15550100` for `whatsapp`.
  - `websiteLabel`.
- `deliveryChoices` and `pictureKind` for every mail app and delivery, from a `limits` object given by the test
  (so that editing a list in the config changes the result): Thunderbird offers `inline` and `hosted`, not
  `mailapp`, falls back to `inline`, and has `copyRendered` false; `outlook-classic` has `scale2Offered` false;
  `hosted` is `linked` for Thunderbird and `either` for every other mail app.
- `buildPreview`: the result holds no `href` other than `#`, no `target`, `tabindex="-1"` on every `<a>`, and no
  `src` that starts with `http`; a `previewSrc` that is neither `blob:` nor a PNG or JPEG `data:` URI gives the
  marker; `''` without a name.
- Plain text and the `.htm` wrapper: exact strings.
- `contrastRatio`: the values of 3.4 to two decimals.
- Meter: `utf8Bytes` on ASCII, two-byte, three-byte and surrogate-pair characters; the `qpBytes` pins of 4.1 and
  the two fixtures `side.small.html` (1,953) and `side.boxes.html` (3,943); `base64WireBytes(40000) === 54740`
  and `(40960) === 56054` (research experiment c); `dataUriBytes`, also with line breaks inside the base64 text;
  `measure` for each row of the table in 4.1 (kinds `embedded`, `linked`, `either`, and mixtures; a `data:` URI is
  taken out of the HTML before `qp`; a picture without bytes is counted in `unmeasuredImages` and left out);
  **with `hiddenBytes` above 0, `comparable` is false and `minPerEmail` and `maxPerEmail` are null, and `perYear`
  of null is null** (the Word-fixture case: no per-email "before" figure can come out of the meter); `perYear`
  and `shareOfMailbox` return null without the visitor's numbers and outside the limits; bands at each edge;
  `budget` rows for no picture, linked, embedded, and a picture that is not measured (value and band null);
  `formatBytes`, `formatCount`, `formatPercent`.
- Lint (`signature-lint.test.ts`): `RULES` has exactly the 16 ids of 5.3; for each rule one hand-written
  `SigModel` that fires it and one that does not.

### 8.3 Lane 2a (`signature-html.test.ts`)

Fixtures in `tests/node/fixtures/signature/html/`, **all written by hand** for the tests: five signatures in the
style of the measured generator outputs (hotlinked icon pictures, SVG `data:` icons, a base64 photo, class-based
styling with a style block, a tracking picture), a Word-style file (model:
`SIG/research/size-exp/html/fixture-outlook-sent.html`, which is hand-written and may be copied) and the hostile
file `SIG/scripts/spec/hostile.html`. Do **not** copy the generators' own outputs from `SIG/competitor-outputs/`
(a licence is recorded for MailCraft only) or anything from `SIG/dl/` (other people's content).

- The bundle, as `client-pdf.test.ts` does it: the packages inside are exactly the expected names and versions,
  each licence text is in the banner; no `fetch(`, `XMLHttpRequest`, `sendBeacon`, `WebSocket`, `EventSource`,
  `importScripts`, `eval(`, `new Function(`, `import(`, `WebAssembly`, lookbehind; under 90 KB; the same bytes on
  every build.
- **Safari 15.** (a) Delete `Object.hasOwn`, import a fresh copy of the built bundle (write it to a temporary
  file), run `sanitize('<p class="x">a</p>', limits)` and `serialize`, restore the method: the result is
  `<p class="x">a</p>`. (b) Run the patterns of `LATER_METHODS` over the bundle's text: the only hit allowed is
  `Object.hasOwn(`, and the text must contain `typeof Object.hasOwn`. The test holds its own copy of the pattern
  list and checks that each pattern's source still appears in `tests/node/page-scripts-safari15.test.ts`.
- **Shape and limits.** 5 MB of nested `<div>` is refused with `.code === 'too-complex'` within 2 seconds;
  `<div>` nested 201 deep is refused and 200 deep passes; 50,001 elements are refused; a 5 MB attribute passes;
  1 MB of `/*` in a style block, 300,000 declarations in one style attribute and 200,000 attributes on one
  element each finish within a time limit (5 seconds); `title` and `alt` are cut to `maxAttrTextChars`.
- **The sanitiser, on malicious input.** Each case asserts three things on `serialize(sanitize(input, limits))`:
  none of the forbidden strings is present (`<script`, `<iframe`, `<object`, `<embed`, `<form`, `<input`,
  `<button`, `<textarea`, `<svg`, `<math`, `<meta`, `<base`, `<link`, `<!--`, `srcdoc`, `javascript:`,
  `vbscript:`, `file:`, ` on[a-z]+=`, `url(`, `expression(`, `@import`, a backslash inside any style); every tag
  and attribute name in the output is on the allow-list (parse the output again and walk it); and sanitising the
  output again returns the same string. Cases:
  1. `<script>` inline, `<script src>`, `<script>` inside `<svg>`, a script after an unclosed tag,
     `<scr<script>ipt>alert(1)</scr</script>ipt>`.
  2. Event handlers: `onerror`, `onload`, `onclick`, `onmouseover`, `onfocus` with `autofocus`, on kept and on
     unknown elements, with odd spacing and case (`ONERROR =`, `onerror\n=`, `<div/onclick=1>`).
  3. Addresses. In `href`: `javascript:`, `JaVaScRiPt:`, entity-encoded and tab- or newline-split `javascript:`,
     a leading U+0001, `vbscript:`, `data:text/html`: dropped, the link's words stay. With the expected output
     written out: `http://ok.example\@evil.example/` dropped (in `href` and in `src`); `https:evil.example` written
     as `https://evil.example/`; `https://user:pass@example.com/` dropped; a U+202E in a fragment comes out
     percent-encoded; `mailto:a@b.co` kept, `mailto:a b` dropped; `tel:+1 555 0100` kept, `tel:abc` dropped;
     `sip:`, `skype:`, `callto:`, `sms:` dropped and listed in `report.linksDropped` with their scheme. In `src`:
     `javascript:`, `data:text/html`, `data:image/svg+xml`, `blob:`, `//host`, `/path`, `..\..\x.png`,
     `a\..\\server\share\x.png`, `../../x.png`, `x.png?y`, `x.png#y`: the picture is removed, its `alt` is written
     in its place and listed in `report.inserted`; `file:///C:/Users/alex/logo.png`: the marker is written and the
     report holds `reason: 'file'`, `name: 'logo.png'`; `sig_files/image001.png` and `cid:image001.png@01D0` kept;
     `Data:Image/PNG;Base64,` with line breaks in the base64 text kept and written in the normal form.
  4. CSS: `url()` in `background`, `list-style`, `content`, `cursor`, `border-image`; `expression()`; `behavior`;
     `-moz-binding`; `@import` (both forms); `@font-face` with `src`; CSS escapes (`\75rl(`, `u\rl(`); `</style>`
     inside a style block and inside a style attribute; `<!--` in CSS; `image-set(`; an inline `u/**/rl(`; a value
     with an unbalanced quote (`background:'x;font-size:12px`) and an unbalanced bracket
     (`width:calc(1px;color:blue`); `b{x:"}i{color:green}` in a style block. `report.atRules` counts by name.
  5. SVG and MathML, including `<svg><a xlink:href>`, `<math><mtext><table><mglyph><style><!--</style><img
     title="--&gt;&lt;img src=1 onerror=...&gt;">` and other known mutation-XSS shapes (`<noscript><p
     title="</noscript><img ...>">`, `<xmp>`, `<template>`, `<title>`, `<textarea>` breakouts, nested `<form>`).
  6. `<meta http-equiv="refresh">`, `<base href>`, `<link rel="stylesheet">`, `<link rel="import">`.
  7. Form elements with `formaction`, `action`; `<iframe src>`, `<iframe srcdoc>`, `<object data>`, `<embed src>`,
     `<frame>`, `<applet>`, `<portal>`.
  8. DOM clobbering and prototype names: `id`/`name` of `location`, `cookie`, `forms`, `attributes`, `innerHTML`,
     `body`, `documentElement`, `createElement`, `querySelectorAll`, `__proto__` (no `id` or `name` survives); and
     **elements and attributes named `constructor`, `__proto__`, `prototype`, `tostring`, `valueof`,
     `hasownproperty`** on kept and on unknown elements, plus a declaration `constructor:1`: none survives as an
     attribute or a declaration, every counter in the report is a number, and `Object.keys(Object.prototype)` is
     still empty.
  9. Re-serialising: for every fixture and case `serialize(sanitize(x))` is a fixed point; attribute values
     containing `"`, `'`, `` ` ``, `<`, `>`, `&`, `&#x22;`, a newline, a NUL; text containing `</td>`,
     `<![CDATA[`, `]]>`; U+00A0 in text and in an attribute comes out as `&nbsp;`.
  10. Office: `<!--[if gte mso 9]><xml>...</xml><![endif]-->`; a conditional comment nested inside another;
      `<!--[if mso]> ... <![if !vml]><img src=x onerror=...><![endif]> ... <![endif]-->`; downlevel-revealed
      `<!--[if !mso]><!-->...<!--<![endif]-->` (content kept, markers gone); `<![if !vml]><img ...><![endif]>`
      (image kept); VML `v:shape` with `v:imagedata src`; `<o:p>`; an unterminated comment that swallows the rest;
      **`<st1:city>Springfield</st1:city>` and `<w:sdt ...>Alex Example</w:sdt>`: the words stay.**
  11. Documents: `<head><meta charset=utf-8><style>p{color:red}</style><table><tr><td>my signature</td></tr></table>`
      (no `</head>`, no `<body>`): the table and its words stay; `<p>before</p><select><option>a<p>after
      select</p>`: the output is `<p>before</p>` and `report.lostText` holds "a" and "after select"; a `<map>`
      with two `<area href>`: `report.dropped.area` is 2; `<address>` and `<section>` come out as `<div>`.
- **The loss invariant**, on every fixture and case: the words of `readableText(input)` equal the words of
  `textOf(sanitize(input).tree)` minus the words of `report.inserted` plus the words of `report.lostText` (as
  multisets; the fixtures keep each lost run under 200 characters, and the comparison is skipped for a case where
  `lostTextTotal` exceeds the 50 runs kept).
- Preview form: no `href` other than `#`, no `target`, `tabindex="-1"` on every `<a>`, no `src` that is not
  `data:`; a `data:` picture listed in `placeholderImages` is the placeholder. So the preview can make no request.
- `weigh`: the ten rows sum to the UTF-8 bytes of the input for every fixture; on the Word-style fixture the
  `office` row equals the bytes of its conditional comments (pinned).
- `inspect` on each fixture: image kinds, counts, `dataUris`, `savings`; the picture fields that `analyse` fills
  are null.
- Reductions: each of the six tree steps on a fixture built to trigger it, with `textOf` unchanged. **The
  glued-words regression**: on `<td><span>Alex</span> <span>Example</span></td>` the `whitespace` step leaves
  `textOf` equal, and a deliberately wrong minifier (all white space between tags removed) makes `sameContent`
  report `text`. `whitespace` leaves text under `white-space:pre-wrap` and under `mso-spacerun` alone and is not
  applicable when a kept rule sets `white-space:pre`. `editor-css` keeps `tab-stops`, and keeps the language and
  theme-font properties and `lang` when the text holds a Chinese or a Cyrillic character. `colours` handles the
  comma and the space form. `sameContent` reports `text` when a run of U+00A0 is collapsed.
- `decodeHtmlBytes` (UTF-8, a UTF-16 byte-order mark, `windows-1252` from a `charset=`, null for a file with a NUL
  byte) and `looksLikeHtmlSource`.

### 8.4 Lane 2b (`signature-images.test.ts`, `signature-look.test.ts`, `signature-shrink.test.ts`)

- The PNG bundle, as above: packages and licences, forbidden strings, **no hit at all** for the `LATER_METHODS`
  patterns, under 80 KB, the same bytes on every build; `encodePng` of a 64 x 64 two-colour picture gives a valid
  PNG signature, and fewer bytes at 256 colours than at 0 for a noisy picture.
- Pictures, pure parts (small files made in the test or kept in `tests/node/fixtures/signature/images/`):
  `sniffImage` on PNG, JPEG, GIF with 1 and with 3 frames, WebP and BMP headers, a PNG with an `acTL` chunk and a
  WebP with the animation flag (frames above 1), a JPEG with orientation 6 (`orientation: 6`), a PNG with `eXIf`
  (`hasExif: true`), and a text file (null). `planImage` never enlarges, takes the height from the natural size
  it is given, and sets `tooLarge` above `maxOutputPixels` or `maxOutputSidePx`. `analysePixels`.
  `chooseCandidates`: a flat picture gives PNG candidates and **no JPEG**; a photo-like picture without alpha
  gives JPEG; a photo-like picture with alpha gives PNG with all colours only, and JPEG only with `flatten`; with
  `keepMime` a PNG original gives only PNG, a JPEG original only JPEG, a GIF, BMP or WebP original gives `[]`.
  `mayKeepOriginal`: false for a JPEG with orientation 6 and for a PNG with `eXIf`. **`stripJpegMetadata` on a
  JPEG with orientation 6 and a GPS block: the result holds no `Exif` bytes** and decodes to the same scan data;
  `keepProfile: true` keeps an ICC segment and `false` drops it. `stripPngMetadata` removes `tEXt`, `iTXt`,
  `eXIf` and `tIME` and keeps `IHDR`, `PLTE`, `IDAT`, `IEND`. The data URI round trip, with line breaks and an
  upper-case prefix on the way in.
- Look check: `compare` on hand-made snapshots for each kind of difference (`text`, `style`, `text-position`,
  `image-count`, `image-box`, `block-count`, `block-box`, `box-count`, `box`, `size`) and for the tolerance edge
  (1 px passes, 2 px fails). `previewDocument`: the snapshot form has `overflow:hidden` on the root, the visible
  form has not; the background is one of the two colours. `mountPreview` with a small fake document that records
  calls: `sandbox` is set to `allow-same-origin` before `srcdoc` and before the frame is appended.
- Pipeline (the HTML bundle built in memory; `renderSnapshot` and `optimiseImage` null or fakes): `analyse`
  returns `ok: false` with `too-large`, `too-complex`, `empty`, and `failed` when the engine throws, and never
  throws itself; it fills the picture fields of a `data:` picture; `hiddenBytes` equals the `office` row. `shrink`:
  the steps list in `REDUCE_ORDER`; a step that saves nothing has `reason: 'no-saving'`; a fake `renderSnapshot`
  that returns a different snapshot gives `reason: 'look'` and leaves the HTML as it was; one that rejects gives
  `'look-unavailable'`; a fake `optimiseImage` that reports `animated-kept` leaves the picture alone; `keepMime`
  is passed for every picture that is not `data:`, and scale 2 for `http(s)` pictures whatever `choices.scale` is;
  a picture whose new file is not smaller is left as it is; a throw inside a step gives `ok: false`.

### 8.5 Lane 3 (`signature-page.test.ts`) and the finishing step (`signature-invariants.test.ts`)

Lane 3:
- The page file: **no `<button>` without `type="button"`; both forms have `method="dialog"`, `autocomplete="off"`
  and no `action`**; no `<script>` without `src`, no `on*=`, no `style=`, no `<iframe`, nothing from another
  origin; every number in a sentence that states a limit or threshold equals its token (the sentences that report
  a measured example are listed by wording id in the test); every text input has a `maxlength`; the three yearly
  inputs have `min` and `max`.
- The ten page scripts pass the privacy scan of 7.1 (the privacy claim as code).
- Wording: `message()` has an entry for every id the scripts use and no unused entry; `PICTURE_MARKER` equals the
  entry `W-B41`; no entry of `MESSAGES` or `GUIDES` contains "best", "number one", "trusted by", "the only" or
  "the first"; `guideFor` gives the general steps for a mail app that is not in `verifiedGuides`, the named steps
  for one that is, the iPhone's general steps for `iphone`, and W-G14 last in every case.
- The page driven on `FakePage` with fakes for `clipboard`, `images`, `look`, `shrink`, `readFile`, `objectUrl`,
  `later`: typing a name fills the source block with the builder's output; the example button and the clear
  button; an invalid website shows its error and the rest still builds; a LinkedIn box with another site's address
  shows W-B29; with `mail_app` `thunderbird` the choice `mailapp` is hidden, `inline` is selected, the status
  region holds W-B79 and "Copy the signature" is disabled; delivery `hosted` keeps the copy buttons disabled until
  the address is https, and the meter shows two per-email lines for `gmail` and one for `thunderbird`; delivery
  `mailapp` shows the steps box, and after a copy the status is W-A11; the meter's facts for no picture; the
  yearly line appears only with a number typed. SHRINK with a fake engine: a paste calls `analyse`; the report
  lists lost words and removed links; with `hiddenBytes` above 0 the result shows W-S62b and no "before" figure;
  `ok: false` shows the matching error; a throwing fake shows W-S14.
- `copyRich` with a fake `env` whose `execCommand` fires a fake `copy` event: the two `setData` calls carry the
  exact strings and the listener is removed afterwards; when `execCommand` returns false and a fake
  `ClipboardItem` exists, the second path is used; with neither, `'failed'`.

The finishing step, `signature-invariants.test.ts` (needs all lanes):
- **The builder invariant**: for every layout, both social styles and every delivery,
  `serialize(sanitize(buildSignature(...)))` equals the builder's output; `lint` on it reports nothing above
  "info" for the example data with delivery `hosted` and `mailapp`, and exactly L4 for `inline`.
- `previewDocument(buildPreview(...))` holds no `http` address at all.
- `MESSAGES` has an entry `W-L<id>` for every id in `RULES`, and one for every step id, refusal code, `reason`
  and picture note of 7.3.
- No published signature file still contains "signature: not built yet".

The recorded browser run (not in the repository; results into the README changelog), on a staging-mode build
served with the site's headers, in Chromium at 320, 375, 390, 1280 and 1366 x 768:
- no policy violation in the console, and the preview causes **zero** blocked requests;
- the preview frame exists, `getAttribute('sandbox') === 'allow-same-origin'`, nothing runs in it;
- **with JavaScript off: type a name, press Enter, click each button: zero requests and the address does not
  change**; the same with JavaScript on;
- copy by button delivers the exact string (read back unsanitised);
- a 600 x 200 PNG and a 1,200 px photo are resized, with the byte counts recorded; **a JPEG with orientation 6 and
  a GPS block comes out upright with no `Exif` bytes; a small JPEG with a GPS block that is kept as the original
  comes out without them too**; a see-through photo stays a PNG;
- paste of a rich signature and of HTML source; the hostile sample pasted: nothing runs, no request leaves;
- the look check rejects the wrong minifier and the nine cases of experiment 9;
- no sideways scrolling at 320 px; keyboard order through the tabs and the form.

Firefox and Safari are not on this machine: those two are in the owner's manual checks.

---

## 9. Manual checks only the owner can do

For each, use the staging page. "Record" means: what you saw, the app version, and a screenshot if it differs.
Checks 2, 5 and 6 decide whether "I add it in my mail app" stays the default way to add a picture (decision 18);
each confirmed fact unlocks one entry of a `SIGNATURE` list (GO-LIVE section 22 says which).

1. **Gmail's limit (VERIFY AT SOURCE).** Open https://support.google.com/mail/answer/8395 and read the sentence
   about the number of characters, and whether it says what counts. Then in Gmail on the web: build a signature
   that the meter puts just under 10,000 characters and one just over (a long disclaimer does it), paste each into
   Settings, Signature, and press Save. Record: whether the long one is refused, the exact error text, whether the
   short one is accepted, **and by how much Gmail's own count seems to differ from the meter's** (find the length
   at which Gmail starts to refuse). This settles W-M40.
2. **Gmail, paste and picture.** Paste a signature with the picture marker. Record the menu path you actually used
   (the guide's names are unverified: Settings gear, "See all settings", "General", "Signature", "Create new",
   "Save Changes"). Replace the marker with the downloaded picture using the editor's image button. Record: the
   size choices Gmail offers and which one shows the picture at the size of the preview, and, in a message sent to
   another account, whether the picture's address is a Google address (linked) or the picture is attached. This
   settles W-G2 and W-M13/W-M14 for Gmail.
3. **Gmail, picture on a website, names in boxes.** Paste a signature with a hosted https picture and links as
   names in boxes. Send it to yourself. Record: colours, link colours, the boxes' borders, spacing, in light and in
   dark theme, on the web and in the Gmail app on a phone; **and, from the received message's source, whether the
   picture is still a link or has become an attachment** (this decides whether `gmail` may join
   `keepsLinkedPictures`). Record whether Gmail shows a download button over the picture.
4. **Gmail and `data:` pictures.** Paste any signature with a `data:` picture. Record whether Gmail shows the
   picture. The page says it does not (data read in code, tested by others in 2020 and 2024).
5. **Outlook for Windows (classic), paste.** File, Options, Mail, Signatures, New, paste. Record the path, then
   send a message to another account and record: the look of each of the five layouts; whether the boxes have
   their borders and the button cell is filled; whether fonts fell back to Times New Roman anywhere; line spacing;
   **and, for a signature with a hosted picture, whether the received message carries the picture as a link or as
   an attachment.**
6. **Outlook classic, picture.** Insert the downloaded picture at the marker. Record **where the picture button
   is** in the signature editor, and **whether the picture is shown whole** (not clipped to a line). Send. In the
   received message's source, record whether the picture is an attachment inside the message (`cid:`) and its size
   in bytes compared with the downloaded file (the notes hold conflicting reports that Outlook re-compresses
   pictures). Repeat with Windows display scaling at 125% or 150% and record the displayed size and whether
   dragging a corner fixes it. This settles W-G5, W-M13 and W-M13b for Outlook.
7. **Outlook classic, `.htm` file.** Make a placeholder signature, close Outlook, open that signature's `.htm` in
   Notepad and replace everything between the body tags with what "Copy the HTML" gives. Record whether Outlook
   shows and sends it, what the plain-text and rich-text copies hold, and whether roaming signatures overwrite it.
8. **Outlook classic, a cleaned Word-made signature.** Take a signature made in Outlook's own editor with a
   picture, open its `.htm` in SHRINK, download the result with its picture file, put both back, send. Record any
   difference in the picture's size or the text's spacing against the original, once with the clean-up alone and
   once with "Remove settings that Word uses only while editing" ticked. **Also record the size of a sent message
   with the original signature and with the cleaned one** (this tests the statement that the hidden data is not
   sent). Until this passes, no sentence may say the clean-up is safe for Outlook.
9. **New Outlook for Windows, Outlook on the web, Outlook.com.** Settings, Accounts, Signatures: paste; record the
   path, the look, **what happens to a hosted picture (kept as a link or turned into an attachment, read from the
   received message's source)**, how a picture is added in the signature box, and whether a large signature brings
   up the "draft is larger than the maximum allowed length" message.
10. **Outlook for Mac** and **Apple Mail on a Mac.** Paste; record the path and the look, **and for a hosted
    picture whether the received message has a link or an attachment**. Apple Mail: untick "Always match my
    default message font" if it exists under that name (record the real label). Drag the downloaded picture to the
    marker; send; record whether it arrives inside the message and at what size (the notes say Apple Mail ignores
    the width on embedded pictures: this is why the mail-app picture is made at 1x). Record the highest `V` folder
    number under `~/Library/Mail/`.
11. **iPhone.** Settings, Apps, Mail, Signature (record the real path on your iOS version). Email yourself the
    signature, select it in the received message by dragging the handles, copy, paste, shake to undo the
    formatting change. Record whether the formatting and the picture survive, and whether the phone number, the
    address and date-like text get their own links or colours.
12. **What a paste really contains.** Copy a signature (a) from Outlook classic's signature editor, (b) from a
    sent message in Gmail, (c) from Apple Mail, and paste each into SHRINK. Record, from the report: the picture
    kinds (`file:`, `cid:`, `https:`, `data:`), the hidden Office bytes, any words listed as lost, and whether
    the look check passed. This settles gap 7 of the size notes and the wording W-S22 to W-S25.
13. **Thunderbird.** Account Settings: paste the HTML into "Signature text" with "Use HTML" ticked, once with a
    hosted picture and once in "Inside the signature's code" form. Send. Record whether the second arrives as an
    attachment in the message and the first as a link (the code says so). **Also choose the downloaded `.htm`
    with "Attach the signature from a file instead" and record what is sent** (the file is a whole HTML document).
14. **Dark mode.** View the received test messages in dark mode in Gmail (web, Android, iPhone), Outlook (classic,
    new, phone) and Apple Mail. Record legibility of text, links, boxes, the button and a transparent logo; **and,
    per mail app, whether a signature with text colour `#333333` stays readable** (decision 16).
15. **Other browsers.** In Firefox and in Safari (Mac and iPhone): press each copy button and paste into the mail
    app; record whether the pasted signature is intact and which path the status line reports. Pick a large phone
    photo on an iPhone and record that the page stays responsive. On an iPhone with iOS 15.0 to 15.3, if one is at
    hand, paste a signature into the Shrink tab (the `Object.hasOwn` guard).
16. **The Microsoft 365 limit** (already read at the source on 2026-12-15): re-open
    https://learn.microsoft.com/en-us/exchange/security-and-compliance/mail-flow-rules/mail-flow-rule-actions and
    confirm the sentence "The maximum length is 5000 characters, including tags" is still there on the ship day.
17. **Gmail and mailbox storage (VERIFY AT SOURCE).** Open https://support.google.com/googleone/answer/9312312 and
    confirm that Gmail messages and attachments count toward storage. This settles the Gmail part of W-M23, W-M25,
    W-D7 and W-F4.

Every install-guide step whose menu names come from a search summary stays marked in the wording file until checks
2, 5, 9, 10 and 11 have been done; a mail app is added to `SIGNATURE.verifiedGuides` when its check is done, and
until then its guide is the general one (W-G0, W-G0b).

---

## 10. Later: what was moved out of version 1, and version 2

### 10.1 Moved out of version 1 (ruling R2), with what the critics established for each

Each is a small round of its own; none is built now. The fixes written here are part of the design, so that the
later round does not repeat the faults the critics found.

| Item | What to build, including the recorded fixes |
|---|---|
| **Save my details as a file / Open a details file** (first in line) | Two buttons in the form head: download `email-signature-details.json` with the form values (no picture); a file input read with `File.text()`, every value passed through `normalizeFields`. Needs no browser storage and no privacy sentence. Today a visitor who changes a phone number next month types everything again. |
| `inline-styles` (move style rules onto the elements, drop the style block) | Selectors supported: `tag`, `.class`, `tag.class`, `a:link`, descendant combinations. **Not applicable when any selector was skipped** (its declarations would be lost when the block goes). Only if the result is smaller, else off with a note. Needed where style blocks are dropped; clears L10. |
| `image-attrs` (write `width`, `height` and `alt` on pictures) | **Per picture, not all or nothing.** Write sizes only where both are known and equal the picture's box in the baseline snapshot within 1 px; never for a linked picture whose size the page cannot know. `display:block` only when the picture is the only content of its cell or link, or as its own step that is labelled as changing spacing. Layer 1 of the look check must then ignore picture sizes (`sameContent(a, b, { ignoreImageSize })`), and the preview must draw attached pictures (`serialize(s, { preview, imageSrc })` with a `blob:` URL in baseline and candidate alike), or the check rejects the step it guards (measured by the critic). With it: an alt-text box per picture. |
| `outlook-only` (remove every remaining `mso-` declaration) | Label must say it concerns the **readers'** program too: `mso-line-height-rule` and `mso-table-lspace` are read when a reader opens the email in Outlook, whoever sent it. |
| `tracking-pixels` (remove pictures matched by T1) | Lists the hosts first; the visitor's company may rely on them. Needs `removeImages` and a look check that expects the removed pictures. |
| `freeze-gif` (first frame of an animation) | The animation is gone; say so. Measured: 171,232 bytes to 5,549 as a GIF frame. |
| The other findings | L3, L8, L12, L14, L15, L19 to L28, L31, L33 to L35, L37, each with a constant in `SIGNATURE` for any number it uses (for example the 32 px of L14). |
| Two-letter coloured squares | **Not planned.** If ever wanted: labels that repeat no network's mark (never a lower-case "in" on blue), and a `title` on each link. |
| Smaller ideas | A handle instead of the network's name for X, Instagram, GitHub and TikTok; right-to-left signatures; a second picture; `.eml` input; Apple Mail `.mailsignature` export; unwrapping tracking links; a `check:deploy --signature` option; a saved form in the browser with an off switch (needs a privacy sentence, since the site stores nothing but the session cookie today). |

### 10.2 Version 2 (designed, not built; each item is the owner's decision)

| Item | Design | Decisions for the owner, with the recommended default |
|---|---|---|
| **Hosted pictures for signed-in accounts** | R2 only, no migration: key `sig/{userId}/{id}.{png|jpg}` with `customMetadata` (bytes, width, height, created); listed with `bucket.list({ prefix })`; served by a new branch of `src/routes/images.ts` at `/i/sig/{userId}/{id}.{ext}` after the suspended-owner check; `sig/` added to `accountPrefixes` so account deletion empties it; upload route `POST /api/signature/images` with the own-origin rule, PNG or JPEG only, checked from the bytes; the page uploads the **already optimised** file. A Worker switch `SIGNATURE_ENABLED` in `FEATURE_FLAGS` and `wrangler.toml` (three sections). The page's privacy sentence changes for this step only. | Retention: kept while the account exists, deleted with it (default), not tied to a paid plan, because every email already sent points at the file. Limits: 100 KB per file, 20 files per account (default), numbers in `src/config.ts`. Who may use it: any signed-in account (default) or paid plans only. **Faces**: the existing upload check refuses faces, and Terms 4b promises an uploaded logo "shows no person, no face"; a headshot is a face. Default: a separate rule for signature pictures that allows the uploader's own face, with a confirmation tick box, and no AI face check. Abuse: a report link that works without the `ai` feature (new, small: a public form to the support address with the image URL), suspension takes the file offline as today. Cache: today's longest `max-age` is one day; signature pictures need a longer one (default 7 days) and the README's known gap about cached copies applies. Terms and Privacy sentences: drafts W-V1 to W-V4 in the wording file. Even then the meter keeps showing both cases for mail apps not confirmed to keep links. |
| **Measuring the remote pictures of a pasted signature** | New route `GET /api/tools/signature/probe?url=` built from `probeImage` (`src/inspect/image.ts`) and `bumpCounter`; `requireSameOrigin`; per-client hourly cap from `tool_usage` (no migration); the page sends only the picture addresses, one by one, after the visitor presses "Measure the linked pictures". | It ends "nothing leaves your browser" for that button: the page, the FAQ and the privacy policy must say that the picture addresses are sent to our server, which requests them (drafts W-V5, W-V6). Default: build it only together with hosted pictures, behind the same switch, with Turnstile after 5 uses per hour like the Open Graph checker. |
| **Team signatures from a CSV** | The existing bulk engine: one row per person, the layout and options fixed by the account, output a ZIP of `.htm` files plus an install sheet. A signature row is an HTML string, so no browser time is used. | Price: 1 credit per signature (the November plan) or free for paid plans (default: 1 credit). Needs hosted pictures first. |
| **Banner slot** | An optional last row with one hosted banner image, drawn by the existing "Email images" (a signed image URL), linked. | Only with hosted pictures. Banner bytes must be shown by the meter with both cases. Default: after the three above. |
| **Real social icons on linktocard.com** | Small PNG files served by us for ever. | Brand marks of other companies: the site's rule today is "no icon here is, or may imitate, the logo or mark of another company". Default: do not build; keep words and names in boxes. **Round 2 (2026-12-16): built at the owner's request, staging only, as `spec-round2.md` describes (icon route `/i/s1/`, logos only where the brand rules allow).** |

---

## 11. Risks, and the decisions only the owner can make now

### 11.1 Risks

1. **Not tested in any real mail app.** The layouts, the boxes and button cells and the cleaned Word HTML were
   rendered in Chromium only. Section 9 is the gate; until then no sentence on the page says "works in" a mail app.
2. **Facts about mail apps are mostly search summaries.** Gmail's 10,000 characters and what counts, every menu
   name except Thunderbird's, what each app does with a pasted or inserted picture, whether a pasted link stays a
   link. The spec isolates them: marked sentences, the general guide, the "both cases" meter lines, and the four
   lists in `SIGNATURE` that a manual check unlocks.
3. **The default picture path depends on the visitor following three steps.** In version 1 the pasted signature
   never contains the picture outside Thunderbird. A marker left in place is sent as the words "[Put your picture
   here]". The steps box, the status after copying, the caption under the preview and the guide all say so, but a
   visitor can still miss it. Every competitor that takes uploads avoids this (2.3 item 2).
4. **Outlook's picture instructions (VML) are always removed** by the clean-up (5.2). Possible size change of
   pictures on scaled Windows displays. Untested. Decision 17.
5. **The clean-up is not look-checked.** It removes background pictures, every at-rule, style rules it cannot
   keep, ids (so `#id` rules stop matching), unknown elements and unusable pictures. It lists what it removed,
   including lost words and links, but only the visitor can compare the preview with the original.
6. **Cleaning Word HTML may not make emails smaller.** The hidden data was not in the Outlook emails measured. The
   page says so and gives no "before" per-email figure. Manual check 8 measures it on a real message.
7. **The parser is not a browser.** Badly broken markup may be nested differently from how a browser shows it.
   Security does not depend on this (5.2); fidelity might.
8. **The look check runs in the visitor's browser engine**, not in Word's. It sees no `mso-` property at all, which
   is why `editor-css` is off by default.
9. **Every per-email figure assumes the mail app sends the signature as built.** How Gmail, Outlook or Apple Mail
   re-write a pasted signature was not measured; the page says so (W-M26).
10. **Clipboard in Safari and Firefox is unmeasured.** The `copy` event path is old and widely supported, and
    there are two fallbacks, but only Chromium was measured. Manual check 15.
11. **Safari 15.0 to 15.3 depends on the `Object.hasOwn` guard.** It is tested in Node with the method deleted, but
    no such browser is on this machine. Manual check 15.
12. **Canvas output differs by browser.** JPEG bytes and resampling quality in Safari and Firefox were not
    measured; the page shows the real bytes of whatever was produced, so the numbers stay true.
13. **`@pdf-lib/upng` is a fork packaged in 2019** (version 1.0.1). It gave 3,894 bytes where UPNG.js 2.1.0 gave
    3,754 for the same step. It is already shipped in the PDF bundle. Alternative if it disappoints on real logos:
    vendor UPNG.js 2.1.0 (MIT) as a source file, which would be the first third-party source file checked into
    `site/src-browser/`.
14. **Two more downloads on this page** (26.6 KB and 24.1 KB gzipped), loaded only when needed. The server sees
    that they were fetched; the privacy text says so.
15. **Large inputs on phones**: 5 MB of HTML and 30-megapixel photos are allowed in; the output canvas is capped at
    1,000,000 pixels and the HTML at 200 levels and 50,000 elements, but this page was not timed on a phone.
16. **"Nothing you type is sent to us" has three routes that would break it silently**, each guarded: the preview
    (it must make no request: preview serialisation, the recorded run with zero blocked requests); the page
    scripts (the forbidden-word scan); and **form submission** (a plain form would send every field to our server
    in the address: `method="dialog"`, `type="button"`, the submit guard, a page test and the recorded run with
    JavaScript off). A later change that renders unsanitised input, or adds a submit button, would break the
    promise without any visible error.
17. **Names in boxes look plain** next to competitors' icons, and nine of them add 4,134 characters.
18. **Search**: a query for "signature" on the home page will also find the "Signed URLs" tile, and the reverse.
19. **Search demand for the size features is close to zero** (40 a month for "email signature checker"); the page
    competes for "email signature generator/maker" (18,100 each, estimates) against HubSpot, CodeTwo and others.
    The size and shrink features are the difference, not the traffic source.
20. **The 37-message and 7-file samples behind several numbers are convenience samples.** They justify thresholds
    in the config comments; on the page they appear only as "in the emails we measured" and "the seven files we
    measured", never as statistics about signatures in general.

### 11.2 Decisions for the owner (the build proceeds on the default)

| # | Decision | Default the build proceeds on |
|---|---|---|
| 1 | Approve, change or reject each sentence in the wording file (start with `SIG/wording-key.md`). | Staging only, every sentence recorded as NOT APPROVED in the README changelog. |
| 2 | The tile's column: (a) "PDF & documents", last (11th there); (b) "Images & previews" next to "Email images" (13th in the longest column); (c) a new "Email" column (changes pinned titles, order and the grid CSS). | (a) |
| 3 | The pictogram: reuse `envelope` through a named exception, or draw a new one (for example an envelope with a pen stroke). | Reuse `envelope`. |
| 4 | The tile's name "Email signature maker", phone name "Email signature", description "Build, measure and shrink". The page itself is titled "Email signature generator". | As written. |
| 5 | Social links: words, or names in bordered boxes in the signature's accent colour. No coloured squares, no brand colours, no logos. | As written. |
| 6 | The yearly estimate: "days per year" prefilled with 230 (an editable assumption), or empty. "Emails per day" is always empty. | Prefilled 230, labelled as an assumption. |
| 7 | A picture inside the signature's code (`data:`), for Thunderbird only, where it replaces "I add it in my mail app". | Included. |
| 8 | Two new browser bundles, and `@pdf-lib/upng` 1.0.1 declared as a development dependency (already installed). | Yes. |
| 9 | A Terms sentence and a Privacy sentence for this tool (drafts W-X1, W-X2), inside `feature:signature` with their own date. They move pinned legal tests and dates. | Drafted, **not applied** in version 1's staging build; applied in the round that takes the tool to production, after approval. |
| 10 | Lines about the tool in the footer and on the pricing page. | None in version 1. |
| 11 | Showing Gmail's 10,000-character line before check 1 of section 9 is done. | Shown worded "is reported to" (W-M40); changed to the verified wording after the check. |
| 12 | Install guides whose menu names are unverified. | Each mail app shows the general steps (W-G0, W-G0b) until its manual check is done and it is added to `SIGNATURE.verifiedGuides`; Thunderbird's guide (read in its code) is shown in full. |
| 13 | Production. | Not before section 9 is done and the wording is approved. |
| 14 | Version 2 items and the "later" list (section 10). | None is built. |
| 15 | **No line or link of ours in the free signature**, and the page promises it (W-A7, W-F11, W-F12). The November plan (section 4.3) listed "Remove the made with line" as part of the paid upgrade; this default gives that up. | No line, as the research recommends; the paid step later is hosting and team signatures. |
| 16 | Default text colour: `#666666` (reads on dark backgrounds without help, paler on white than competitors) or `#333333` (stronger on white; relies on mail apps lightening dark text, which is unverified). | `#666666` until manual check 14 is done. |
| 17 | **The clean-up always removes Outlook's own picture instructions** (it cannot keep any comment content safely). The research ranks this as an "ask first" step and it is untested in Outlook. The alternative is to refuse Word-made signatures that hold such instructions. | Always removed, stated on the page (W-S32) and listed in the report; manual check 8 before production. |
| 18 | **"I add it in my mail app" as the default way to add a picture.** It rests on steps and on facts about Gmail and Outlook that are unverified (checks 2, 5, 6). | Default on staging. For production: a mail app whose check fails is taken out of `SIGNATURE.mailAppPictureApps`, and it then offers only "It is on a website". |
| 19 | SHRINK's first version: the clean-up plus seven optional steps; five more steps and "save my details as a file" wait (10.1). | As written. |

---

## 12. Experiments

Experiments 1 to 5 were run for the draft on 2026-12-16, headless Chromium 157.0.8103.78, a local page served
with the exact `Content-Security-Policy` line of `site/public/_headers` plus the other three headers. Scripts:
`SIG/scripts/spec/run.mjs` (server and driver), `page.mjs`, `proto-core.mjs`, `proto-html.mjs`, `look.mjs`,
`hostile.html`. Results: `SIG/scripts/spec/out/results.json`; screenshots `out/t-light.png`, `out/t-dark.png`,
`out/t-phone.png`, `out/hostile-clean.png`; bundles `out/signature-html.js`, `out/signature-png.js`. Experiments 6
to 12 were run for this final version the same day and re-run once with the same results apart from timings.
Scripts: `SIG/scripts/final/node-exp.mjs` (Node), `browser-exp.mjs` (the same Chromium and policy),
`proto-core2.mjs`, `look2.mjs`. Results: `SIG/scripts/final/out/node-results.json`, `out/browser-results.json`,
screenshot `out/social-styles.png`. What `SIG/research/csp-chromium.json` already established was not repeated.

| # | Question | Result |
|---|---|---|
| 1 | Do the layouts render as intended? | Yes, in a sandboxed `srcdoc` frame under the policy. All five layouts with links as words: widths 274 / 198 / 368 / 294 / 286 px at a 600 px frame; in a 375 px frame only `divider` re-flowed (351 px) and nothing overflowed. Button cell 93 x 30 px. Accent bar 4 px wide, full row height. A local picture (128 px source) displayed at 64 x 64. On `#121212` every text stayed readable with unchanged colours (screenshot). (The draft's coloured squares also rendered; they are not built.) Real mail apps: not tested. |
| 2 | Does our own string reach the clipboard unchanged? | `copy` event with `setData('text/html')` and `setData('text/plain')`, started by `document.execCommand('copy')` in a click handler with an empty selection: the command returned true; read back unsanitised, the HTML was the same 2,287 characters and the plain text the same 38. `navigator.clipboard.write` with a `ClipboardItem`: succeeded; read back unsanitised it was 2,341 characters: Chromium wrapped it in `<html><head></head><body>` and added `<tbody>` (54 characters), content otherwise the same. So the event path is the exact one and the item path the fallback. Firefox and Safari: not measured. |
| 3 | Does parsing hostile input run anything? Does the sanitised preview show? | `DOMParser.parseFromString` and `<template>.innerHTML` on the hostile sample: no script ran and the test server saw 0 requests. The **raw** sample in a sandboxed frame: no script ran, but 8 requests left the frame. The sample through the `htmlparser2` sanitiser (6.6 ms in the browser) and shown in preview form: no script, **0 requests**, the kept text visible, 0 event-handler attributes, the one surviving link's `href` shown as `#`, and sanitising the output again returned the same string. The critic ran fourteen more hostile documents on the prototype: no script, handler, forbidden scheme, CSS loader, `id` or `name` survived (`SIG/critique-codebase-and-security/repo/_crit/hostile-results.json`). |
| 4 | Can PNG colour reduction run under the policy, and what does it give? | `@pdf-lib/upng` 1.0.1 bundled with esbuild: 71,559 bytes (24,149 gzipped), no WebAssembly, no `eval`; loaded with `import()` and ran. Research logo 600 x 200 (27,868 bytes) at 240 x 80: 256 colours 3,894 bytes (17 ms), 64 colours 2,227, all colours 7,229; canvas PNG 10,044; JPEG 0.8 on white 3,910. At 120 x 40: 2,192 / 1,131 / 2,910; canvas PNG 3,989; JPEG 1,962. At 600 x 200: 9,986 / 5,898 / 21,188; canvas PNG 35,725; JPEG 12,593. Decision D10: use it. |
| 5 | Does the look check catch the glued-words failure? | Yes (draft version of the check): `text` differed ("Alex Example" became "AlexExample") and one block was 4 px narrower; the pure text comparison differed too. The block-edge minifier: no difference. A one-digit colour change: `style`. A 4 px padding change: `block-box`. A real Word signature file (47,407 bytes; 7,731 after cleaning) and the hand-made Outlook fixture, each compared with the research clean-up: no difference. In Node, cleaning alone reduced the 7 real Word files by 78.6% to 89.2% with the same text as the research clean-up on all 7. |
| 6 | What does the final builder emit (labels, extra line, names in boxes, marker without line height, preview form)? | Sizes in 3.3 (`node-results.json`, key `builder`): the word examples are byte-identical to the draft's; everything on with three names in boxes 3,579 to 3,857 characters (compact 1,859); a box costs 582 characters first in its row and 399 after; the preview holds only `href="#"`, no `target`, and `tabindex="-1"` on 6 of 6 links. |
| 7 | Do names in boxes and the marker render? | Yes (`browser-results.json`, key `render`; screenshot). Box cell 62 x 23 px for "LinkedIn", border `rgb(37, 99, 235)` 1 px, no background; three boxes on one row, nine on three rows; `side` 274 px wide with three and 280 px with nine; `divider` with nine 403 px at a 600 px frame and 356 px at 375 px; no overflow in any case. The marker 108 x 12 px. No console message. Real mail apps: not tested. |
| 8 | Can a form on the page send what was typed? | A plain `<form>` with a name and an email field, Enter pressed in a field: `GET /f-plain?name=Secret+Name&email=a%40example.com`, with JavaScript on and with JavaScript off. The same form with `method="dialog"`: no request and no change of address after Enter and after a click on its button (a submit button), in both cases. Fields outside any form, with a `type="button"` button: no request. |
| 9 | Does the final look check catch what the draft's missed? | Yes (`browser-results.json`, key `look`): all nine cases of 5.5 are reported, the four controls are not. |
| 10 | Does the HTML bundle run without `Object.hasOwn`? What else in the bundles is newer than Safari 15.0? | Without the method the draft's bundle throws "Object.hasOwn is not a function" on `<p class="x">a</p>`; with the guard defined it returns the tree. One `Object.hasOwn(` call in the HTML bundle; scanned with the `LATER_METHODS` patterns, nothing else in either bundle. |
| 11 | How fast is the shape pre-pass, and how deep are real signatures? | 5 MB of nested `<div>` (1,000,000 levels): 163 and 286 ms in two runs; 200,000 nested `<span>` with closings: 71 and 90 ms; a 5 MB attribute 13 to 18 ms; 200,000 attributes 25 to 31 ms. Real inputs: 7 Word files up to 13 levels and 106 elements; 32 competitor outputs up to 18 and 61; 37 Outlook bodies up to 45 and 1,668. Parsing a document at both caps: 66 and 76 ms. |
| 12 | What does exact quoted-printable give on our own output? | 7.9% to 8.8% more than the UTF-8 bytes on the fifteen prototype outputs (for example 1,798 to 1,953); 13.3% with an Arabic name and title (1,817 to 2,059); 15.1% with Cyrillic (1,834 to 2,111). The draft's constant of 7.5% was low for all of them. |

---

## 13. Critique points not accepted, or applied differently

Every blocker and major point of the two critiques was checked against the code or the notes and applied; the
list of what was done for each is `SIG/spec-changes.md`. These are the exceptions.

1. **"Cut the `bar` layout" (product critic, fields).** Not accepted: ruling R2 keeps five layouts, the brief asks
   for layouts that differ structurally, and `bar` does (a filled `bgcolor` cell and the picture on the right); it
   is already in the prototype and measured (1,923 characters; experiment 1).
2. **"Cut the map link field" (same point).** Not accepted: it is one field and one branch the prototype already
   has, and without it the address can never be an explicit link (rule A16 of `client-rules.md` section 9).
3. **"`cleanText` removes U+200E and U+200F" (product critic) against "keep U+200C to U+200F" (security critic).**
   The security critic's version is used. The two marks cannot reorder text the way the overrides U+202A to U+202E
   can, which are removed; mixed-direction names need them.
4. **"The per-email 'before' uses H - D - notSentBytes" (product critic, blocker, step 1).** Applied more strictly,
   as steps 2 and ruling R1 require: when hidden Office data is present there is **no** per-email "before" figure
   at all, so no such subtraction is ever shown (4.1, 5.6).
5. **"`serialize(s, { preview, imageSrc })`", "`sameContent(..., { ignoreImageSize })`", the per-picture
   `image-attrs` rules, "`inline-styles` is not applicable when a selector was skipped", `SIGNATURE.lintManyImages`,
   `lintUnlinkedImagePx`, `lintMaxBorderPx`.** Not in version 1 because the steps and findings they belong to were
   moved to "later" by ruling R2; each is recorded with its item in 10.1.
6. **"Keep the filled squares with other labels" and "a handle instead of the network name" (product critic,
   options).** Ruling R2 drops the squares entirely; the handle is in 10.1.

---

## 14. Work orders

One per step or lane. A builder gets its work order plus this spec and the wording file. Rules for all of them:

- Work only in `/home/user/My-Coding-Projects/linktocard`. Read `README.md` first and `CLAUDE.md` of the workspace.
- Write only the files your work order lists. If you need a change in another lane's file, stop and report it.
- Lanes work in a git worktree made from the commit named in the order (`git worktree add`), with dependencies
  installed there (`npm ci`). Commit to your branch; do not push, do not deploy.
- No headless-browser package, no other payment processor, no migration, no model identifier, no secret, no
  private email address, no `localStorage`. Limits only in `src/config.ts`.
- Every sentence a visitor can see comes from `SIG/wording.md` by its id, unchanged. If a sentence is missing, add
  a draft with a new id to your report; do not invent wording silently.
- "Done" means the listed commands pass and your report says what you ran and what you could not check.

### 14.0 Scaffold (step 0, alone, first)

**Goal.** One commit on which `npm run typecheck` and `npm test` pass, with the feature `signature` on staging
only, the tile, the hub entry, the config and tokens, and stubs of every lane's files.

**Read.** Sections 1, 7.1, 7.4, 7.5 (front matter, ids, control names), 7.6, 7.2 and 7.3 (the export names the
stubs must carry); `SIG/research/codebase-map.md` (the recipe for adding a tool);
`SIG/critique-codebase-and-security/pinned-tests-green.diff` (the measured green diff of the pinned tests).

**Files.** Create: `scripts/signature-site-tokens.ts`, `tests/node/signature-site.test.ts`, and the stubs:
`site/public/assets/js/signature.js`, `signature-core.js`, `signature-meter.js`, `signature-lint.js`,
`signature-images.js`, `signature-look.js`, `signature-shrink.js`, `signature-clipboard.js`,
`signature-guides.js`, `signature-messages.js`, `site/public/assets/css/signature.css`,
`site/src-browser/signature-html.ts`, `site/src-browser/signature-png.ts`,
`site/pages/tools/email-signature-generator.html`. Edit: `src/config.ts`, `scripts/build-site.ts`,
`scripts/build-browser-bundles.mts`, `site/tools.catalog.ts`, `site/pages/tools.html`, `package.json`,
`package-lock.json`, and the pinned tests of 7.6.

**Provides.** `SIGNATURE` (7.4, exact keys and values); the tokens of 7.4; the feature `signature`; the two bundle
entries; stubs that export every name of 7.2, 7.3 and 7.5; a stub page that holds every id of 7.5 and the titles
W-T1, W-T2; hub wording W-H1 to W-H3; tile wording W-C1 to W-C3.

**Consumes.** Nothing from the lanes.

**Tests.** `tests/node/signature-site.test.ts` (7.4). It must pass on the stubs and on the finished tool.

**Done when** these pass, run from `linktocard`:
```
npm run typecheck
npm test
SITE_FEATURES=previews,signature npm run build:site      # the page and the thirteen files are in site/dist
npm run build:site                                        # no feature: no trace of the tool in site/dist
```
and the report lists every pinned test edited, with file and line.

### 14.1 Lane 1: core library (pair A; from the scaffold commit)

**Goal.** The builder, the meter and the findings as pure modules.

**Read.** Sections 3 (all), 4 (all), 5.3 block (4) (the 16 rules), 7.1 (rules for page scripts), 7.2, 7.3 (the
`SigModel` shape that `lint` reads), 8.2. Reference code: `SIG/scripts/final/proto-core2.mjs` (the builder; leave
out its `badge` style and its `title` attribute), `qpBytes` in `SIG/scripts/final/node-exp.mjs`.

**Files.** Overwrite: `site/public/assets/js/signature-core.js`, `signature-meter.js`, `signature-lint.js`.
Create: `tests/node/signature-core.test.ts`, `signature-meter.test.ts`, `signature-lint.test.ts`,
`tests/node/fixtures/signature/core/` (the ten expected strings of 8.2).

**Provides.** Every export of 7.2, exactly as written there.

**Consumes.** Only data shapes: `limits` (the `SIGNATURE` object of 7.4; tests import it from `src/config.ts`) and
`SigModel` (7.3; tests write models by hand). No import from another lane's file.

**Done when** these pass:
```
npx vitest run -c vitest.node.config.ts tests/node/signature-core.test.ts tests/node/signature-meter.test.ts tests/node/signature-lint.test.ts tests/node/page-scripts-safari15.test.ts
npm run typecheck
```
and the ten fixture strings equal the files in `SIG/scripts/final/out/templates/` byte for byte.

### 14.2 Lane 2a: the HTML bundle (pair A; from the scaffold commit)

**Goal.** Parse, clean, weigh, inspect, reduce and write back signature HTML without a DOM, in one bundle that
also runs in Node.

**Read.** Sections 5.1, 5.2, 5.3 blocks (1) and (2), 5.5 (the six tree steps and layer 1 of the look check), 7.1,
7.3, 8.3. Reference code: `SIG/scripts/spec/proto-html.mjs` (the sanitiser prototype; it predates the rules on
`url.href`, `head`, `st1:`, the loss report, the caps and `Object.create(null)`: follow the spec where they
differ), `shape()` in `SIG/scripts/final/node-exp.mjs`, `SIG/scripts/size-cleaner.js` (the Office clean-up rules),
`tests/node/client-pdf.test.ts:81-150` (how a bundle is tested).

**Files.** Overwrite: `site/src-browser/signature-html.ts`. Create: `tests/node/signature-html.test.ts`,
`tests/node/fixtures/signature/html/` (hand-written fixtures only, 8.3).

**Provides.** Every export of the lane 2a block of 7.3. The first statement of the file is the `Object.hasOwn`
guard of 5.2.

**Consumes.** `SigLimits` as a type from `src/config.ts`; `htmlparser2` (`parseDocument`, `Tokenizer`). Nothing
from another lane.

**Done when** these pass:
```
npm run build:browser
npx vitest run -c vitest.node.config.ts tests/node/signature-html.test.ts tests/node/client-pdf-pages.test.ts tests/node/client-pdf.test.ts
npm run typecheck
```
and the report gives the bundle's size and the time of the shape test.

### 14.3 Lane 2b: pictures, the rendered look check, the pipeline (pair B; from the commit that holds lanes 1 and 2a)

**Goal.** Resize and re-encode pictures in the browser, compare two renderings, and run SHRINK's steps.

**Read.** Sections 3.7, 5.4, 5.5, 5.6, 4.1 (which kind a picture gets), 7.1, 7.3, 8.4. Reference code:
`SIG/scripts/final/look2.mjs` (`snapshot` and `compare`, to be carried over), `SIG/scripts/spec/entry-png.mjs` and
`page.mjs` (the PNG bundle and the canvas steps as measured), `site/src-browser/pdf-local.ts:241-400` (JPEG
orientation and metadata, to be re-implemented in plain JavaScript).

**Files.** Overwrite: `site/src-browser/signature-png.ts`, `site/public/assets/js/signature-images.js`,
`signature-look.js`, `signature-shrink.js`. Create: `tests/node/signature-images.test.ts`,
`signature-look.test.ts`, `signature-shrink.test.ts`, `tests/node/fixtures/signature/images/`.

**Provides.** Every export of the lane 2b blocks of 7.3.

**Consumes.** The lane 2a bundle through `deps.engine` only, by the names of 7.3 (`shape` is called inside
`sanitize`; `sanitize`, `serialize`, `inspect`, `weigh`, `reduce`, `replaceImage`, `textOf`, `sameContent`,
`REDUCE_ORDER`). `limits` as data. `@pdf-lib/upng` in the PNG bundle. Nothing from lanes 1 and 3.

**Done when** these pass:
```
npm run build:browser
npx vitest run -c vitest.node.config.ts tests/node/signature-images.test.ts tests/node/signature-look.test.ts tests/node/signature-shrink.test.ts tests/node/page-scripts-safari15.test.ts tests/node/client-pdf-pages.test.ts
npm run typecheck
```
and the report says which parts run only in a browser and were therefore not executed (the canvas path of
`optimiseImage`, `snapshot`, `renderSnapshot`).

### 14.4 Lane 3: the page (pair B; from the commit that holds lanes 1 and 2a)

**Goal.** The page file, its stylesheet, the wiring, the clipboard, the guides and the messages.

**Read.** Sections 3.1, 3.7, 4.2 to 4.5, 5.1, 5.3, 5.6, 6 (all), 7.1, 7.5, 8.1, 8.5; the whole wording file;
`SIG/research/codebase-map.md` sections 1.4 and 1.8 (house skeleton and components);
`tests/node/helpers/fake-dom.ts` lines 1-27 and `tests/node/ai-paid-flow.test.ts:108-221` (how a module page is
tested); `site/public/assets/js/chart-maker.js` (a house page with a form and a live preview).

**Files.** Overwrite: `site/pages/tools/email-signature-generator.html`, `site/public/assets/css/signature.css`,
`site/public/assets/js/signature.js`, `signature-clipboard.js`, `signature-guides.js`, `signature-messages.js`.
Create: `tests/node/signature-page.test.ts`. **Do not edit `tests/node/helpers/fake-dom.ts`.**

**Provides.** `start(deps)`; `copyRich`, `copyPlain`, `download`; `GUIDES`, `guideFor`; `MESSAGES`, `message`
(7.5). The page with every id and control name of 7.5.

**Consumes.** Lane 1's exports (real, merged). Lane 2b's exports by the names of 7.3, through `deps`: while lane
2b is not merged they are the scaffold's stubs, so the page test passes fakes for `images`, `look` and `shrink`
and must not depend on the real ones. Tokens of 7.4.

**Done when** these pass:
```
npx vitest run -c vitest.node.config.ts tests/node/signature-page.test.ts tests/node/signature-site.test.ts tests/node/page-scripts-safari15.test.ts
npm run typecheck
SITE_FEATURES=previews,signature npm run build:site
```
and the report lists every wording id used and any sentence that had to be added.

### 14.5 Finish (step 5, alone, last; on the commit that holds all four lanes)

**Goal.** The tool complete on one commit, documented, checked in a real browser, ready for review and for the
staging deploy that the lead does afterwards.

**Read.** Sections 7.7, 8.5, 9, 11, 2 (for the proposal); `GO-LIVE.md` section 21 (the model); the README's
changelog and "Licences and attribution".

**Files.** Create: `tests/node/signature-invariants.test.ts`, `docs/proposals/2026-12-email-signature-tool.md`.
Edit: `README.md`, `GO-LIVE.md` (add only; reword nothing that exists). Fix-ups in a lane's file are allowed here
only for a failing cross-lane test, and are listed in the report.

**Consumes.** Everything.

**Done when** these pass:
```
npm run typecheck
npm test
npm run build:dry
SITE_FEATURES=previews,signature npm run build:site
```
and the recorded browser run of 8.5 has been done on that build served with the site's headers, with its results
(byte counts, zero blocked requests, the JavaScript-off form check, the sandbox attribute, the orientation file)
written into the README changelog. The report ends with what was **not** checked: every item of section 9.
Do not run `npm run deploy:staging`: the lead does that after the review.
