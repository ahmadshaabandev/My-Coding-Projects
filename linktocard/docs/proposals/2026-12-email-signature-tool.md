# Proposal: the free email signature tool (version 1)

Status: **built, tested and checked in Chromium; not deployed.** Built on branch `signature-1216` (2026-12-16) from
the build spec `reports/email-signature-tool/spec.md` (version 1, final) at the repository root: the scaffold
`87e902d`, the owner's decision on the "made with" line `88df63c`, four lanes merged by `fe6f05b`, and the finishing
step (this file, `tests/node/signature-invariants.test.ts`, the README and GO-LIVE.md section 22). It is published
only by the site feature `signature`, which `deploy:staging` builds and `deploy:production` does not. Staging after
the review; production only with the owner's OK, after the wording is approved (every visitor-facing sentence is a
draft, **NOT APPROVED**) and after the manual checks of section 9 below (GO-LIVE.md section 22 is the checklist).

In this file `SIG` means `reports/email-signature-tool/` at the repository root (the spec's research notes, wording
and prototypes). A few evidence files the spec names (`SIG/competitor-shots/`, `SIG/competitor-outputs/`) stayed in
the research scratch folder and are not in the repository.

## 1. What it is

One page, `/tools/email-signature-generator`, with three parts:

- **BUILD**: a form (name required, everything else optional), five layouts, words or "names in boxes" for social
  links, one picture, a call to action and a disclaimer. Copy the signature, copy its HTML, copy a plain-text
  version, or download it as an `.htm` file.
- **SIZE**: a meter that is always on screen: characters and bytes of the HTML (exactly what the copy buttons give),
  each picture whose file the page has, the amount added to each email (both cases where the mail app decides), and a
  yearly estimate from the visitor's own numbers.
- **SHRINK**: paste a signature or open its `.htm` file; the page cleans it, lists what makes it heavy and what the
  clean-up removed (lost words, links and pictures included), runs seven optional steps each followed by a look
  check, and gives a lighter copy.

Everything runs in the visitor's browser: no account, no upload, no new server route, no Content-Security-Policy
change, no migration, no `localStorage`. Two helper files (the HTML engine, 89,971 bytes, 36,013 gzipped; the PNG
engine, 74,591 bytes, 25,081 gzipped) are fetched from our own site only when SHRINK or a PNG picture needs them.
Limits, the size guide and the four per-mail-app lists are `SIGNATURE` in `src/config.ts`.

## 2. In plain words

- **Cleaning Word HTML is about limits and tidiness; mailbox storage is saved on pictures.** The hidden data Word
  and Outlook keep in a signature file was not in any of the 37 Outlook emails measured, so removing it makes the
  file smaller and helps where characters are limited, but may not make emails smaller. The page says so (W-S62b) and
  gives no "before" figure per email, and never a yearly one, for a signature that holds such data.
- **Outlook's own picture instructions are always removed** by the clean-up (it cannot keep comment content safely),
  the page says so (W-S32), and **this is untested in Outlook.** A picture may come out at a slightly different size
  in Outlook for Windows (classic), above all on screens scaled to 125% or 150%. Manual check 8 tests it; until it
  passes, no sentence may say the clean-up is safe for Outlook.
- **In version 1 the pasted signature never contains the picture, except in Thunderbird.** The visitor adds the
  downloaded picture in the mail app at a marked place (three steps), or gives the https address of a picture that
  is already on a website. Every competitor that takes uploads puts the picture in the paste.
- **Nothing here has been tested in a real mail app.** Our output has been drawn in Chromium only.

## 3. The owner's decision on the "made with" line (2026-12-16)

The signature carries **no** "made with Link To Card" line, no link to us and no tracking picture. The owner's words:
"No need for "made with link to card" if this gives us an edge over competitors" (`SIG/owner-decisions.md`). This
gives up the November plan's paid "remove the made-with line" step; the paid step later is hosting and team
signatures (section 10 of the spec). It settles decision 15 below. The sentence that promises it on the page, W-A7,
is still a draft awaiting approval, as are W-F11 and W-F12.

**Replaced on 2026-12-18.** To the proposal of a small "Made with Link To Card" line, on by default and easy to untick,
the owner answered "Ok add it as you said": every signature now ends with that line, a link to `https://linktocard.com/`,
unless the visitor unticks it; W-A7 and W-F11 say so, and SHRINK still adds no line
(`reports/email-signature-tool/spec-round6.md` 2.14; README changelog, 2026-12-18 "The featured tool and the "Made with
Link To Card" line"). Decision 15 below is history.

## 4. The three blockers of the reviews, and their fixes

The two critiques of the draft spec raised three blockers (`SIG/spec-changes.md`, ruling R1). All three are fixed in
the build:

1. **`htmlparser2` calls `Object.hasOwn`, which Safari 15.0 to 15.3 lack, so SHRINK would break there.** The first
   statement of the HTML engine (`site/src-browser/signature-html.ts`) supplies `Object.hasOwn` when it is missing.
   Tested in Node with the method deleted, and both bundles are scanned for methods newer than Safari 15.0
   (`tests/node/signature-html.test.ts`, `signature-images.test.ts`). Not tested on a real Safari 15: manual check 15.
2. **A per-email "before" figure from a raw Word file overstated the saving.** The meter takes the hidden Word or
   Outlook bytes as an input; with any present there is no per-email "before" figure and no yearly figure (W-S62b,
   W-S64), and there is no "yearly saving" line at all. Recorded in Chromium: a Word-style signature of 6,018
   characters, 479 bytes of them hidden data, shows "We give no before figure" (README changelog, 2026-12-16).
3. **A picture on a website was treated as certainly not in the email.** It is measured in mode `either`: the
   meter shows both figures, "if your mail app puts the picture inside each email" and "if it keeps it on its own
   server and links to it", except for mail apps in `SIGNATURE.keepsLinkedPictures`, today Thunderbird only (its
   code says it keeps links). Manual checks 3, 5, 9 and 10 decide whether other mail apps join that list.

## 5. What is unconfirmed about storage

True and measured: a picture inside an email is sent coded, about 37% larger than the file, in every email that
carries the signature. Not confirmed:

- **That Gmail counts stored messages and attachments against the mailbox** (Exchange Online does: its quotas are per
  mailbox, read at the source). Gmail's part rests on a search summary: manual check 17 (W-M23, W-M25, W-D7, W-F4).
- **Which mail apps keep a pasted picture link** and which copy the picture into each email. Only Thunderbird is
  confirmed, in its code. Checks 3, 5, 9 and 10 read it from received messages.
- **What a mail service keeps on disk** for a message (one copy per mailbox, de-duplication or not): not measured.
- **Whether Outlook sends Word's hidden data** with each email: it was not in the 37 Outlook emails measured (a
  convenience sample). Manual check 8 measures a real message.
- **Every per-email figure assumes the mail app sends the signature as built.** How Gmail, Outlook or Apple Mail
  rewrite a pasted signature was not measured; the page says so (W-M26).

The yearly figure is arithmetic on the visitor's own numbers (emails per day, days per year prefilled with 230 and
labelled as an assumption), never a statement about signatures in general. No CO2, energy or deliverability claim.

## 6. Decisions for the owner (spec section 11.2)

The build proceeds on the default of each. Decision 15 is settled (section 3 above); the others wait for the owner.
Sections 6, 8 and 9 are copied from the spec unchanged, so a section number inside them is the spec's.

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

### The risks behind them (spec section 11.1)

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

## 7. The wording

Every sentence a visitor can see is a numbered draft in `SIG/wording.md`, **none approved**. The file as it was sent
is the one of commit `54a87c3` ("research notes, build spec and wording drafts", 2026-12-16); the page uses its
drafts unchanged, by id. The thirty to read first are in `SIG/wording-key.md` (the key list); the ids it names:
W-T1, W-T2, W-P1, W-P2, W-C1, W-C3, W-D5, W-A7, W-M10, W-M13, W-M14, W-M12, W-M17, W-M20, W-M22, W-M23, W-M25, W-M26, W-M30, W-M40, W-D7, W-F4, W-S40, W-S32, W-S62b, W-S36, W-B64, W-B65, W-A13, W-B61, W-B62, W-B67, W-B68.

The builders added drafts where a sentence the page needs was missing; they are listed, as drafts, at the end of
`SIG/wording.md` under "Added during the build": W-B42b, W-H4 and W-A14 (stage A; their text was not handed to the
finishing step), W-B82, W-B83, W-B84, W-F0, W-S70 to W-S77 (lane 3, in the code), and W-S59c, W-S59d, W-S78 and W-S79
(lane 2b, not in the code yet: W-S78 and W-S79 were drafted as "W-S70" and "W-S71" and renumbered because lane 3's
W-S70 and W-S71 are in the code). Two notes there need a decision: a singular form for W-B33b ("1 links"), and a
sentence after W-B18 on the page ('You can leave out "https://".') that is not in the wording file.

Not applied in version 1's staging build: the Terms and Privacy sentences W-X1 and W-X2 (decision 9).

## 8. Competitors: the feature matrix and both honest lists (spec section 2)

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

### Where version 1 is better (each with its evidence)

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

### Where competitors remain ahead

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

## 9. The manual checks only the owner can do (spec section 9)

GO-LIVE.md section 22 says which `SIGNATURE` list each check unlocks.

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

## 10. What was checked in a browser

The recorded browser run of spec 8.5 (Chromium 157, the `SITE_FEATURES=previews,signature` build served with the
site's headers, Content-Security-Policy included) is in the README changelog, 2026-12-16 "The email signature tool".
In short: the preview made no request to another host and no request was blocked; the preview frame's `sandbox`
is `allow-same-origin` and nothing runs in it; with JavaScript off, Enter in a field and a click on every button made
no request and left the address unchanged, and the same with JavaScript on; the copy buttons delivered the exact
string; pictures were resized with their bytes recorded, a JPEG with orientation 6 and a GPS block came out upright
without Exif bytes, and a small JPEG kept as the original lost its Exif bytes too; the hostile sample ran nothing and
sent nothing; the look check reported all nine cases of experiment 9 and none of the four controls; no sideways
scrolling at 320, 375, 390, 1280 and 1366 px. Firefox, Safari and every real mail app are in the manual checks.
