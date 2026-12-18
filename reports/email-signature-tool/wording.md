# Email signature tool: every sentence a visitor can see (drafts, final spec version)

Written 2026-12-16. **Live in production since 2026-12-18 (Worker version `c6ad2286`, from commit `22d05f6`; staging
`ec1b8747` first; `linktocard/GO-LIVE.md` section 22, "Done on 2026-12-18"): the approved sentences and the sentences
added at release are on the production site. W-X1 and W-X2 are still NOT APPROVED and not on the site.** **Approved by
the owner: the eleven round 5 items (2026-12-17: the changed W-D3 item 5, W-F7,
W-I71 and W-I96, and the retirement of W-I81, W-I81s, W-I82, W-I83, W-I84, W-I85 and W-I85s; section "Round 5"),
on 2026-12-18 on the owner's approval page every sentence of its steps 1 and 3 to 16 (343 items with an id, at the
text the page showed; section "Approval page, 2026-12-18"), and on 2026-12-18 at 12:54 UTC, by the owner's go-ahead
for production ("Everything looks ok, deploy it", after looking at the tool on staging `d7e595e0`), the wording the
staging page shows, which the lead reads as the approval page's steps 2, 17 and 18: the 36 ids of step 2 ("Preview,
mail app, your details and contact"), every round 6 draft (W-M35b, W-B85 to W-B96 and the seven round 6 changes of
W-B61, W-B62, W-B62b, W-G13, W-D3 item 1, W-D5 and W-D8, which replace the text approved before) and round 6's
eleven decisions, at their defaults but decision 5 (section "Production release, 2026-12-18" at the end). NOT
APPROVED: the Terms and Privacy drafts W-X1 and W-X2 (redrafted in round 6; the owner has not seen them on any page,
and they are not on the site), and the drafts that no page showed (W-G1 to W-G11, W-V1 to W-V6, and seven rows of
"Added during the build"). W-B97, added at release to carry out decision 5, was not shown to the owner. W-A7 (changed),
W-A7b (changed), W-F11 (changed) and W-B98 were added at release on 2026-12-18 on the owner's go-ahead "Ok add it as
you said" (the "Made with Link To Card" line); their text was not shown to the owner before release. W-B99, the line's
own words, is the owner-approved proposal's; its plain-text form and the address were added at release on the same
go-ahead and not shown to the owner before release (section "Release, 2026-12-18: the featured tool and the "Made with
Link To Card" line" at the end).** The NOT
APPROVED ones are drafts for the owner to approve, change or reject; approval is of the wording, and the **VERIFY AT
SOURCE** marks stay. The ids
(W-...) are the ones the build spec refers to
(`/tmp/claude-0/-home-user-My-Coding-Projects/70f133a4-117f-556d-9972-d1c5365e2e92/scratchpad/sig/spec.md`).
The thirty sentences to read first are in `wording-key.md` in the same folder.

How to read it:
- `{name}` is a value the page fills in. `[[token]]` is a number the site build prints from `src/config.ts`.
- **VERIFY AT SOURCE BEFORE PUBLISHING** marks a sentence that states a fact about another company's product which
  the research holds only as a search summary. The source to open, or the manual check to do (spec section 9), is
  named. Until it is verified the sentence must not be published in that form; where a fallback wording exists it
  is given. Since the owner's decision 12 of 2026-12-18 (approval page): such a sentence goes live as worded once
  the owner's mail tests have checked what they can; its mark stays until the fact is checked at the source. The
  production release of 2026-12-18 puts them live as worded without those tests, which were not done (the owner's
  go-ahead came without them; "Production release, 2026-12-18" at the end).
- Sentences never say "best", "only", "first", "trusted by", a user count, a rating, or anything about CO2, energy or
  deliverability. "KB" is 1,024 bytes everywhere.
- The page says "picture" for an image, "mail app" for an email program or website, and "part" for an HTML
  element. "HTML" is explained right under the lead (W-P10).
- Gone since the draft (not built in version 1): the two-letter squares, and the steps "write picture sizes",
  "move styles onto each part", "remove Outlook-only settings", "remove tracking pictures" and "freeze an
  animation", with their sentences.

---

## 1. Title, description, page head

**APPROVED by the owner on 2026-12-18 on the approval page (step 1), each at its latest draft (a "(changed)" row further
down replaces the row here): W-T1, W-T2, W-P7, W-P1, W-P2, W-P10, W-P5, W-P6, W-P8. The page's step 2, W-P3, W-P9, W-P4,
W-P11, W-P12 and W-P13: APPROVED by the owner's go-ahead of 2026-12-18, 12:54 UTC ("Production release, 2026-12-18" at
the end).**

| id | Where | Draft |
|---|---|---|
| W-T1 | `<title>` (the build adds " - Link To Card") | Free email signature generator with a size meter |
| W-T2 | meta description | Make an HTML email signature for free, without an account. See its size in characters and bytes, and shrink a signature you already use. It runs in your browser: what you type is not sent to us. |
| W-P7 | eyebrow | Free tool |
| W-P1 | `<h1>` | Email signature generator. |
| W-P2 | lead | Build a signature, see how big it is, and make an old one smaller. **Nothing you type, paste or pick here is sent to us:** the page does the work in your browser. No account. |
| W-P10 | directly under the lead (first use of "HTML") | HTML is the code a mail app reads to draw your signature. |
| W-P5 | tab 1 | Build a signature |
| W-P6 | tab 2 | Shrink a signature you have |
| W-P3 | title of the preview frame (read by screen readers) | Preview of your signature |
| W-P9 | heading above the preview | Preview |
| W-P4 | tag and note on the preview | Approximate preview. It shows your signature in this browser on a light or a dark background. Each mail app draws it a little differently, and a mail app's dark mode can change colours in ways this preview does not show. |
| W-P11 | preview background switch | Light background / Dark background |
| W-P12 | empty preview | Type your name to see the signature. |
| W-P13 | caption under the preview, only when the picture is added in the mail app | The picture is shown here so you can judge the look. It is not part of what you copy: you add it in your mail app. |
| W-P8 | without JavaScript | This page needs JavaScript: it builds and measures the signature in your browser. Without JavaScript nothing here works. |

## 2. BUILD: labels, hints, errors

**APPROVED by the owner on 2026-12-18 on the approval page (steps 3, 4 and 6), each at its latest draft: every row
except the 24 of the page's step 2: W-B1, W-B2, W-B3, W-B71, W-B72, W-B73, W-B74, W-B75, W-B79, W-B4, W-B5, W-B78, W-B6,
W-B7, W-B77, W-B8, W-B16, W-B9, W-B10, W-B11, W-B12, W-B13, W-B14, W-B15, which were APPROVED later that day by the
owner's go-ahead of 2026-12-18, 12:54 UTC ("Production release, 2026-12-18" at the end). W-B61, W-B62 and W-B62b were
approved on the page in their text here; round 6 replaced it ("Round 6 part 2"), and their round 6 text is the one
approved by that go-ahead.**

| id | Where | Draft |
|---|---|---|
| W-B1 | form head hint | Only your name is needed. Anything you leave empty is left out of the signature. |
| W-B2 | button | Fill in an example |
| W-B3 | button | Clear the form |
| W-B71 | group (the first one) | Mail app |
| W-B72 | label | Where will you use the signature? |
| W-B73 | options | Any mail app / Gmail / Outlook for Windows (classic) / New Outlook and Outlook on the web / Outlook for Mac / Apple Mail on a Mac / iPhone or iPad Mail / Thunderbird |
| W-B74 | hint | This picks the steps shown below, the ways to add a picture and the limits the meter mentions. The text and layout of the signature are the same for every mail app. |
| W-B75 | note, iPhone or iPad chosen | Set the signature up in a mail app on a computer first, with its picture. Then follow the steps below to copy it to the iPhone or iPad. |
| W-B79 | status, the page changed the picture choice because the mail app changed | The way to add the picture was changed to "{choice}", because the one you had chosen is not offered for {mailApp}. |
| W-B4 | group | Your details |
| W-B5 | labels | Name * / Job title / Company / Extra line |
| W-B78 | hint, extra line | Optional. For example your department, pronouns or opening hours. |
| W-B6 | group | Contact |
| W-B7 | labels | Phone / Mobile / Email / Website / Address / Map link |
| W-B77 | labels and hint, the two label boxes | Label for the phone number / Label for the mobile number. Optional, for example T or Tel, M or Mobile. It is shown in front of the number. |
| W-B8 | hint, phone | Written as you type it. It becomes a link that starts a call when it is a plain phone number: digits, spaces and a plus sign in front. |
| W-B16 | note, phone not linked | This number has no link, because it is not a plain phone number (for example it holds letters, an extension or "(0)"). It is shown as text, so that the link cannot call a wrong number. |
| W-B9 | hint, every web address box | You can leave out "https://". |
| W-B10 | hint, map link | Optional. The web address of a map of your office. The address line then becomes a link to it. |
| W-B11 | error, name | Type your name. |
| W-B12 | error, email | This does not look like an email address. |
| W-B13 | error, web address | This is not a web address the signature can link to. Use one such as example.com/page. |
| W-B14 | error, https only | This address must start with https://. |
| W-B15 | error, too long | This is longer than {max} characters. |
| W-B17 | group | Social links |
| W-B18 | hint | Paste the web address of your page on each network. Leave a box empty to leave the network out. |
| W-B19 | labels | LinkedIn / X / Facebook / Instagram / YouTube / GitHub / TikTok / WhatsApp / Other: name / Other: web address |
| W-B29 | error, an address that does not belong to the network of its box | This is not a {network} address. Put other links under Other. |
| W-B30 | choice legend | How the links look |
| W-B31 | option | Words (for example LinkedIn) |
| W-B32 | option | Names in small boxes (for example a box that says LinkedIn) |
| W-B33 | hint under the boxes option | The boxes are drawn by the signature itself, in your main colour. They are not picture files, so they add no picture to your emails, and a mail app that hides pictures has nothing to hide. A name in a box adds about 400 to 580 characters of HTML; a name as a word adds about 200. Neither is a network's logo. We have not tested the boxes in every mail app. |
| W-B33b | running total next to the choice | {n} links: about {chars} characters of HTML. |
| W-B20 | group | Button or link line |
| W-B21 | labels | Text / Web address |
| W-B22 | hint | Optional. One line such as "Book a call" that links to a page. |
| W-B23 | choice | As a link / As a button |
| W-B24 | error, one of two missing | Fill in both the text and the web address, or leave both empty. |
| W-B25 | group and hint | Disclaimer or legal details. Optional. For example a confidentiality notice, or your company's registered office and number. Shown in small print under the signature. Up to [[signature.maxDisclaimerChars]] characters. It is repeated in every email, so the meter counts it. |
| W-B50 | group | Look |
| W-B51 | labels | Layout / Font / Text size / Main colour / Text colour / Colour of the smaller lines |
| W-B52 | layout names | Picture left / Picture on top / Two columns with a line / Colour bar, picture right / Short (for replies) |
| W-B53 | hint, short layout | The short layout has no picture, no extra line, no address and no button. It suits replies. |
| W-B54 | font names | Arial / Verdana / Tahoma / Trebuchet MS / Georgia / Courier New |
| W-B55 | hint, fonts | These are common fonts. If a reader's device does not have the one you pick, their mail app shows a similar one. Web fonts are not offered, because Gmail does not load them and Outlook does not load them reliably. |
| W-B56 | size names | Small / Medium / Large |
| W-B57 | main colour names | Blue / Teal / Green / Amber / Orange / Violet / Your own |
| W-B26 | warning, colour on white | This colour is hard to read on a white background (contrast {ratio} to 1; our check asks for at least {min}). |
| W-B27 | warning, colour on dark | This colour is hard to read on a dark background (contrast {ratio} to 1; our check asks for at least {min}). |
| W-B28 | note, colours pass | These colours pass our reading check on a white and on a dark background. |
| W-B34 | group | Picture |
| W-B35 | drop zone | Drop a photo or a logo here / Choose a picture / PNG, JPEG, GIF, WebP or BMP, up to [[signature.maxImageMb]] MB. The picture is not uploaded: this page makes a small copy of it in your browser. |
| W-B36 | label and hint, width | Width in the signature, in pixels. From [[signature.imageMinWidth]] to [[signature.imageMaxWidth]]. The height follows. |
| W-B37 | label | Text for when the picture does not show |
| W-B38 | hint | Thunderbird hides pictures loaded from the web until the reader allows them, and other mail apps can be set to do the same. Screen readers read this text aloud instead of the picture. Write what the picture is, for example your company's name. |
| W-B39 | result line | Your file: {before}, {w0} x {h0} pixels. The copy for your signature: {after}, {w1} x {h1} pixels, {format}. |
| W-B40 | result, original kept | Your file is already small enough: {before}. It is used as it is. |
| W-B40b | note, details removed from the file | Details stored inside the file, such as the camera and the place where a photo was taken, were removed. |
| W-B42 | button | Download the small picture |
| W-B43 | tick box | Put it on a white background |
| W-B44 | hint, white background | A picture with a see-through background keeps it and stays a PNG. A dark logo on a see-through background can disappear on a dark background. Putting it on white makes it visible there, as a white box. |
| W-B81 | note, see-through photo | This picture has a see-through background and many colours. To make it much smaller, put it on a white background. |
| W-B45 | note, animation | This picture is animated. Only its first frame is used. |
| W-B47 | error, not a picture | This file is not a PNG, JPEG, GIF, WebP or BMP picture. |
| W-B48 | error, too large | This picture is too large for this page: more than [[signature.maxImageMb]] MB or more than [[signature.maxImageMegapixels]] million pixels. |
| W-B80 | error, too tall for its width | This picture is too tall for its width to be used here. Crop it first, or choose a smaller width. |
| W-B49 | error, cannot read | This browser could not read the picture. |
| W-B60 | legend | How the picture gets into your emails |
| W-B64 | option "mailapp" (the default; not offered for Thunderbird) | I add it in my mail app |
| W-B65 | explanation | The signature gets a marked place for the picture. After you paste the signature into your mail app, you put the small picture there yourself, in three steps shown next to the copy buttons. Depending on the mail app, the picture is then kept on the mail service's server or placed inside every email you send. The meter shows both cases. |
| W-B41 | the marker inside the signature | [Put your picture here] |
| W-B66 | tick box (not offered for Outlook for Windows (classic)) | Make the picture with twice the pixels (sharper on some screens; some mail apps then show it twice as large and you have to resize it there) |
| W-B61 | option "hosted" | It is on a website: I have its address |
| W-B62 | explanation | Put the small picture on a website you control and paste its address here. The signature then points to it. In mail apps that keep the link, the picture is not inside your emails and adds only its address. Some mail apps copy the picture into each email when you paste the signature; the meter shows both cases. Readers see a linked picture only if their mail app loads pictures from the web, and only while the file stays at that address. |
| W-B62b | hint | Is your logo already on your own website? Open the site, right-click the logo, choose the entry that copies the picture's address, and paste it here. Choose the same picture above too, so the signature gets the right width and height. |
| W-B63 | label | Address of the picture (must start with https://) |
| W-B76 | warning, the address ends in .svg, .webp or .avif | This looks like an SVG, WebP or AVIF picture. Not every mail app shows these. Use a PNG or JPEG. |
| W-B70 | note, address missing | Paste the picture's https address to switch on the copy buttons, or choose another way to add the picture. |
| W-B67 | option "inline" (offered for Thunderbird only) | Inside the signature's code (Thunderbird) |
| W-B68 | explanation | The picture is written into the signature's code. Thunderbird then sends it as an attachment in every message. Use "Copy the HTML" or the file download. |
| W-B46 | warning with W-B68 | Do not use this form in Gmail: Gmail does not show pictures stored this way. **VERIFY AT SOURCE BEFORE PUBLISHING** (manual check 4: paste one into Gmail; the claim rests on test data from 2020 and 2024 read in the caniemail project's files). |

## 3. SIZE: the meter

**APPROVED by the owner on 2026-12-18 on the approval page (step 7; W-M42 in step 9): every row, each at its latest
draft. W-M40 is approved in its "Wording until verified" (decision 6 of the page keeps it).**

| id | Where | Draft |
|---|---|---|
| W-M0 | heading | Size |
| W-M1 | headline, with pictures | {chars} characters of HTML ({htmlBytes}). Pictures: {imageBytes}. |
| W-M1b | headline, pictures the page has no file for | {chars} characters of HTML ({htmlBytes}). Pictures: {n} not measured. |
| W-M2 | headline, no pictures | {chars} characters of HTML ({htmlBytes}). No pictures. |
| W-M3 | band words | Good / Getting heavy / Heavy |
| W-M4 | fact labels | HTML / Plain-text version / Picture / Added to each email |
| W-M5 | fact, HTML | {chars} characters, {bytes}. Measured: this is exactly what the copy buttons give you. |
| W-M6 | fact, plain text (tagged "estimate") | {bytes}. This is the size of our plain-text version. Mail apps usually send a text version of their own next to the HTML; we use this size as a stand-in. |
| W-M7 | fact, a picture whose file the page holds | {w} x {h} pixels, {bytes}, {delivery}. Measured. |
| W-M7b | fact, a picture on a website | {w} x {h} pixels. The small copy this page made is {bytes}. This page cannot check which file is at your address. |
| W-M8 | delivery words in W-M7 | on a website / added in your mail app / inside the signature's code |
| W-M9 | tag on estimated lines | estimate |
| W-M27 | one line under the meter | A byte is the unit file sizes are counted in. 1 KB is 1,024 bytes. |
| W-M10 | per email, no pictures | About {linked} in each email, if your mail app sends the signature as built. This signature has no pictures. |
| W-M12 | per email, picture on a website, any mail app but Thunderbird | If your mail app keeps the picture as a link: about {linked} in each email. Making the picture smaller then changes loading time, not mailbox storage. If your mail app copies the picture into each email: about {embedded}. Thunderbird keeps the link unless you changed its settings. For other mail apps we have not confirmed which happens. |
| W-M12b | per email, picture on a website, Thunderbird | About {linked} in each email. Thunderbird keeps a picture from a website as a link unless you changed its settings, so the picture is not inside your emails. |
| W-M13 | per email, picture added in the mail app, case 1 | If your mail app puts the picture inside each email: about {embedded} in each email. A picture inside an email is coded into letters and digits for sending. That takes about 37% more room than the file, plus a few hundred bytes of header lines for each picture. This is for the file as this page made it. |
| W-M13b | added to W-M13 for Outlook for Windows (classic) | Outlook for Windows may save the picture again when it sends, which changes its size. **VERIFY AT SOURCE BEFORE PUBLISHING** (manual check 6; the notes hold conflicting reports). |
| W-M14 | per email, picture added in the mail app, case 2 | If your mail app keeps the picture on its own server and links to it: about {linked} in each email. |
| W-M11 | under W-M13 and W-M14 | This page cannot see which of the two your mail app does. To find out, send yourself an email and look at its size. |
| W-M15 | per email, picture inside the code | About {embedded} in each email. The picture is stored in the signature's code, which is why the HTML has {chars} characters. Thunderbird sends it as an attachment in every message. |
| W-M16 | pictures without bytes | {n} pictures are not measured, because this page does not have their files. The figures above leave them out. |
| W-M17 | where a storage saving on a linked picture would otherwise be expected | If your mail app keeps these pictures as links, shrinking them saves no mailbox storage: they are not inside your emails. |
| W-M18 | heading | Over a year |
| W-M19 | labels | Emails you send per day / Days per year you send email / Your mailbox size in GB (optional) |
| W-M24 | hint, days per year | [[signature.daysPerYear]] is our starting assumption for working days. Change it to fit you. |
| W-M20 | yearly line (tagged "estimate") | At {n} emails a day on {d} days, this signature adds about {total} a year to your sent email, if every email carries it and you keep them all. |
| W-M21 | yearly line, two cases (tagged "estimate") | At {n} emails a day on {d} days, if every email carries the signature and you keep them all: about {totalLinked} a year if the picture stays a link, about {totalEmbedded} if the picture is inside each email. |
| W-M22 | share line (tagged "estimate") | That is about {percent}% of a {gb} GB mailbox. |
| W-M22b | share line, two cases | That is about {percentLinked}% to {percentEmbedded}% of a {gb} GB mailbox. |
| W-M25 | recipients | Each reader who keeps the email stores about the same amount in their own mailbox. **VERIFY AT SOURCE BEFORE PUBLISHING** for Gmail (https://support.google.com/googleone/answer/9312312, manual check 17); read at the source for Exchange Online. |
| W-M23 | what the estimate is | This is arithmetic on your own numbers: the size added to each email, times the emails. It assumes every email carries the signature and that you keep your sent email. A mailbox has a storage limit and stored emails count toward it. How a mail service measures a stored email, and how many bytes it keeps on its disks, is not public, so the amount it counts can differ from this figure. **VERIFY AT SOURCE BEFORE PUBLISHING** for Gmail (as W-M25). |
| W-M26 | why "about" | "About" because parts are estimated: how your mail app wraps HTML and text for sending (we work it out for the usual method), and the header lines that come with each picture inside an email (we use {headerBytes} bytes, the middle value in emails we measured). The picture's own size inside an email is exact arithmetic. A third part cannot be estimated here: mail apps can re-write a signature when you paste it, which changes its size. We have not measured that for any mail app. |
| W-M30 | heading and note of the size guide | Our size guide. These are our own recommendations, not rules of a mail service. The picture figures come from pictures we measured. The two HTML figures are round numbers we chose; they match two limits listed below. |
| W-M31 | guide row, HTML | HTML: {chars} characters. Good up to [[signature.htmlGoodChars]], heavy above [[signature.htmlHeavyChars]]. |
| W-M32 | guide row, one picture | Picture: {bytes}. Good up to [[signature.imageGoodKb]] KB, heavy above [[signature.imageHeavyKb]] KB. |
| W-M32b | guide row, a picture without a file | Picture: not measured. |
| W-M33 | guide row, all pictures | All pictures: {bytes}. Good up to [[signature.imagesGoodKb]] KB, heavy above [[signature.imagesHeavyKb]] KB. |
| W-M34 | guide row, per email | Added to each email with the pictures inside it: about {bytes}. Good up to [[signature.perEmailGoodKb]] KB, heavy above [[signature.perEmailHeavyKb]] KB. |
| W-M35 | guide row, width | Width: {px} pixels. Above [[signature.maxWidthPx]] pixels a signature may not fit a mail window or a phone. |
| W-M36 | note for pictures that may stay links | For linked pictures these picture sizes are about loading time, not about storage. |
| W-M39 | summary of the limits block | Limits of mail services |
| W-M40 | Gmail limit | **VERIFY AT SOURCE BEFORE PUBLISHING** (open https://support.google.com/mail/answer/8395 and do manual check 1). Wording until verified: "Gmail is reported to accept signatures of up to [[signature.gmailChars]] characters, counting the HTML code. This one has {chars}. We have not confirmed the figure at Google's own help pages. Gmail may re-write a pasted signature, so the number Gmail counts can differ from ours." Wording once verified: "Gmail's help says a signature can have up to [[signature.gmailChars]] characters. This one has {chars}. Gmail may re-write a pasted signature, so the number Gmail counts can differ from ours." (add what counts only if Google's page says it). |
| W-M41 | Microsoft 365 limit (shown as information, not as a warning) | Microsoft's documentation for Exchange Online says a disclaimer that an administrator adds to every email with a company-wide rule (Microsoft calls it a mail flow rule) can be at most [[signature.exchangeChars]] characters, including the HTML tags. This signature has {chars}. This matters only if your company's administrator adds the signature to every email. It is not a limit of Outlook's own signature box; we did not find a published limit for that. (Read on 2026-12-15 at learn.microsoft.com, "Mail flow rule actions in Exchange Online".) |
| W-M42 | hand copy warning | Copy with the buttons. If you select the preview and copy it by hand, your browser adds its own styling and the signature gets larger (38% and 51% larger in our two tests in Chrome). |

## 4. Actions and their messages

**APPROVED by the owner on 2026-12-18 on the approval page (step 9): every row, each at its latest draft.**

| id | Where | Draft |
|---|---|---|
| W-A1 | buttons | Copy the signature / Copy the HTML / Copy as plain text / Download as a file (.htm) |
| W-A2 | hint | "Copy the signature" is for pasting into your mail app's signature box. "Copy the HTML" is the code itself, for mail apps that ask for it. |
| W-A13 | the numbered box next to the copy buttons, only when the picture is added in the mail app (with a second "Download the small picture" button) | Your picture is added in three steps. 1. Download the small picture. 2. Copy the signature. 3. In your mail app, replace the words [Put your picture here] with the picture (steps below). |
| W-A3 | status after copying | Copied: {chars} characters. Now paste it into your mail app. |
| W-A11 | status after copying, when the picture is added in the mail app | Copied: {chars} characters. The picture is not in what you copied. Download it and add it in your mail app: see the steps below. |
| W-A12 | note, Thunderbird chosen ("Copy the signature" is off) | Thunderbird takes the code. Use "Copy the HTML" or the file download. |
| W-A4 | status, copied plain text | Copied as plain text. |
| W-A5 | status, second copy path used | Copied. Your browser added a few characters of its own around the signature. |
| W-A6 | copy did not work | Your browser did not let this page copy. The HTML is selected below: press Ctrl+C (on a Mac, Cmd+C) to copy it. |
| W-A7 | output promise, BUILD only | The signature has no link to us, no "made with" line and no tracking picture. |
| W-A7b | the same place in SHRINK | This page adds no link to us, no "made with" line and no tracking picture. What your signature already had stays. |
| W-A8 | disabled, name missing | Type your name first. |
| W-A9 | details summaries | The HTML / The plain-text version |
| W-A10 | file line | The file is a small web page that holds the signature: {bytes}. |

## 5. Install guides

Shown under the tool for the mail app chosen in W-B72. Every guide except Thunderbird's has menu names that the
research holds only as search summaries. **At launch each mail app shows the general steps (W-G0, or W-G0b for
iPhone and iPad) until its manual check is done**; only Thunderbird shows its named steps.

**APPROVED by the owner on 2026-12-18 on the approval page (step 9): W-G0 (in the order the page shows it, section
"Approval page, 2026-12-18"), W-G0b, W-G12, W-G13 (its text here, which round 6 replaced; its round 6 text, "Round 6
part 2", was APPROVED later that day by the owner's go-ahead of 2026-12-18, 12:54 UTC ("Production release, 2026-12-18"
at the end)) and W-G14. W-G1 to W-G11 were not on the page (no mail app shows them yet) and stay NOT APPROVED: by
decision 7 of the page they are sent to the owner after the owner's tests confirm each mail app's menus. Those tests
were not done before the production release of 2026-12-18, so every mail app but Thunderbird shows the general steps
there.**

| id | Mail app | Draft | Status |
|---|---|---|---|
| W-G0 | any; and every mail app whose guide is not yet verified | Copy the signature with the button above. In your mail app, open the settings, find "Signature", make a new signature, click into its box and paste. Save. Send yourself an email to check it. If you chose to add the picture in your mail app: in the signature box, delete the words "[Put your picture here]" and, with the cursor in the same place, use the mail app's button for inserting a picture to add the small picture you downloaded. | Our own instructions; no menu names of other products. |
| W-G0b | iPhone or iPad, until verified | 1. Set the signature up in a mail app on a computer first, with its picture. 2. From that mail app, send yourself an email. 3. On the iPhone or iPad, open the email in Mail, select the whole signature and copy it. 4. Open the signature setting of Mail on the device and paste. | Our own instructions; no menu names. |
| W-G1 | Gmail, paste | 1. In Gmail on a computer, click the gear, then "See all settings". 2. On the "General" tab, scroll to "Signature" and click "Create new". Give it a name. 3. Click into the box on the right and paste. 4. Under "Signature defaults", choose it for new emails and, if you want, for replies. 5. Scroll to the bottom and click "Save Changes". | **VERIFY AT SOURCE BEFORE PUBLISHING**: https://support.google.com/mail/answer/8395 and manual check 2. |
| W-G2 | Gmail, picture | 1. In the signature box, delete the words "[Put your picture here]". 2. Leave the cursor there and click the picture button of the signature box. 3. Choose "Upload" and pick the small picture you downloaded. 4. The picture already has the size it should be shown at. If Gmail offers sizes, choose the original size. | **VERIFY**: https://support.google.com/mail/answer/11468381 and manual check 2 (the place of the picture button, the size choices and where Gmail keeps the picture are not established). |
| W-G3 | Gmail, phone note | The Gmail app on a phone has its own "Mobile Signature", which is text only. Leave it empty if you want the app to use the signature you set on the computer. | **VERIFY** (manual check 3; one vendor guide only). |
| W-G4 | Outlook for Windows (classic), paste | 1. Click "File", "Options", "Mail", then "Signatures...". 2. Click "New" and give it a name. 3. Click into "Edit signature" and paste. 4. Under "Choose default signature", pick your account and where to use it. 5. Click "OK". | **VERIFY**: Microsoft Support, "Create and add an email signature in Outlook", and manual check 5. |
| W-G5 | Outlook classic, picture | 1. In "Edit signature", delete the words "[Put your picture here]". 2. Leave the cursor there and click the picture button of the toolbar. 3. Pick the small picture you downloaded. 4. If the picture now looks larger than in the preview on this page, drag one of its corners until it is about {w} pixels wide. Outlook can insert pictures larger on Windows screens set to 125% or 150%. | **VERIFY** (manual check 6: the place of the picture button, whether the picture is shown whole, and the resize step. Microsoft's article on screen scaling was read at the source. The sentence "Outlook then sends the picture inside every email" is not shown until check 6 confirms it). |
| W-G6 | Outlook classic, the file route | For people who are at home in Windows folders: Outlook keeps each signature as files in the folder %APPDATA%\Microsoft\Signatures. Make a signature in Outlook first and type your name and contact details into it as a placeholder: Outlook keeps a plain-text copy of that. Close Outlook. Open that signature's .htm file in Notepad and replace everything between the body tags with what "Copy the HTML" gives you. Add the picture in Outlook afterwards. If your signatures are stored in your mailbox ("roaming signatures"), Outlook may overwrite the file. | **VERIFY** (manual check 7). |
| W-G7 | New Outlook, Outlook on the web, Outlook.com | 1. Click the gear, then "Accounts", then "Signatures". 2. Make a new signature and give it a name. 3. Click into the box and paste. 4. Choose it for new messages and, if you want, for replies. 5. Click "Save". For a picture you add in the mail app, the last sentence of W-G0 follows (there are no named picture steps for this mail app). | **VERIFY** (manual check 9). |
| W-G8 | Outlook for Mac | 1. In the menu bar, click "Outlook", "Settings", then "Signatures". 2. Click "+". 3. Paste with Cmd+V and close the window. For a picture you add in the mail app, the last sentence of W-G0 follows. | **VERIFY**: https://support.microsoft.com/outlook/create-insert-or-change-a-signature-in-outlook-for-mac and manual check 10. |
| W-G9 | Apple Mail on a Mac, paste | 1. In the menu bar, click "Mail", "Settings", then "Signatures". 2. Select your account in the left column and click "+". 3. Paste into the box on the right. 4. If the fonts change, untick "Always match my default message font". | **VERIFY**: https://support.apple.com/guide/mail/mail11943/mac and manual check 10 (the label in step 4 is from memory). |
| W-G10 | Apple Mail, picture | 1. In the signature box, delete the words "[Put your picture here]". 2. Drag the small picture you downloaded from Finder to that place. | **VERIFY** (manual check 10. The sentence "Mail then sends the picture inside every email" is not shown until confirmed). |
| W-G11 | iPhone or iPad, once verified | 1. On a computer, send yourself an email with the signature in it. 2. On the iPhone, open that email in Mail. Press and hold a word of the signature, drag the two handles until the whole signature is selected, and tap Copy. 3. Open Settings, Apps, Mail, Signature (on older iPhones: Settings, Mail, Signature). 4. Paste. 5. If the look is lost, shake the phone and tap "Undo". | **VERIFY** (manual check 11; one source for step 5). |
| W-G12 | Thunderbird | 1. Open "Account Settings" and select your account. 2. Tick the box whose label starts with "Use HTML". 3. Use "Copy the HTML" above and paste it into "Signature text:". Or tick "Attach the signature from a file instead (text, HTML, or image):" and choose the downloaded file. | Labels read in Thunderbird's own source code on 2026-12-15. What Thunderbird sends for the file route is manual check 13. |
| W-G13 | Thunderbird, picture | A picture that is linked from your website stays a link unless you changed Thunderbird's settings. A picture inside the signature's code is sent by Thunderbird as an attachment in every message. | Read in Thunderbird's source code. |
| W-G14 | under every guide | We have not been able to test this signature in every mail app. Send yourself an email and look at it on a computer and on a phone before you use it. If the test email shows the words [Put your picture here], the picture step was missed. | Our own statement. |

## 6. SHRINK

**APPROVED by the owner on 2026-12-18 on the approval page (steps 10 and 11): every row, each at its latest draft.**

| id | Where | Draft |
|---|---|---|
| W-S1 | panel heading | Shrink a signature you have |
| W-S2 | intro | Paste a signature here, or open its file. The page cleans it, shows what makes it heavy and gives you a lighter copy. It is read in your browser and is not sent to us. |
| W-S3 | label of the box | Your signature: paste it here |
| W-S4 | hint | You can paste the signature as it looks (copy it from an email you sent) or its HTML code. Or choose a .htm or .html file, up to [[signature.maxInputMb]] MB. |
| W-S8 | file button and drop zone | Choose a file / or drop a .htm or .html file here |
| W-S9 | notice after a paste | Read: {chars} characters ({bytes}). |
| W-S5 | error, too big | This is larger than [[signature.maxInputMb]] MB. The usual cause is a very large picture stored in the code. Save the picture as a file and use the Build tab to make a small copy of it. |
| W-S6 | error, not text | This file is not an HTML file. |
| W-S7 | error, nothing in it | Nothing was found in this. Paste a signature or its HTML code. |
| W-S13 | error, too complex | This signature is too complex to read here: its code is nested more than {depth} levels deep or holds more than {elements} parts. |
| W-S14 | error, anything else | Something went wrong while reading this signature. Nothing was changed. Try pasting its HTML code instead. |
| W-S10 | report headline | Your signature is {bytes}. Here is what that is made of. |
| W-S11 | weight row names | Hidden data from Word or Outlook / Other comments in the code / Style blocks / Styles written on each part / Pictures stored in the code / Names and labels in the code that this page removes / Parts a signature cannot use (removed) / Extra spaces and line breaks / The words people read / The rest of the HTML |
| W-S30 | heading | What the clean-up removed |
| W-S30b | nothing a reader could notice was removed | The clean-up removed no words, no links and no pictures. |
| W-S32 | clean-up note, Office | Hidden data from Word or Outlook was removed: {bytes}. This includes Outlook's own drawing instructions for pictures; the plain picture stays. We have not tested the result in Outlook for Windows (classic): a picture may come out at a slightly different size there. Check it before you use it. |
| W-S33 | clean-up note, parts | Parts a signature must not contain were removed: {list}. |
| W-S31 | clean-up note, backgrounds | Background pictures were removed. Outlook for Windows (classic) does not draw them. |
| W-S34 | clean-up note, style rules | {n} style rules could not be kept. |
| W-S36 | clean-up note, lost words | These words were inside parts that had to be removed: {text}. |
| W-S37 | clean-up note, lost link | The link on "{text}" was removed because its address starts with {scheme}. |
| W-S37b | clean-up note, lost link, address not readable | The link on "{text}" was removed because its address could not be read. |
| W-S38 | clean-up note, picture map | A picture had {n} clickable areas. They were removed, so those links are gone. |
| W-S12 | heading | Pictures |
| W-S20 | picture row, in the code | Stored in the code: {bytes}, {w} x {h} pixels. It travels inside every email, and it counts in the HTML's characters. |
| W-S22 | picture row, from a sent email (cid) | This picture travels inside each email as a separate file. This page does not have the file. Choose it to measure it and get a smaller copy. |
| W-S22b | picture row, a file next to the signature (relative path) | This picture is a separate file next to the signature. As far as we could tell from the Outlook emails we measured, Outlook sends such a file inside each email. This page does not have the file. Choose it to measure it and get a smaller copy. |
| W-S23 | picture row, linked | Linked from {host}. If your mail app keeps the link, the picture is not inside your emails. Some mail apps copy a linked picture into each email when you paste the signature. This version does not download linked pictures, so it is not measured. If you have the file, choose it to measure it. |
| W-S24 | picture removed, file: | A picture pointed at a file on a computer ({name}). A mail app cannot use that address, and it can show a user name, so it was taken out. The words "[Put your picture here]" mark its place. Choose the file to get a small copy, then add it in your mail app at that place. |
| W-S25 | picture removed, other | A picture had an address this page does not accept (for example an SVG picture stored in the code). It was taken out. Its description, if it had one, was left as text. |
| W-S26 | button on a picture row | Choose the file |
| W-S27 | after choosing | Your file: {before}. Smaller copy: {after}. Download it and put it where the old file was, as {name}. |
| W-S66 | picture row, animated | This picture is animated. It was left as it is: this version does not shorten animations. |
| W-S67 | picture row, type kept | This picture is a {type} file that goes back under its old name, so it cannot be saved as another type here. It was left as it is. |
| W-S69 | picture row, shown size unknown | The size this picture is shown at could not be read from the code, so it was saved again at its own size. |
| W-S39 | heading | What was found |
| W-S40 | options heading and hint | Make it smaller. Each step below is checked against the cleaned signature: if it would change how it looks in this browser, it is not applied. The clean-up itself is not checked this way: compare the preview with your original. |
| W-S16 | one line above the steps | A style block is a list of look rules at the top of the code. Some mail apps drop it. |
| W-S41 | step `editor-css` (off at first) | Remove settings that Word uses only while editing (spell-check language, style names, theme links). Not tested in Outlook for Windows (classic), which draws signatures with Word. |
| W-S42 | step `copy-residue` | Remove styling a browser added when the signature was copied. It normally has no effect on the look. |
| W-S43 | step `colours` | Write colours in the six-digit form. Same colours, fewer characters, and the form mail apps read most reliably. |
| W-S45 | step `whitespace` | Remove extra spaces and line breaks in the code. Spaces between words stay. |
| W-S46 | step `spans` | Remove empty wrappers around text. |
| W-S47 | step `classes` | Remove class names that no style uses. |
| W-S53 | step `images` | Make the pictures smaller: resize each to the size it is shown at, and save it again as a PNG with fewer colours or as a JPEG, whichever suits the picture. Look at the two pictures side by side before you use the result. |
| W-S65 | choice under W-S53, for pictures that travel inside emails | Sharp on all screens (twice the size the picture is shown at) / Smallest (the size it is shown at). Apple Mail can show a picture inside an email at its full pixel size. |
| W-S68 | tick boxes under W-S53 | Use fewer colours ([[signature.pngFewColours]] instead of [[signature.pngColours]]) / Put see-through pictures on a white background |
| W-S57 | steps heading | What was done |
| W-S58 | step line, applied | {step}: {saved} characters less. |
| W-S50 | step line, not applied, look | {step}: not applied. It would change the look ({reason}). |
| W-S59 | reasons in W-S50 | some text would change near "{snippet}" / a text style would change / some text would move by up to {px} pixels / {n} parts would move by up to {px} pixels / a picture would move or change size / the number of pictures would change / a border or a background would change / the size of the signature would change |
| W-S50b | step line, not applied, the check could not run | {step}: not applied. This browser could not draw the two versions to compare them. |
| W-S51 | step line, not applied, no saving | {step}: not applied. It would not make the signature smaller. |
| W-S52 | step line, nothing to do | {step}: nothing to do in this signature. |
| W-S61 | result headline | What you gave: {before}. The result: {after}. That is {saved} less ({percent}%). |
| W-S62 | per email, when the signature held no hidden Word or Outlook data | Added to each email, before: about {before}. After: about {after}. Both assume your mail app sends the signature as it is. |
| W-S62b | per email, when it did | Added to each email after cleaning: about {after}. We give no before figure. {hidden} of this file is hidden data from Word or Outlook, and in the Outlook emails we measured Outlook did not send that data with each email. Removing it makes the file smaller and helps where characters are limited. It may not make your emails smaller. |
| W-S64 | per email, pictures that travel inside emails and were made smaller | Pictures inside each email: about {before} before, about {after} after. |
| W-S55 | what the check is | The check compares the words, the links, the pictures' places, the text styles, borders and backgrounds, and the position of each part, as this browser draws them. It cannot see how Outlook for Windows or another mail app draws the signature, and it does not look inside pictures. Send yourself an email with the new signature before you use it. |
| W-S60 | signature with separate picture files | This signature uses picture files that sit next to it. Download it as a file and keep it with those pictures. Copying it would leave the pictures behind. |
| W-S63 | labels of the two previews | After the clean-up / After the steps you ticked |

## 7. Findings (one sentence per rule; version 1 has 16 rules)

`{n}` is how many times it was found. Sentences that name a mail app carry their evidence; the marked one waits for
a check.

**APPROVED by the owner on 2026-12-18 on the approval page (step 12): every row, each at its latest draft.**

| id | Draft |
|---|---|
| W-L4 | {n} pictures are stored in the code. Gmail does not show such pictures (**VERIFY**, manual check 4), and their text counts in full in the HTML's characters. |
| W-L5 | {n} pictures had an address a mail app cannot use and were taken out. |
| W-L5b | {n} pictures use an address that starts with http://. Web mail pages that are served securely may not show them. Use https://. |
| W-L6 | {n} pictures are SVG, WebP, AVIF, HEIC, TIFF or ICO files. Not every mail app shows these. PNG and JPEG are the safe choices; Microsoft's documentation says SVG is not supported in mail signatures. |
| W-L7 | {n} styles write a colour in a newer form. According to the caniemail project's test notes, Gmail then drops the whole style of that part. |
| W-L9 | The signature contained {list}. Gmail and Outlook for Windows (classic) remove or ignore these. |
| W-L10 | {n} parts get their look only from a style block. According to the caniemail project's test data, Gmail does not read style blocks inside a message; there that look is lost. This version cannot move the rules onto the parts. |
| W-L11 | {n} pictures have no fixed width and height. Outlook for Windows (classic) can then show them at the wrong size. |
| W-L13 | {n} pictures have no text for when they do not show. |
| W-L16 | {n} pictures hold more than twice the pixels they are shown at, or fewer than they are shown at. |
| W-L17 | {n} pictures are heavier than our size guide. |
| W-L18 | {n} styles use layout methods that Outlook for Windows (classic) does not support. Tables are the safe way. |
| W-L29 | A browser added its own styling when this was copied: about {chars} characters that normally have no effect. |
| W-L30 | Settings and hidden data from Word or Outlook were found: about {chars} characters. |
| W-L32 | Extra spaces, empty wrappers and long colour forms: about {chars} characters that can go. |
| W-L36 | {n} pictures are animated. In our test a 24-frame animation was 167 KB, and its first frame alone was under 6 KB. Some versions of Outlook for Windows show only the first frame. |
| W-LT1 | {n} tracking pictures were found (from {hosts}). A tracking picture tells its sender when an email is opened. This version leaves them in. |
| W-L0 | Nothing to report. |

## 8. Below the tool

**APPROVED by the owner on 2026-12-18 on the approval page (step 13), each at its latest draft: every row, W-D3 items
1 to 4 and 6 to 8 included (item 5 was approved on 2026-12-17 at its round 5 text). W-D3 item 1, W-D5 and W-D8 were
approved there in the text that round 6 replaced; their round 6 text ("Round 6 part 2") was APPROVED later that day by
the owner's go-ahead of 2026-12-18, 12:54 UTC ("Production release, 2026-12-18" at the end).**

| id | Where | Draft |
|---|---|---|
| W-D1 | eyebrow and heading | About the tool / What it does, and what it does not. |
| W-D2 | "What it does" | Builds an HTML email signature from what you type, in five layouts, as a table with the styles written on each part. / Shows its size as you type: characters, bytes, each picture, and about how much it adds to each email. / Works out, from your own numbers, about how much it adds to a mailbox in a year. / Makes a small copy of your photo or logo and tells you the size before and after. / Reads a signature you already have, cleans it, shows what makes it heavy, and gives you a lighter copy. The page lists what the clean-up removed. Every further step is tested and is left out if it would change the look in this browser. / Copies the signature exactly as built, and gives you the HTML, a plain-text version and a file. |
| W-D3 | "What it does not do" | It does not host your picture. You add it in your mail app, or you give the address of a picture on your own website. / It does not install the signature for you, and it cannot see your mail app. / It does not download or measure pictures that a pasted signature links to. / It cannot show how every mail app will draw the signature. The preview is this browser's. Send yourself an email to check. / It does not use the logos of social networks. Links are words, or names in small boxes. / It does not make right-to-left signatures (for example Arabic or Hebrew) in this version. / It does not check who you are. Use only names, titles and logos that are yours to use. / It makes no claim about energy, carbon or spam filters. It reports sizes. |
| W-D8 | last line under "What it does not do" | LinkedIn, X, Facebook, Instagram, YouTube, GitHub, TikTok, WhatsApp, Gmail, Outlook, Apple Mail and Thunderbird are names of their owners' products. This tool is not connected with them. |
| W-D4 | privacy heading | What stays in your browser |
| W-D5 | privacy text | What you type, paste or pick is worked on in this browser tab, with your device's own memory. The page does not send it to us or to anyone else, and it does not save it: not on our server and not in your browser's storage. It leaves the page only when you copy or download it yourself. The page, and two helper files it loads when you first shrink a signature or pick a picture, come from our server like any web page, and our visitor statistics count page views. They do not include what you type. |
| W-D6 | size heading | Why size matters, and when it does not |
| W-D7 | size text | A picture that travels inside an email is coded into letters and digits, which takes about 37% more room than the file, and it travels again with every email you send. Each copy counts against the storage of the mailbox it sits in: yours for sent email, and each reader's. A picture that is only linked adds just its address. So shrinking pictures saves mailbox storage only when they travel inside your emails. With a small picture the amounts are small. They become large when a full-size picture was pasted in: in our test, a 2.0 MB test picture used as it was would add about 2.8 MB to every email, and a copy made at twice the size it was shown at was under 6 KB. **VERIFY AT SOURCE BEFORE PUBLISHING** for Gmail: the second sentence (as W-M25). |

## 9. FAQ

**APPROVED by the owner on 2026-12-18 on the approval page (step 14): every row, each at its latest draft, except W-F7,
which was approved on 2026-12-17 at its round 5 text.**

| id | Question | Draft answer |
|---|---|---|
| W-F1 | Is what I type sent anywhere? | No. The page builds, measures and shrinks the signature in your browser. What you type, paste or pick is not sent to us or to anyone else, and the page does not save it. The website counts page views, as on every page. |
| W-F2 | How big should an email signature be? | There is no single rule. Gmail is reported to allow [[signature.gmailChars]] characters [**VERIFY**, as W-M40], and Microsoft documents [[signature.exchangeChars]] characters for a signature that a company adds to every email by a rule. We did not find a published limit for other mail apps. Our own guide: up to [[signature.htmlGoodChars]] characters of HTML, each picture up to [[signature.imageGoodKb]] KB, all pictures together up to [[signature.imagesGoodKb]] KB. The meter shows where yours stands. |
| W-F3 | What size should the picture be? | As many pixels as it is shown at, or twice that for a linked picture so it stays sharp on phone screens. A logo shown 120 pixels wide needs a file 120 or 240 pixels wide. In our tests with two test pictures such files were 2 to 6 KB. The page makes that copy for you. |
| W-F4 | Does a smaller signature save storage? | When pictures travel inside your emails, yes: each email is smaller, in your sent email and in each reader's mailbox. The meter multiplies the size by the emails you say you send. When your mail app keeps pictures as links, they were never inside the emails, so making them smaller saves no mailbox storage; it only makes them load faster. How many bytes a mail service stores on its own disks is not public, and this page does not guess. **VERIFY AT SOURCE BEFORE PUBLISHING** for Gmail: the first sentence (as W-M25). |
| W-F5 | Why is my signature so many characters when it shows so few words? | Usually for one of three reasons. A picture is stored in the code as text. Or the signature was made in Word or Outlook, which add hidden settings: the seven files we measured were 43 to 71 KB for about a hundred to a thousand characters of words. Removing them makes the file much smaller, but it may not make your emails smaller: in 37 Outlook emails we measured, this hidden data had not been sent along. Or the signature was copied by selecting it in a browser, which adds styling of the browser's own. The "Shrink" tab shows which it is. |
| W-F6 | Gmail says my signature is too long. What can I do? | **VERIFY AT SOURCE BEFORE PUBLISHING** (W-M40). Draft: "Paste it into the Shrink tab. If a picture is stored in the code, save it as a file and add it in Gmail's signature box instead. If the signature came from Word or Outlook, the clean-up removes the hidden settings." |
| W-F7 | Why are there no social media icons? | Icons are picture files. Each one has to be kept on a website, or travels inside every email. And the networks' logos belong to the networks. This tool writes the links as words, or as names in small boxes that the signature draws itself. |
| W-F8 | Why PNG and JPEG only? | They are the two picture types that mail apps in general show. Newer types such as WebP, AVIF and SVG are not shown everywhere; Microsoft's documentation says SVG is not supported in mail signatures. |
| W-F9 | Will it look the same in Outlook, Gmail and Apple Mail? | We cannot promise that. The signature is written the cautious way (tables, simple styles, fixed picture sizes, common fonts), but each mail app draws HTML in its own way, and we have not tested every one. Send yourself an email and look at it on a computer and on a phone. |
| W-F10 | What does the look check do? | After each optional step that makes a signature smaller, the page draws the old and the new version, out of sight, and compares the words, the links, the pictures' places, the text styles, borders and backgrounds, and the position of each part. If anything differs, the step is not applied. The check uses this browser. It cannot tell how another mail app draws the signature. The first clean-up (hidden data, parts a signature cannot use) is not compared; the page lists what it removed. |
| W-F11 | Does the signature contain a link to you or a tracker? | No. A signature you build here holds only what you typed. A signature you shrink keeps what was in it; the page lists the tracking pictures it finds. |
| W-F12 | Is it free? | Yes. No account, no payment, no limit on how often you use it. |

## 10. Call-to-action band, hub, tile

**APPROVED by the owner on 2026-12-18 on the approval page (step 1): every row. W-C4 is approved as the page shows it,
the heading "More free tools." only (its second sentence was never on the page).**

| id | Where | Draft |
|---|---|---|
| W-C4 | band heading and text | More free tools. / Check how a link looks when it is shared, merge PDF files, make a chart image. (Use only the tools the build publishes; lane 3 words it per feature.) |
| W-C5 | band buttons | See all tools (to `/tools`) |
| W-C1 | tile name (21 characters) | Email signature maker |
| W-C2 | tile name on phones (15) | Email signature |
| W-C3 | tile description (25, no digit, no full stop) | Build, measure and shrink |
| W-H1 | hub block heading | Email signatures, in your browser |
| W-H2 | hub block line | It runs on your device: what you type or paste is not uploaded. |
| W-H3 | hub entry | Build an HTML email signature, see how big it is, and make an existing one smaller. |

## 11. Legal sentences (drafts for the owner; not applied in version 1's staging build)

**NOT APPROVED, and no longer true since round 2's icons and flags; not on the site.** By decision 4 of the owner's
approval page (2026-12-18) both are redrafted and sent to the owner before production: section "W-X1 and W-X2, round 6
redraft" at the end of this file. The production release of 2026-12-18 goes without either.

| id | Where | Draft |
|---|---|---|
| W-X1 | Terms, section 2, in a `feature:signature` block | The website's free email signature generator works in your browser: what you type, the signatures you paste and the pictures you choose there are not sent to us. You are responsible for what you put in a signature, and you may use only names, titles and logos that you have the right to use. The sizes the tool shows are estimates, and it does not test a signature in your mail app or against any law: check a signature before you use it. |
| W-X2 | Privacy, section 2 table, in a `feature:signature` block | **Email signature generator**: nothing. The page builds, measures and shrinks signatures in your browser; your details, signatures and pictures are not sent to us and are not stored. |

## 12. Version 2 drafts (only if the owner decides to build those parts)

**NOT APPROVED** (not built, not on the approval page).

| id | Where | Draft |
|---|---|---|
| W-V1 | page, hosted pictures | Signed in, you can keep the small picture on Link To Card and the signature links to it. The picture is then public to anyone who has its address. We keep it for as long as your account exists, so that emails you have already sent keep showing it. |
| W-V2 | upload confirmation | I confirm this picture is mine to use. If it shows a person, it shows me, or a person who agreed. |
| W-V3 | Terms | A picture you store for an email signature is served to anyone who has its address, for as long as your account exists or until you delete it. You may store only pictures you have the right to use. We remove pictures that are reported and break these terms. |
| W-V4 | Privacy | **Signature pictures**: the pictures you store for email signatures, their size and when you stored them. Kept until you delete them or your account is deleted. |
| W-V5 | page, measuring linked pictures | To measure linked pictures, this page sends their addresses to our server, which requests each picture and reports its size. Only the addresses are sent, not your signature. |
| W-V6 | Privacy | **Signature picture checks**: the addresses of pictures you ask us to measure. Our server requests them once; the addresses are not kept after the answer. |

---

## 13. Everything marked VERIFY AT SOURCE, in one list

| Fact the wording depends on | Sentences | Source to open or check to do |
|---|---|---|
| Gmail's signature limit of 10,000 characters, and what counts toward it | W-M40, W-F2, W-F6 | https://support.google.com/mail/answer/8395 ; manual check 1 |
| Gmail counts stored messages and attachments toward a mailbox's storage (so "each copy counts against the mailbox it sits in" holds for Gmail too) | W-M23, W-M25, W-D7 (second sentence), W-F4 (first sentence) | https://support.google.com/googleone/answer/9312312 ; manual check 17. Read at the source for Exchange Online (quotas are per mailbox). |
| Gmail does not show pictures stored in the code (`data:`) | W-B46, W-L4 | caniemail project data (read in its files; tests from 2020 and 2024); manual check 4 |
| Gmail's menu names; the place of the picture button; its size choices; where Gmail keeps an uploaded picture | W-G1, W-G2 | https://support.google.com/mail/answer/8395 , https://support.google.com/mail/answer/11468381 ; manual check 2 |
| The Gmail phone app's text-only signature and its fallback to the web signature | W-G3 | manual check 3 |
| Outlook for Windows (classic): menu path; the place of the picture button; whether an inserted picture is shown whole and at what size; that it is placed inside every email; whether Outlook saves the picture again; the signatures folder; roaming signatures | W-G4, W-G5, W-G6, W-M13b | Microsoft Support "Create and add an email signature in Outlook"; https://support.microsoft.com/outlook/outlook-roaming-signatures ; manual checks 5, 6, 7 |
| New Outlook, Outlook on the web, Outlook.com: menu path; what happens to a pasted picture | W-G7 | manual check 9 |
| Outlook for Mac: menu path | W-G8 | https://support.microsoft.com/outlook/create-insert-or-change-a-signature-in-outlook-for-mac ; manual check 10 |
| Apple Mail: menu path, the font tick box's label, that a dragged picture is placed inside every email | W-G9, W-G10 | https://support.apple.com/guide/mail/mail11943/mac ; manual check 10 |
| iPhone: settings path, selecting and copying a signature, shake to undo | W-G11 | manual check 11 |
| Gmail dropping the whole style for newer colour forms; Gmail not reading style blocks inside a message | W-L7, W-L10 | caniemail project notes and data (read in its files); worded as "according to" |
| The cleaned Word or Outlook signature in Outlook for Windows (classic); that the hidden data is not sent with each email | W-S32, W-S41 (both worded as untested), W-S62b, W-F5 (worded as "in the emails we measured") | manual check 8 |
| Which mail apps keep a pasted picture link and which copy the picture into each email | W-B62, W-M12, W-S23 (all worded as "some mail apps" and "we have not confirmed") | manual checks 3, 5, 9, 10; a confirmed mail app is added to `SIGNATURE.keepsLinkedPictures` |
| "40% to 50% larger" for a hand copy | W-M42 | measured by us in Chromium only (38% and 51% on two signatures); re-word as "larger" if the owner prefers no figure |

Facts that were read at the primary source or measured by us and need only a re-check on the ship day:
Microsoft's 5,000-character disclaimer limit (W-M41, W-F2); Microsoft's "SVG files aren't supported in mail
signatures" (W-L6, W-F8); Microsoft's article on pictures inserted larger on scaled Windows screens (W-G5 step 4);
Thunderbird's labels and behaviour, including that it hides remote pictures by default (W-G12, W-G13, W-B38,
W-M12, W-M12b, W-M15); the caniemail data on web fonts (W-B55: not loaded in Gmail and Outlook.com, partial in
Outlook for Windows) and on Apple Mail showing pictures inside an email at their pixel size (W-S65, W-B66); the
base64 overhead of about 37% (W-M13, W-D7; measured by us: +37.56% on a 40,000-byte picture; Microsoft's own
documentation says "approximately 33%" for the encoding alone); the Word file sizes in W-F5 (measured by us on 7
files) and "37 Outlook emails" (measured by us: none held the hidden style list); "a 2.0 MB test picture", "about
2.8 MB" and "under 6 KB" in W-D7 (2,136,458 bytes; 2,923,906 bytes inside an email; 5,387 bytes; a synthetic,
photo-like test picture) and the "2 to 6 KB" in W-F3 (two test pictures); "167 KB" and "under 6 KB" in W-L36
(171,232 bytes for 24 frames; 5,549 bytes for the first frame saved as a GIF); the character figures in W-B33
(582 and 399 for a name in a box, 182 and 204 for a word, with the example addresses).

---

## Added during the build

Drafts the builders added because a sentence the page needs was missing above (2026-12-16, branch `signature-1216`).
**None of them was approved when added. APPROVED by the owner on 2026-12-18 on the approval page (steps 3, 4, 6, 7, 9,
11, 12 and 14), each at its latest draft: W-B82, W-B83, W-B84, W-F0, W-S70 to W-S77, W-S77b, W-M41 (changed), W-M42
(changed) and W-M43. NOT APPROVED (not on the page): W-B42b, W-H4 and W-A14 (no text), W-S59c, W-S59d, W-S78 and
W-S79 (not in the code).** "In the code" says whether the page shows the draft at the finishing commit.

| id | Where | Draft | Added by | In the code |
|---|---|---|---|---|
| W-B42b | stage A | Text in the stage A report; it was not handed to the finishing step and is not in the repository. | stage A | no |
| W-H4 | stage A | Text in the stage A report; it was not handed to the finishing step and is not in the repository. | stage A | no |
| W-A14 | stage A | Text in the stage A report; it was not handed to the finishing step and is not in the repository. | stage A | no |
| W-B82 | error next to a colour box that is not #rrggbb | Write the colour as # and six digits or letters from a to f, for example #2563eb. | lane 3 | yes (`signature-messages.js`) |
| W-B83 | error, the "Other" social link has only its name or only its address (W-B24 talks about "the text") | Fill in both the name and the web address, or leave both empty. | lane 3 | yes (`signature-messages.js`) |
| W-B84 | button in the picture row (it was in the scaffold page) | Remove the picture | lane 3 | yes (the page file) |
| W-F0 | FAQ section heading (the house skeleton has one) | Questions about email signatures. | lane 3 | yes (the page file) |
| W-S70 | short step name for {step} in W-S50, W-S51, W-S52, W-S58 and the finding fix line (`editor-css`) | Word editing settings | lane 3 | yes (`signature-messages.js`) |
| W-S71 | the same (`copy-residue`) | Styling added by copying | lane 3 | yes |
| W-S72 | the same (`colours`) | Colours in six digits | lane 3 | yes |
| W-S73 | the same (`whitespace`) | Extra spaces | lane 3 | yes |
| W-S74 | the same (`spans`) | Empty wrappers | lane 3 | yes |
| W-S75 | the same (`classes`) | Unused class names | lane 3 | yes |
| W-S76 | the same (`images`) | Smaller pictures | lane 3 | yes |
| W-S77 | the fix line of a finding, naming the step that removes it | The step "{steps}" below removes this. | lane 3 | yes (`signature-messages.js`) |
| W-S59c | a reason in W-S50, for a layer-1 difference of kind `links` | a link address would change | lane 2b | no: the page shows no reason for this kind yet |
| W-S59d | a reason in W-S50, for a layer-1 difference of kind `images` | a picture's address type or its size in the code would change | lane 2b | no: as W-S59c |
| W-S78 | picture row in SHRINK, when `optimiseImage` refused the picture (notes `decode-failed`, `encode-failed`, `not-image`, `too-large`, `too-many-pixels`); drafted by lane 2b as "W-S70", renumbered because lane 3's W-S70 is in the code | This picture could not be made smaller in this browser. It was left as it is. | lane 2b | no: the row shows no line for a refused picture yet |
| W-S79 | picture row in SHRINK, note `output-too-large` together with `own-size`; drafted by lane 2b as "W-S71", renumbered for the same reason | This picture is too large to be saved again at its own size here. It was left as it is. | lane 2b | no: as W-S78 |
| W-M41 (changed) | the same row as above, after review finding PAG-6: the internal to-do "re-check on the ship day" was shown to visitors; it is taken out of the sentence (the ship-day check stays in GO-LIVE.md section 22, row 16) | ... (Read on 2026-12-15 at learn.microsoft.com, "Mail flow rule actions in Exchange Online".) | fixer | yes (`signature-messages.js`) |
| W-M42 (changed) | the same row as above, after review finding PAG-7: "40% to 50%" did not contain either measured value (+38% and +51%, research/client-rules.md); the two measured values are given instead | Copy with the buttons. If you select the preview and copy it by hand, your browser adds its own styling and the signature gets larger (38% and 51% larger in our two tests in Chrome). | fixer | yes (the page file) |
| W-M43 | hint at the top of "Over a year" (BUILD and SHRINK) when a number there is outside its range, or emails per day are given without days; the year line is left out then (finding PAG-11). The maxima are tokens from `src/config.ts` | For the year figures, type up to {maxEmails} emails a day, up to {maxDays} days a year and a mailbox size up to {maxGb} GB. | fixer | yes (`signature-messages.js`) |
| W-S77b | the fix line of a finding that more than one step removes (W-S77 joined several step names into one quoted "step"; finding PAG-8) | The steps below remove this: {steps}. | fixer | yes (`signature-messages.js`) |

Notes for the owner, not added as drafts:
- W-B33b reads "1 links: about ... characters of HTML." when one link is filled in. A singular form needs your
  decision.
- The same holds for every count finding at n = 1, the most common case (review finding PAG-8): "1 pictures have no
  text for when they do not show.", "1 styles write a colour ...", "1 tracking pictures were found" (W-LT1), and the
  counts of W-M16 and W-S34. Singular forms need your decision; the drafts are unchanged until then.
- W-B29 reads "This is not a X address." for the X box; "an X address" or "This is not an address on X." needs your
  decision.
- W-L9 lists element names, so a Word signature reads "The signature contained link." (the `<link>` element). A
  wording for element names (for example "parts of the type: link") needs your decision.
- The page's hint under the social link boxes is W-B18 followed by a sentence that is not in this file: You can leave
  out "https://". Approve it with W-B18 or have it taken out. (Approved with W-B18 on 2026-12-18 on the approval page,
  steps 3 and 15.)

### Round 2 (2026-12-16): icons, logos, flags, fonts, colours, plurals, SHRINK fixes

Drafts of the round 2 addendum (`reports/email-signature-tool/spec-round2.md`). **None was approved in round 2. APPROVED
by the owner on 2026-12-18 on the approval page, each at its latest draft: every id below except W-I7, W-I8, W-I9,
W-I10, W-I60 and W-I62 (the page's step 2, APPROVED later that day by the owner's go-ahead of 2026-12-18, 12:54 UTC
("Production release, 2026-12-18" at the end)) and W-F7 (approved on 2026-12-17 at its round 5 text, as W-D3 item 5
was); W-D3 item 1, W-D5 and W-D8 there in the text that round 6 replaced, and in their round 6 text by that go-ahead.**
"(changed)" replaces the draft of the same id above; the earlier text stays above for comparison. Placeholders: `{n}` a
count, `{chars}` a W-N1/W-N2 fragment ("1 character", "1,234 characters"), `{links}`, `{emails}`, `{days}`, `{rules}`,
`{parts}`, `{px}`, `{pictures}` the fragments of the same name, `{dark}` the dark preview colour `#121212`, `{min}` a
threshold from `src/config.ts`. Sentences marked **VERIFY AT SOURCE** rest on search summaries only.

| id | Where | Draft | Added by | In the code |
|---|---|---|---|---|
| W-P2 (changed) | lead | Build a signature, see how big it is, and make an old one smaller. **What you type or paste here is not sent to us:** the page does the work in your browser. No account. | round 2 spec | yes (the page file) |
| W-P2b | directly under W-P10 | If you add icons, logos or flags, the preview loads those small pictures from our server, and readers' mail apps load them from there when they show your emails. Their addresses name only the icon, its colour and size, or a flag's country, never your name, numbers or links. Our code does not record these requests. | round 2 spec | yes (the page file) |
| W-D2 (changed) | "What it does" (one item added after the first) | Builds an HTML email signature from what you type, in five layouts, as a table with the styles written on each part. / Adds, if you choose, icons before your contact details, flags next to phone numbers and the logos of social networks, as small pictures on our server. / Shows its size as you type: characters, bytes, each picture, and about how much it adds to each email. / Works out, from your own numbers, about how much it adds to a mailbox in a year. / Makes a small copy of your photo or logo and tells you the size before and after. / Reads a signature you already have, cleans it, shows what makes it heavy, and gives you a lighter copy. The page lists what the clean-up removed. Every further step is tested and is left out if it would change the look in this browser. / Copies the signature exactly as built, and gives you the HTML, a plain-text version and a file. | round 2 spec | yes (the page file) |
| W-D3 (changed) | "What it does not do" (items 3 and 5 changed) | It does not host your picture. You add it in your mail app, or you give the address of a picture on your own website. / It does not install the signature for you, and it cannot see your mail app. / It does not download or measure pictures that a pasted signature links to, except our own icons and flags, whose sizes it knows. / It cannot show how every mail app will draw the signature. The preview is this browser's. Send yourself an email to check. / It does not change the networks' logos beyond what their brand rules allow: a logo keeps its own colours unless the network allows another one. LinkedIn, YouTube, Snapchat and Discord are written as words. / It does not make right-to-left signatures (for example Arabic or Hebrew) in this version. / It does not check who you are. Use only names, titles and logos that are yours to use. / It makes no claim about energy, carbon or spam filters. It reports sizes. | round 2 spec | yes (the page file) |
| W-D5 (changed) | privacy text | What you type or paste, and the picture you pick, is worked on in this browser tab, with your device's own memory. The page does not send it to us or to anyone else, and it does not save it: not on our server and not in your browser's storage. It leaves the page only when you copy or download it yourself. If you add icons, logos or flags, the preview loads those small pictures from our server; their addresses name only the icon, its colour and size, or a flag's country, and our code does not record these requests. The page, and two helper files it loads when you first shrink a signature or pick a picture, come from our server like any web page, and our visitor statistics count page views. They do not include what you type. | round 2 spec | yes (the page file) |
| W-D8 (changed) | last line under "What it does not do" | LinkedIn, X, Facebook, Instagram, YouTube, GitHub, TikTok, WhatsApp, Telegram, Pinterest, Snapchat, Threads, Discord, Gmail, Outlook, Apple Mail and Thunderbird are trademarks of their respective owners. Link To Card is not affiliated with them. | round 2 spec | yes (the page file) |
| W-F1 (changed) | Is what I type sent anywhere? | No. The page builds, measures and shrinks the signature in your browser. What you type or paste, and the picture you pick, is not sent to us or to anyone else, and the page does not save it. If you add icons, logos or flags, the preview loads them from our server; their addresses name only the icon, its colour and size, or a flag's country. The website counts page views, as on every page. | round 2 spec | yes (the page file) |
| W-F7 (changed) | question and answer | Why are some networks written as words in the logo row? / LinkedIn, YouTube, Snapchat and Discord restrict how their logos may be used, and we have not cleared those uses. Until then they are written as words. The other logos are the networks' own marks, unchanged, in their own colours unless a network allows another one, and they link only to your own page. **VERIFY AT SOURCE** (each network's brand page, icons.md section 2) | round 2 spec | yes (the page file) |
| W-F11 (changed) | Does the signature contain a link to you or a tracker? | No link to our website and no tracker. A signature you build here holds what you typed and, if you add icons, logos or flags, the addresses of those small pictures on our server. Readers' mail apps load them from there; the addresses name only the icon, its colour and size, or a flag's country, and our code does not record these requests. A signature you shrink keeps what was in it; the page lists the tracking pictures it finds. | round 2 spec | yes (the page file) |
| W-A7 (changed) | output promise, BUILD only | The signature has no link to our website, no "made with" line and no tracking picture. Icons, logos and flags you add are small pictures on our server, the same files for everyone. | round 2 spec | yes (the page file) |
| W-B19 (changed) | labels of the social boxes | LinkedIn / X / Facebook / Instagram / YouTube / GitHub / TikTok / WhatsApp / Telegram / Pinterest / Snapchat / Threads / Discord / Other: name / Other: web address | round 2 spec | yes (the page file) |
| W-B27 (changed) | warning under a colour box below the dark minimum | On a dark background ({dark}) this colour has a contrast of {ratio} to 1; our check asks for at least {min}. | round 2 spec | yes (`signature-messages.js`) |
| W-B27b | once under the colours, when any W-B27 shows | No text colour reaches {min} to 1 on both a white background and {dark}, so the starting colours are chosen for white. A mail app's dark mode may also change your colours, so readers may see other ones. | round 2 spec | yes (`signature-messages.js`) |
| W-B28 (changed) | under the colours, when none is below the white minimum | These colours pass our reading check on a white background. | round 2 spec | yes (`signature-messages.js`) |
| W-B33 (changed) | hint under the boxes option (figures +15 characters for `rel="noopener"`; re-measured after the build) | The boxes are drawn by the signature itself, in your main colour. They are not picture files, so they add no picture to your emails, and a mail app that hides pictures has nothing to hide. A name in a box adds about 410 to 600 characters of HTML; a name as a word adds about 200. Neither is a network's logo. We have not tested the boxes in every mail app. | round 2 spec | yes (the page file; re-measured with CORE's working code and short example addresses: a box 405 to 589, a word 185 to 229 characters, so the draft's figures stay) |
| W-B33b (changed) | running total of the social links | {links}: about {chars} of HTML. | round 2 spec | yes (`signature-messages.js`) |
| W-B51 (changed) | labels | Layout / Font of the text / Text size / Main colour / Text colour / Colour of the smaller lines | round 2 spec | yes (the page file) |
| W-B53 (changed) | hint, short layout | The short layout has no picture, no extra line, no address, no button, no icons and no flags. It suits replies. | round 2 spec | yes (the page file) |
| W-B54 (changed) | font names | Arial / Helvetica / Verdana / Tahoma / Trebuchet MS / Georgia / Times New Roman / Courier New / Segoe UI / Your device's system font | round 2 spec | yes (the page file) |
| W-B55 (changed) | hint, fonts | These are common fonts. Each is written with a list of similar fonts to fall back on. Web fonts are not offered, because Gmail does not load them and Outlook does not load them reliably. | round 2 spec | yes (the page file) |
| W-I1 | Contact group: legend and options | Before each contact detail / Icons / Short labels / Nothing | round 2 spec | yes (the page file) |
| W-I2 | hint under W-I1 | Icons are small pictures from our server, in the colour you choose under Look. Some mail apps hide pictures from the web until the reader allows them, Outlook for Windows (classic) among them by default; short labels always show. **VERIFY AT SOURCE** (client-rules.md section 5, search summary; manual check 5) | round 2 spec | yes (the page file) |
| W-I3 | legend of the per-line choices | Show it for | round 2 spec | yes (the page file) |
| W-I4 | per-line checkboxes | Company / Phone / Mobile / WhatsApp / Fax / Email / Website / Booking link / Address | round 2 spec | yes (the page file) |
| W-I5 | alt text of each contact icon, and the word before each line in "Copy as plain text" (followed by ": ") | Company / Phone / Mobile / WhatsApp / Fax / Email / Website / Booking / Address | round 2 spec | yes (`signature-core.js`, work order CORE) |
| W-I6 | short labels written in the signature, phone to address (the company has none) | T: / M: / WA: / F: / E: / W: / B: / A: | round 2 spec | yes (`signature-core.js`, work order CORE) |
| W-I7 | labels of the two new contact boxes | Fax / Booking link | round 2 spec | yes (the page file) |
| W-I8 | hint, booking link | Optional. The web address of a page where people can book a time with you. You can leave out "https://". | round 2 spec | yes (the page file) |
| W-I9 | WhatsApp: legend and options | Where WhatsApp goes / With the social links / With your phone numbers / Both | round 2 spec | yes (the page file) |
| W-I10 | hint, WhatsApp box | Paste your wa.me link, or type your number with + and the country code, for example +1 555 0101. | round 2 spec | yes (`signature-messages.js`) |
| W-I11 | hint, Telegram box | Paste your t.me link, or type your username, for example @alex_example. | round 2 spec | yes (the page file) |
| W-I12 | checkbox | Show a flag before each phone number | round 2 spec | yes (the page file) |
| W-I13 | labels of the flag lists | Flag for the phone number / Flag for the mobile number / Flag for the WhatsApp number / Flag for the fax number | round 2 spec | yes (the page file) |
| W-I14 | first entry of every flag list | No flag | round 2 spec | yes (the page file) |
| W-I15 | note under a flag list, the code belongs to one country | Flag taken from +{code}: {country}. Change it here if it is not right. | round 2 spec | yes (`signature-messages.js`) |
| W-I16 | note under a flag list, the code is shared | +{code} is used by more than one country. Choose yours: the list starts with them. | round 2 spec | yes (`signature-messages.js`) |
| W-I17 | legend and options | A flag in another line / None / After your name / Before your address | round 2 spec | yes (the page file) |
| W-I18 | label of its country list | Country of that flag | round 2 spec | yes (the page file) |
| W-I19 | hint, flags | Flags are small pictures from our server, not emoji characters. | round 2 spec | yes (the page file) |
| W-I20 | meter facts row "Icons and flags" | {pictures} from our server, {bytes} together. Measured: these are the files' exact sizes. Each different picture is counted once. | round 2 spec | yes (`signature-messages.js`) |
| W-I21 | checkbox under the social boxes | Also show your website in this row | round 2 spec | yes (the page file) |
| W-I22 | third option of "How the links look" | Logos (small pictures from our server) | round 2 spec | yes (the page file) |
| W-I23 | legend of the logo size (options W-B56) | Logo size | round 2 spec | yes (the page file) |
| W-I24 | hint under the logo options | Each logo is a small picture on our server and links to your page. LinkedIn, YouTube, Snapchat and Discord are written as words in the row: they restrict how their logos may be used, and we have not cleared those uses. Black logos, such as X, TikTok, GitHub and Threads, are hard to see on a dark background; we keep them as the networks draw them. **VERIFY AT SOURCE** (brand pages, icons.md section 2) | round 2 spec | yes (the page file) |
| W-I30 | Look: legend and options | Colour of icons and logos / Brand colours / Main colour / Grey / Black / White / Your own | round 2 spec | yes (the page file) |
| W-I31 | hint under W-I30 | With brand colours, logos keep each network's own colours and contact icons take your main colour. Most networks do not allow other colours for their logos; those keep their own. | round 2 spec | yes (the page file) |
| W-I32 | note under the colour choice | In their own colours, as their brand rules ask: {names}. | round 2 spec | yes (`signature-messages.js`) |
| W-I33 | warning, icon colour on white | Icons in this colour are hard to see on a white background (contrast {ratio} to 1; our check asks for at least {min}). | round 2 spec | yes (`signature-messages.js`) |
| W-I34 | warning, icon colour on dark | Icons in this colour are hard to see on a dark background ({dark}): contrast {ratio} to 1; our check asks for at least {min}. | round 2 spec | yes (`signature-messages.js`) |
| W-I35 | name of the colour box for screen readers | Your own icon colour | round 2 spec | yes (the page file) |
| W-I40 | label | Font of your name | round 2 spec | yes (the page file) |
| W-I41 | first entry of that list | Same as the text | round 2 spec | yes (the page file) |
| W-I42 | legend and options | Your name / Bold / Regular | round 2 spec | yes (the page file) |
| W-I43 | note, Helvetica chosen | Helvetica is not installed on Windows. Mail apps that run in a browser show Arial there instead; we have not tested which font Outlook for Windows (classic) shows. | round 2 spec | yes (`signature-messages.js`) |
| W-I44 | note, Segoe UI chosen | Segoe UI comes with Windows. On a Mac, an iPhone or an Android phone readers see Arial or a similar font instead. | round 2 spec | yes (`signature-messages.js`) |
| W-I45 | note, system font chosen | This uses each reader's own system font, so it looks different on Windows, on a Mac and on phones. Windows' own font, Segoe UI, comes first in the list. | round 2 spec | yes (`signature-messages.js`) |
| W-I51 | per-email line when icons or flags are present | If your mail app keeps the pictures as links: about {linked} in each email. If it copies them into each email: about {embedded}. Thunderbird keeps links unless you changed its settings. For other mail apps we have not confirmed which happens. | round 2 spec | yes (`signature-messages.js`) |
| W-I52 | the same, Thunderbird | About {linked} in each email. Thunderbird keeps pictures from a website, such as these icons, as links unless you changed its settings. | round 2 spec | yes (`signature-messages.js`) |
| W-I53 | SHRINK picture list, our icons and flags in one row | {pictures} from Link To Card's server ({host}): {bytes} together. If your mail app keeps the links, they are not inside your emails. | round 2 spec | yes (`signature-messages.js`) |
| W-I60 | error, WhatsApp box (`bad-whatsapp`) | Type the number with + and the country code, for example +1 555 0101, or paste a wa.me link. | round 2 spec | yes (`signature-messages.js`) |
| W-I61 | error, Telegram box (`bad-telegram`) | A Telegram username has 5 to 32 letters, digits or underscores and starts with a letter. Or paste your t.me link. **VERIFY AT SOURCE** (Telegram's username rules; written from memory) | round 2 spec | yes (`signature-messages.js`) |
| W-I62 | note, WhatsApp box (`whatsapp-no-number`) | This link holds no phone number, so WhatsApp is shown with the social links only. | round 2 spec | yes (`signature-messages.js`) |
| W-I70 | hint after W-D8, with a link to `/assets/signature-licences.txt` on the last words | The contact icons are Google's Material Symbols (Apache License 2.0), the flags come from flag-icons (MIT licence) and the logos are drawn from Simple Icons (CC0). Licences of the icons and flags. | round 2 spec | yes (the page file) |
| W-S41 (changed) | step `editor-css` (off at first) | Remove settings that Word uses only while editing (spell-check marks and language, style names, theme links, fonts for other alphabets when the text has none) and style rules that match no part. Not tested in Outlook for Windows (classic), which draws signatures with Word. | round 2 spec | yes (the page file) |
| W-S80 | after the `editor-css` step line, when a style block remains | The style block stays: its rules still give parts of the signature their look, such as Word's paragraph spacing and link colour. This version cannot write them onto each part. Word's spacing and tab settings stay too: Outlook for Windows (classic) draws the signature with them. | round 2 spec | yes (`signature-messages.js`) |
| W-M4 (changed) | fact labels | HTML / Plain-text version / Picture / Added to each email / Icons and flags | round 2 spec | yes (`signature-messages.js`) |
| W-M1 (changed) | headline | {chars} of HTML ({htmlBytes}). Pictures: {imageBytes}. | round 2 spec | yes (`signature-messages.js`) |
| W-M1b (changed) | headline | {chars} of HTML ({htmlBytes}). Pictures: {n} not measured. | round 2 spec | yes (`signature-messages.js`) |
| W-M2 (changed) | headline | {chars} of HTML ({htmlBytes}). No pictures. | round 2 spec | yes (`signature-messages.js`) |
| W-M5 (changed) | HTML fact | {chars}, {bytes}. Measured: this is exactly what the copy buttons give you. | round 2 spec | yes (`signature-messages.js`) |
| W-M16s | singular of W-M16 | {n} picture is not measured, because this page does not have its file. The figures above leave it out. | round 2 spec | yes (`signature-messages.js`) |
| W-M20 (changed) | year line | At {emails} on {days}, this signature adds about {total} a year to your sent email, if every email carries it and you keep them all. | round 2 spec | yes (`signature-messages.js`) |
| W-M21 (changed) | year line, two figures | At {emails} on {days}, if every email carries the signature and you keep them all: about {totalLinked} a year if the pictures stay links, about {totalEmbedded} if they are inside each email. | round 2 spec | yes (`signature-messages.js`) |
| W-M31 (changed) | size guide row | HTML: {chars}. Good up to {htmlGoodChars}, heavy above {htmlHeavyChars}. | round 2 spec | yes (`signature-messages.js`) |
| W-M35 (changed) | size guide row | Width: {px}. Above {maxWidthPx} pixels a signature may not fit a mail window or a phone. | round 2 spec | yes (`signature-messages.js`) |
| W-A3 (changed) | copy status | Copied: {chars}. Now paste it into your mail app. | round 2 spec | yes (`signature-messages.js`) |
| W-A11 (changed) | copy status | Copied: {chars}. The picture is not in what you copied. Download it and add it in your mail app: see the steps below. | round 2 spec | yes (`signature-messages.js`) |
| W-S9 (changed) | SHRINK input | Read: {chars} ({bytes}). | round 2 spec | yes (`signature-messages.js`) |
| W-S34 (changed) | SHRINK clean-up | {rules} could not be kept. | round 2 spec | yes (`signature-messages.js`) |
| W-S38s | singular of W-S38 | A picture had {n} clickable area. It was removed, so that link is gone. | round 2 spec | yes (`signature-messages.js`) |
| W-S58 (changed) | step result | {step}: {saved} less. | round 2 spec | yes (`signature-messages.js`) |
| W-S59 (changed) | reasons in W-S50 (items 2 and 3 changed) | some text would change near "{snippet}" / a text style would change / some text would move by up to {px} / {parts} would move by up to {px} / a picture would move or change size / the number of pictures would change / a border or a background would change / the size of the signature would change | round 2 spec | yes (`signature-messages.js`) |
| W-S62b (changed) | SHRINK result with hidden data; {hidden} is W-N17 or W-N18 | Added to each email after cleaning: about {after}. We give no before figure. {hidden} hidden data from Word or Outlook, and in the Outlook emails we measured Outlook did not send that data with each email. Removing it makes the file smaller and helps where characters are limited. It may not make your emails smaller. | round 2 spec | yes (`signature-messages.js`) |
| W-L29 (changed) | finding | A browser added its own styling when this was copied: about {chars} that normally have no effect. | round 2 spec | yes (`signature-messages.js`) |
| W-L30 (changed) | finding | Settings and hidden data from Word or Outlook were found: about {chars}. | round 2 spec | yes (`signature-messages.js`) |
| W-L32 (changed) | finding | Extra spaces, empty wrappers and long colour forms: about {chars} that can go. | round 2 spec | yes (`signature-messages.js`) |
| W-L4s | singular of W-L4 | {n} picture is stored in the code. Gmail does not show such pictures, and its text counts in full in the HTML's characters. | round 2 spec | yes (`signature-messages.js`) |
| W-L5s | singular of W-L5 | {n} picture had an address a mail app cannot use and was taken out. | round 2 spec | yes (`signature-messages.js`) |
| W-L5c | singular of W-L5b | {n} picture uses an address that starts with http://. Web mail pages that are served securely may not show it. Use https://. | round 2 spec | yes (`signature-messages.js`) |
| W-L6s | singular of W-L6 | {n} picture is an SVG, WebP, AVIF, HEIC, TIFF or ICO file. Not every mail app shows these. PNG and JPEG are the safe choices; Microsoft's documentation says SVG is not supported in mail signatures. | round 2 spec | yes (`signature-messages.js`) |
| W-L7s | singular of W-L7 | {n} style writes a colour in a newer form. According to the caniemail project's test notes, Gmail then drops the whole style of that part. | round 2 spec | yes (`signature-messages.js`) |
| W-L10s | singular of W-L10 | {n} part gets its look only from a style block. According to the caniemail project's test data, Gmail does not read style blocks inside a message; there that look is lost. This version cannot move the rules onto the parts. | round 2 spec | yes (`signature-messages.js`) |
| W-L11s | singular of W-L11 | {n} picture has no fixed width and height. Outlook for Windows (classic) can then show it at the wrong size. | round 2 spec | yes (`signature-messages.js`) |
| W-L13s | singular of W-L13 | {n} picture has no text for when it does not show. | round 2 spec | yes (`signature-messages.js`) |
| W-L16s | singular of W-L16 | {n} picture holds more than twice the pixels it is shown at, or fewer than it is shown at. | round 2 spec | yes (`signature-messages.js`) |
| W-L17s | singular of W-L17 | {n} picture is heavier than our size guide. | round 2 spec | yes (`signature-messages.js`) |
| W-L18s | singular of W-L18 | {n} style uses a layout method that Outlook for Windows (classic) does not support. Tables are the safe way. | round 2 spec | yes (`signature-messages.js`) |
| W-L36s | singular of W-L36 | {n} picture is animated. In our test a 24-frame animation was 167 KB, and its first frame alone was under 6 KB. Some versions of Outlook for Windows show only the first frame. | round 2 spec | yes (`signature-messages.js`) |
| W-LT1s | singular of W-LT1 | {n} tracking picture was found (from {hosts}). A tracking picture tells its sender when an email is opened. This version leaves it in. | round 2 spec | yes (`signature-messages.js`) |
| W-N1 / W-N2 | count fragment, characters | {n} character / {n} characters | round 2 spec | yes (`signature-messages.js`, chosen by `counted()`) |
| W-N3 / W-N4 | count fragment, links | {n} link / {n} links | round 2 spec | yes (`signature-messages.js`, chosen by `counted()`) |
| W-N5 / W-N6 | count fragment, emails a day | {n} email a day / {n} emails a day | round 2 spec | yes (`signature-messages.js`, chosen by `counted()`) |
| W-N7 / W-N8 | count fragment, days | {n} day / {n} days | round 2 spec | yes (`signature-messages.js`, chosen by `counted()`) |
| W-N9 / W-N10 | count fragment, style rules | {n} style rule / {n} style rules | round 2 spec | yes (`signature-messages.js`, chosen by `counted()`) |
| W-N11 / W-N12 | count fragment, pixels | {n} pixel / {n} pixels | round 2 spec | yes (`signature-messages.js`, chosen by `counted()`) |
| W-N13 / W-N14 | count fragment, parts | {n} part / {n} parts | round 2 spec | yes (`signature-messages.js`, chosen by `counted()`) |
| W-N15 / W-N16 | count fragment, pictures | {n} picture / {n} pictures | round 2 spec | yes (`signature-messages.js`, chosen by `counted()`) |
| W-N17 / W-N18 | the hidden-data part of W-S62b: W-N17 for 1 byte and for KB or MB, W-N18 for 0 and 2 to 1,023 bytes | {bytes} of this file is / {bytes} of this file are | round 2 spec | yes (`signature-messages.js`, chosen by `bytesPart()`) |

Notes for the owner on round 2 (not drafts):
- The owner's earlier notes above on "1 links", "1 pictures", W-M16 and W-S34 are answered by the W-N fragments and
  the singular sentences (spec-round2.md 1.11).
- The legal privacy policy is not changed in this staging round; before production it may need a line on the icon and
  flag requests (spec-round2.md 6.3).

### Round 2 review fixes (2026-12-17)

Drafts changed or added after the round 2 review (finding ids in brackets). **None was approved in that round. APPROVED
by the owner on 2026-12-18 on the approval page, each at its latest draft: every id below (W-D5 there in the text that
round 6 replaced, and in its round 6 text by the owner's go-ahead of 2026-12-18, 12:54 UTC ("Production release,
2026-12-18" at the end); W-D3 item 5 at its round 5 text, approved on 2026-12-17).** "(changed)" replaces the round 2
draft of the same id above, which stays there for comparison.

| id | Where | Draft | Added by | In the code |
|---|---|---|---|---|
| W-T2 (changed) | meta description [ICO-4: a colour typed for icons is in the icon addresses, so "what you type is not sent" was not exactly true] | Make an HTML email signature for free, without an account. See its size in characters and bytes, and shrink a signature you already use. It runs in your browser: your name, numbers and links are not sent to us. | fixer | yes (the page file) |
| W-P2 (changed) | lead [ICO-4] | Build a signature, see how big it is, and make an old one smaller. **What you type or paste here is not sent to us,** except which icons, colours and flags you choose: the page does the work in your browser. No account. | fixer | yes (the page file) |
| W-P2b (changed) | directly under W-P10 [ICO-4: Gmail serves the pictures from its own copy, and Apple Mail Privacy Protection loads them when a message arrives, not when it is shown (research addition2.md section 4, search summaries)] | If you add icons, logos or flags, the preview loads those small pictures from our server, and readers' mail apps, or their providers' servers, load them from there; Apple Mail may load them when an email arrives, before it is opened. Their addresses name only the icon, its colour and size, or a flag's country, never your name, numbers or links. Our code does not record these requests. **VERIFY AT SOURCE** (Apple's Mail Privacy Protection page) | fixer | yes (the page file) |
| W-D5 (changed) | privacy text [ICO-4] | What you type or paste, and the picture you pick, is worked on in this browser tab, with your device's own memory. The page does not send it to us or to anyone else, and it does not save it: not on our server and not in your browser's storage. It leaves the page only when you copy or download it yourself. The one exception: if you add icons, logos or flags, the preview loads those small pictures from our server, and their addresses name the icon, its colour and size, or a flag's country (so a colour you type, or a country taken from your number, is in them). Our code does not record these requests. The page, and two helper files it loads when you first shrink a signature or pick a picture, come from our server like any web page, and our visitor statistics count page views. They do not include what you type. | fixer | yes (the page file) |
| W-F1 (changed) | Is what I type sent anywhere? [ICO-4] | No, except which icons, colours and flags you choose. The page builds, measures and shrinks the signature in your browser. What you type or paste, and the picture you pick, is not sent to us or to anyone else, and the page does not save it. If you add icons, logos or flags, the preview loads them from our server; their addresses name only the icon, its colour and size, or a flag's country. The website counts page views, as on every page. | fixer | yes (the page file) |
| W-F11 (changed) | Does the signature contain a link to you or a tracker? [ICO-4] | No link to our website and no tracker. A signature you build here holds what you typed and, if you add icons, logos or flags, the addresses of those small pictures on our server. Readers' mail apps, or their providers' servers, load them from there (Apple Mail may do so when an email arrives, before it is opened); the addresses name only the icon, its colour and size, or a flag's country, and our code does not record these requests. A signature you shrink keeps what was in it; the page lists the tracking pictures it finds. **VERIFY AT SOURCE** (as W-P2b) | fixer | yes (the page file) |
| W-A7 (changed) | output promise, BUILD only [ICO-4: a colour of your own makes an address few others use] | The signature has no link to our website, no "made with" line and no tracking picture. Icons, logos and flags you add are small pictures on our server: the same file for everyone who picks the same icon, colour and size, or the same flag. | fixer | yes (the page file) |
| W-I32 (changed) | note under the colour choice [ICO-3, PAG-5: no colour rule was found for Telegram and Threads, and Pinterest's rules allow white, which the catalogue cannot draw; "as their brand rules ask" was not true for every name] | These logos keep their own colours: {names}. Their brand rules do not allow the colour you chose, or we found no rule that allows it. | fixer | yes (`signature-messages.js`) |
| W-D3 (changed), item 5 | "What it does not do" [PAG-5] | (text unchanged) It does not change the networks' logos beyond what their brand rules allow: a logo keeps its own colours unless the network allows another one. LinkedIn, YouTube, Snapchat and Discord are written as words. **VERIFY AT SOURCE** (every brand rule comes from search summaries, spec-round2.md 6.2) | fixer | yes (the page file; the text is unchanged) |
| W-I20s | singular of W-I20 [PAG-6] | {pictures} from our server, {bytes}. Measured: this is the file's exact size. Each different picture is counted once. | fixer | yes (`signature-messages.js`, chosen by `counted()`) |
| W-I53 (changed) | SHRINK picture list, our icons and flags in one row [EMA-5: SHRINK now counts each different picture once, as BUILD does] | {pictures} from Link To Card's server ({host}): {bytes} together. Each different picture is counted once. If your mail app keeps the links, they are not inside your emails. | fixer | yes (`signature-messages.js`) |
| W-I53s | singular of W-I53 [PAG-6] | {pictures} from Link To Card's server ({host}): {bytes}. Each different picture is counted once. If your mail app keeps the link, it is not inside your emails. | fixer | yes (`signature-messages.js`, chosen by `counted()`) |
| W-I54 | per-email line after W-M15, Thunderbird with the picture in the signature's code and icons or flags [PAG-8: W-M15 was dropped when icons were added]; W-I52's second sentence | Thunderbird keeps pictures from a website, such as these icons, as links unless you changed its settings. | fixer | yes (`signature-messages.js`) |
| W-I55 | per-email line after W-I51 when the picture is added in the mail app and icons or flags are present [PAG-8: W-M13's explanation was dropped]; W-M13's second and third sentences | A picture inside an email is coded into letters and digits for sending. That takes about 37% more room than the file, plus a few hundred bytes of header lines for each picture. | fixer | yes (`signature-messages.js`) |

Notes for the owner on these fixes (not drafts):
- W-I31 ("Most networks do not allow other colours for their logos; those keep their own.") is unchanged: icons.md 3.1
  point 1 lists recolouring as forbidden for Facebook, LinkedIn, WhatsApp, Discord, Pinterest, YouTube and GitHub, and
  for X, TikTok and Snapchat per secondary sources (search summaries).
- A Telegram username that ends with "_" is accepted (for example `alex_` becomes `https://t.me/alex_`). Telegram's
  API documentation gives only "5 to 32 letters, digits and underscores"; third-party pages say a username cannot end
  with "_". Refusing it needs your decision (W-I61 would then say so).
- A production page without icons, logos and flags is not possible as built: the page always offers them, so
  publishing it in production means `SIGNATURE_ICONS_ENABLED = "true"` there (GO-LIVE.md section 22).

### Round 3 (2026-12-17): LinkedIn logo, logo size, dark mode, phone preview, Telegram

Drafts of the round 3 addendum (`reports/email-signature-tool/spec-round3.md`). **None was approved in round 3.
Approved since: W-D3 item 5, W-F7, W-I71 and W-I96 at their round 5 text, and the retirement of W-I81 to W-I84
(2026-12-17); W-I23, W-I80, W-I90 to W-I95, W-I24, W-I70, W-I61 and W-P14 at their latest draft (2026-12-18, on the
approval page).** "(changed)"
replaces the latest draft of the same id above, which stays there for comparison. Placeholders as in round 2, plus
`{px}` a W-N11/W-N12 fragment ("30 pixels"), `{name}` a network's name, `{names}` names joined as in W-I32, `{min}`
and `{max}` numbers from `src/config.ts`, `{percent}` a whole percentage such as "85%". Sentences marked **VERIFY AT
SOURCE** rest on search summaries only (icons.md section 2). "In the code" is filled in by the order that writes it.

| id | Where | Draft | Added by | In the code |
|---|---|---|---|---|
| W-I23 (changed) | label of the logo size slider, with its value in an `<output>` [owner item 2] | Logo size: {px} | round 3 spec | yes (the page file: the label; `signature.js` writes the value into `<output id="sig-logo-px">` with W-N11/W-N12) |
| W-I80 | hint under the slider; {min} and {max} are `logoMinPx` and `logoMaxPx` | The height of each logo, from {min} to {max} pixels. Contact icons follow the text size instead. | round 3 spec | yes (the page file, with `[[signature.raw.logoMinPx]]` and `[[signature.raw.logoMaxPx]]`) |
| W-I81 | note when the slider is below a network's smallest size | At this size, {names} would be smaller than their brand rules allow. Choose below how to show each one; the other logos keep your size. **VERIFY AT SOURCE** (Instagram's and LinkedIn's minimum sizes) | round 3 spec | yes (`signature-messages.js`) |
| W-I82 | each name in W-I81 | {name} (at least {px}) | round 3 spec | yes (`signature-messages.js`) |
| W-I83 | legend of the choice per network (`logo_min_<id>`), in the page file per network | {name} at this size | round 3 spec | yes (the page file: LinkedIn, Instagram) |
| W-I84 | the two options of W-I83 | At its smallest size / As a word | round 3 spec | yes (the page file) |
| W-I90 | warning when logos would nearly disappear on the dark preview background | On a dark background ({dark}) these logos are hard to see: {names}. Their contrast with it is below {min} to 1. A signature cannot swap its pictures when a reader's mail app turns dark, so what you choose below is what every reader sees. | round 3 spec | yes (`signature-messages.js`) |
| W-I91 | legend of the choice per network (`logo_dark_<id>`), in the page file per network | {name} on a dark background | round 3 spec | yes (the page file: LinkedIn, X, Instagram, GitHub, TikTok, Pinterest, Threads) |
| W-I92 | the options of W-I91 ("Use the white logo" only for LinkedIn, X, Instagram, GitHub and TikTok) | Keep it / Use the white logo / Show it as a word | round 3 spec | yes (the page file; "Use the white logo" for LinkedIn, X, Instagram, GitHub, TikTok) |
| W-I93 | note when a white logo is chosen in W-I91 | A white logo cannot be seen on a white background. Choose it only if most of your readers see your emails on a dark background. | round 3 spec | yes (the page file, `#sig-logo-white-note`; `signature.js` shows it) |
| W-I94 | note under the dark choices, networks whose rules forbid a shape around the logo (LinkedIn, Pinterest) | {names}: their brand rules do not allow a shape around the logo, so we do not offer a light tile behind it. **VERIFY AT SOURCE** (icons.md 2.1, 2.10) | round 3 spec | yes (`signature-messages.js`) |
| W-I95 | the same, networks for which no rule was found (X, GitHub, TikTok, Threads, Instagram) | {names}: we found no rule that allows a tile behind the logo, so we do not offer one. **VERIFY AT SOURCE** (icons.md 2.3, 2.4, 2.5, 2.9, 2.12) | round 3 spec | yes (`signature-messages.js`) |
| W-I24 (changed) | hint under the logo options [owner items 1 and 3: LinkedIn is a logo; the black-logo sentence is replaced by W-I90] | Each logo is a small picture on our server and links to your page. YouTube, Snapchat and Discord are written as words in the row: they restrict how their logos may be used, and we have not cleared those uses. LinkedIn's logo is LinkedIn's own artwork, shown only in its blue, black or white version. **VERIFY AT SOURCE** (brand pages, icons.md section 2) | round 3 spec | yes (the page file) |
| W-D3 (changed), item 5 | "What it does not do" [owner item 1] | (other items unchanged) It does not change the networks' logos beyond what their brand rules allow: a logo keeps its own colours unless the network allows another one, and LinkedIn's logo is only LinkedIn's own blue, black or white file. YouTube, Snapchat and Discord are written as words. **VERIFY AT SOURCE** (as round 2) | round 3 spec | yes (the page file) |
| W-F7 (changed) | question and answer [owner items 1 to 3] | Why are some networks written as words in the logo row? / YouTube, Snapchat and Discord restrict how their logos may be used, and we have not cleared those uses. Until then they are written as words. A logo is also written as a word when you choose that, below its smallest size or for a dark background. The other logos are the networks' own marks, unchanged, in their own colours unless a network allows another one, and they link only to your own page. LinkedIn's logo is LinkedIn's own file. **VERIFY AT SOURCE** (each network's brand page, icons.md section 2) | round 3 spec | yes (the page file) |
| W-I70 (changed) | hint after W-D8, with a link to `/assets/signature-licences.txt` on the last words [owner item 1] | The contact icons are Google's Material Symbols (Apache License 2.0), the flags come from flag-icons (MIT licence) and the logos are drawn from Simple Icons (CC0), except LinkedIn's, which is LinkedIn's own artwork. Licences of the icons and flags. | round 3 spec | yes (the page file) |
| W-I71 | served licence file `site/public/assets/signature-licences.txt`, new section after section 3 | 3a. LinkedIn logo / The LinkedIn logo is LinkedIn's own artwork (the [in] logo files of LinkedIn's brand kit, in blue, black and white), scaled down by Link To Card and otherwise unchanged, as a link to the LinkedIn page entered by the person who makes the signature. It is LinkedIn's trademark, used under LinkedIn's brand terms. The licences in this file do not cover it. | round 3 spec | `site/public/assets/signature-licences.txt` section 3a, verbatim (heading line, then the text wrapped at the file's width; checked by `tests/node/signature-icons.test.ts`) |
| W-I61 (changed) | error, Telegram box (`bad-telegram`) [owner item 5; "starts with a letter" was from memory and is dropped] | A Telegram username has 5 to 32 letters (a to z), digits or underscores, and it does not end with an underscore. Or paste your t.me link. | round 3 spec | yes (`signature-messages.js`) |
| W-P14 | note under a preview that is scaled down to fit its box [owner item 4] | Shown at {percent} to fit this box. The signature itself keeps its size. | round 3 spec | yes (`signature-messages.js`; under each of the three previews) |

Notes for the owner (not drafts):
- The round 2 note about Telegram usernames that end with "_" is settled by your item 5: they are refused.
- When `SIGNATURE.linkedinLogo` is turned off, W-I24, W-D3 item 5, W-F7 and W-I70 as changed here are no longer true;
  a test then fails until they are changed back.

### Round 3 review fixes (2026-12-17)

Drafts added or changed by the fixes of the round 3 review. **None was approved in that round. Approved since: the
retirement of W-I81 and W-I81s and W-I96 at its round 5 text (2026-12-17); W-I90s, W-I94s and W-I95 (2026-12-18, on
the approval page).** "(changed)" replaces the draft of
the same id in "Round 3" above, which stays there for comparison. Placeholders as in "Round 3", plus `{tile}` a
W-N11/W-N12 fragment.

| id | Where | Draft | Added by | In the code |
|---|---|---|---|---|
| W-I81 (changed) | note when the slider is below the smallest size of two or more networks [OUT-4: 30 for Instagram is the owner's figure (Instagram's rule says 29) and 22 for LinkedIn is ours (its rule is 21 px on the [in] box), so the sentence no longer says the brand rules forbid the size] | At this size, {names} would be smaller than the smallest sizes we use for them, which are based on their brand rules. Choose below how to show each one; the other logos keep your size. | round 3 review fixer | yes (`signature-messages.js`) |
| W-I81s | singular of W-I81, one network [PAG-2] | At this size, {names} would be smaller than the smallest size we use for it, which is based on its brand rules. Choose below how to show it; the other logos keep your size. | round 3 review fixer | yes (`signature-messages.js`, chosen by `counted()`) |
| W-I90s | singular of W-I90, one logo [PAG-2] | On a dark background ({dark}) this logo is hard to see: {names}. Its contrast with that background is below {min} to 1. A signature cannot swap its pictures when a reader's mail app turns dark, so what you choose below is what every reader sees. | round 3 review fixer | yes (`signature-messages.js`, chosen by `counted()`) |
| W-I94s | singular of W-I94, one network [PAG-2] | {names}: its brand rules do not allow a shape around the logo, so we do not offer a light tile behind it. **VERIFY AT SOURCE** (icons.md 2.1, 2.10) | round 3 review fixer | yes (`signature-messages.js`, chosen by `counted()`) |
| W-I95 (changed) | the same note, networks for which no rule was found: X, GitHub, TikTok, Threads [BRA-1, OUT-2: Instagram is no longer named here; its rules allow a tile, W-I96]. Text unchanged | {names}: we found no rule that allows a tile behind the logo, so we do not offer one. **VERIFY AT SOURCE** (icons.md 2.4, 2.5, 2.9, 2.12) | round 3 review fixer | yes (`signature-messages.js`) |
| W-I96 | the same note, a network whose rules allow its logo on a tile (Instagram), one sentence per network; {tile} is its smallest size (30) plus its clear space (half the logo's size) on both sides, {max} is `logoMaxPx` [BRA-1, OUT-2] | {name}: its rules allow its logo on a tile in a row of icons. With the clear space they ask for around the logo, the tile would be {tile} tall at the logo's smallest size here, more than the largest logo size ({max}), so we do not offer one. **VERIFY AT SOURCE** (icons.md 2.3: "Using a white glyph on a gray background. Using the white glyph with a solid background"; clear space "half the glyph's size on all sides") | round 3 review fixer | yes (`signature-messages.js`) |

Notes for the owner on these fixes (not drafts):
- Instagram's rules allow its logo on a tile in a row of icons (its white glyph on a grey or solid tile). A tile that
  keeps Instagram's clear space inside it and Instagram at its smallest size (30) is 60 pixels tall, more than the
  slider's largest size (40), so no tile is built and W-I96 says why. A tile for Instagram needs your decision (a
  larger tile, or the clear space counted outside the tile).
- Below 22 pixels with "At its smallest size" (the default), LinkedIn is drawn at 22 pixels, taller than the other
  logos, with 22 pixels of space around it. LinkedIn's rules say its logo must not be the most prominent element:
  whether "As a word" should be LinkedIn's default below 22 is your decision.

### Round 4 (2026-12-17): LinkedIn square, one logo size, alignment

Drafts of the round 4 addendum (`reports/email-signature-tool/spec-round4.md`). **None was approved in round 4.
Every row below was replaced or retired in round 5, which the owner approved on 2026-12-17.** "(changed)"
replaces the latest draft of the same id above, which stays there for comparison. Placeholders as in round 3, plus
`{slider}` the logo size the visitor chose and `{px}` the size every logo is shown at, both W-N11/W-N12 fragments ("30
pixels"); `{names}` names joined with ", " as in W-I90. Sentences marked **VERIFY AT SOURCE** rest on search summaries
only (no brand page could be opened; `.../scratchpad/sig-r4/audit/brand.md`). "In the code" is filled in by the order
that writes it.

| id | Where | Draft | Added by | In the code |
|---|---|---|---|---|
| W-I81 (changed) | note when the slider is below the smallest size of two or more networks [owner item 2: the other logos now follow the raised size, so "the other logos keep your size" is no longer true and is dropped] | At this size, {names} would be smaller than the smallest sizes we use for them, which are based on their brand rules. Choose below how to show each one. | round 4 spec | `site/public/assets/js/signature-messages.js` MESSAGES['W-I81'], verbatim; shown by `signature.js` (renderLogoChoices) in `#sig-logo-min-note`, each name as W-I82; checked by `tests/node/signature-messages.test.ts` and `signature-page.test.ts` |
| W-I81s (changed) | singular of W-I81, one network [owner item 2] | At this size, {names} would be smaller than the smallest size we use for it, which is based on its brand rules. Choose below how to show it. | round 4 spec | `site/public/assets/js/signature-messages.js` MESSAGES['W-I81s'], verbatim; `#sig-logo-min-note` for one network (`counted`); checked by `tests/node/signature-messages.test.ts` and `signature-page.test.ts` |
| W-I84 (changed) | the two options of W-I83, per network; {px} is that network's smallest size (LinkedIn 21, Instagram 30), printed from `src/config.ts` [owner item 2: the default raises the whole row] | All logos at least {px} / As a word | round 4 spec | `site/pages/tools/email-signature-generator.html`, the labels of the radios `logo_min_linkedin` and `logo_min_instagram` (values `raise`, checked, and `word`): "All logos at least [[signature.raw.logoNetworkMinPx.linkedin]] pixels" (21) and "...instagram]] pixels" (30), tokens from `scripts/signature-site-tokens.ts`; "As a word"; checked by `tests/node/signature-page.test.ts` |
| W-I85 | note while the whole logo row is shown larger than the slider, two or more networks raise it; {names} those networks, in the order of the links [owner item 2] | So that every logo stays the same size, all logos are shown at {px} instead of {slider}. To keep {slider}, show these as words below: {names}. | round 4 spec | `site/public/assets/js/signature-messages.js` MESSAGES['W-I85'], verbatim; shown by `signature.js` in `#sig-logo-raise-note` (`<p class="hint">` after `#sig-logo-min-note`) while the row is larger than the slider (`logoRowSize`), {px} and {slider} as W-N11/W-N12, {names} the raisers joined with ", "; checked by `tests/node/signature-messages.test.ts` and `signature-page.test.ts` |
| W-I85s | singular of W-I85, one network raises the row [owner item 2] | So that every logo stays the same size, all logos are shown at {px} instead of {slider}. To keep {slider}, show {names} as a word below. | round 4 spec | `site/public/assets/js/signature-messages.js` MESSAGES['W-I85s'], verbatim; `#sig-logo-raise-note` when one network raises the row (`counted`); checked by `tests/node/signature-messages.test.ts` and `signature-page.test.ts` |
| W-D3 (changed), item 5 | "What it does not do" [owner item 1: LinkedIn's logo is now the [in] square of its file, without the registered-trademark sign] | (other items unchanged) It does not change the networks' logos beyond what their brand rules allow: a logo keeps its own colours unless the network allows another one, and LinkedIn's logo is only the [in] square of LinkedIn's own blue, black or white file, without the small registered-trademark sign beside it, which cannot be read at signature sizes. YouTube, Snapchat and Discord are written as words. **VERIFY AT SOURCE** (LinkedIn's logo page: the logo may appear without its trademark symbol when the symbol would not be legible; brand.md 1; and as round 2 for the other networks) | round 4 spec | `site/pages/tools/email-signature-generator.html`, "What it does not do", fifth item, verbatim; checked by `tests/node/signature-page.test.ts` |
| W-F7 (changed) | question and answer [owner item 1] | Why are some networks written as words in the logo row? / YouTube, Snapchat and Discord restrict how their logos may be used, and we have not cleared those uses. Until then they are written as words. A logo is also written as a word when you choose that, below its smallest size or for a dark background. Apart from LinkedIn's, the logos are the networks' own marks, unchanged, in their own colours unless a network allows another one, and they link only to your own page. LinkedIn's logo is the [in] square from LinkedIn's own file, without the small registered-trademark sign beside it, which cannot be read at these sizes. **VERIFY AT SOURCE** (each network's brand page, icons.md section 2; LinkedIn's logo page, brand.md 1) | round 4 spec | `site/pages/tools/email-signature-generator.html`, FAQ, question and answer verbatim; checked by `tests/node/signature-page.test.ts` |
| W-I71 (changed) | served licence file `site/public/assets/signature-licences.txt`, section 3a [owner item 1] | 3a. LinkedIn logo / The LinkedIn logo is LinkedIn's own artwork, from the [in] logo files of LinkedIn's brand kit (blue, black and white). Link To Card uses only the [in] square of each file: the registered-trademark sign beside it is cropped off, because it cannot be read at the sizes of an email signature. Nothing else is changed: the square keeps LinkedIn's shape, colour and proportions and is scaled down. It is a link to the LinkedIn page entered by the person who makes the signature. It is LinkedIn's trademark, used under LinkedIn's brand terms. The licences in this file do not cover it. | round 4 spec | `site/public/assets/signature-licences.txt` section 3a, verbatim (heading line, then the text wrapped at the file's width of 116 characters, indented by three spaces; replaces round 3's text; checked by `tests/node/signature-icons.test.ts`, "LinkedIn licences") |

Unchanged and still true after round 4 (no new draft): W-I23, W-I24 (LinkedIn's logo is still LinkedIn's own artwork,
in blue, black or white), W-I70, W-I80, W-I82 (it now prints 21 for LinkedIn), W-I83, W-I90 to W-I96, W-P14, W-I61.

Notes for the owner (not drafts):
- LinkedIn's registered-trademark sign: LinkedIn's logo page (via search) lets the logo appear without it when the logo
  is so small that the symbol "would no longer be visible or legible"; at every logo size here the "R" is 3 pixels tall
  or less. No LinkedIn text was found that allows or forbids cropping the file LinkedIn provides. LinkedIn could confirm
  (trademarkrequest@linkedin.com). Built as you decided.
- Which symbol LinkedIn names for emails: the same page (via search) gives the ® version to "digital materials served on
  product microsites and ads" and the ™ version to "print and digital materials not served on sites like emails, case
  studies, and presentations". On a plain reading, LinkedIn's rule for emails names the ™ version, while the [in] files
  you supplied carry the ® (the sentence can be read more than one way). With the crop neither symbol is shown, which
  LinkedIn's legibility exception allows; if a symbol is ever wanted in emails, it would be the ™ artwork (ask LinkedIn),
  not the ® file.
- LinkedIn's smallest size is now 21 pixels: the picture is the [in] square, which fills 536 of its 537 rows, so the
  [in] is 20.96 pixels tall at 21 (anti-aliasing). For an [in] of at least a full 21 pixels the minimum would be 22.
- No mail app could be tested here (Outlook, Apple Mail and the Gmail apps cannot run in this environment); the
  alignment was measured in Chromium only.

#### The round 3 and round 4 drafts to approve, with their current text (owner item 6)

Every visitor-visible sentence that round 3 or round 4 added or changed, at its latest version. The final stage of
round 4 checks each against the code and sends this list. **Status: W-I81 to W-I85s retired and W-D3 item 5, W-F7,
W-I71 and W-I96 replaced in round 5 (approved 2026-12-17); every other row APPROVED by the owner on 2026-12-18 on the
approval page, at the text below.** Placeholders as above; **VERIFY AT SOURCE** marks as in the
rows they come from.

| id | Where it shows | Current draft |
|---|---|---|
| W-I23 | label of the logo size slider | Logo size: {px} |
| W-I80 | hint under the slider | The height of each logo, from {min} to {max} pixels. Contact icons follow the text size instead. |
| W-I81 | note, two or more networks below their smallest size | At this size, {names} would be smaller than the smallest sizes we use for them, which are based on their brand rules. Choose below how to show each one. |
| W-I81s | the same, one network | At this size, {names} would be smaller than the smallest size we use for it, which is based on its brand rules. Choose below how to show it. |
| W-I82 | each name in W-I81 | {name} (at least {px}) |
| W-I83 | legend of the choice per network | {name} at this size |
| W-I84 | its two options | All logos at least {px} / As a word |
| W-I85 | note, the row is raised by two or more networks | So that every logo stays the same size, all logos are shown at {px} instead of {slider}. To keep {slider}, show these as words below: {names}. |
| W-I85s | the same, one network | So that every logo stays the same size, all logos are shown at {px} instead of {slider}. To keep {slider}, show {names} as a word below. |
| W-I90 | warning, logos hard to see on a dark background | On a dark background ({dark}) these logos are hard to see: {names}. Their contrast with it is below {min} to 1. A signature cannot swap its pictures when a reader's mail app turns dark, so what you choose below is what every reader sees. |
| W-I90s | the same, one logo | On a dark background ({dark}) this logo is hard to see: {names}. Its contrast with that background is below {min} to 1. A signature cannot swap its pictures when a reader's mail app turns dark, so what you choose below is what every reader sees. |
| W-I91 | legend of the dark choice per network | {name} on a dark background |
| W-I92 | its options ("Use the white logo" only for LinkedIn, X, Instagram, GitHub, TikTok) | Keep it / Use the white logo / Show it as a word |
| W-I93 | note when a white logo is chosen | A white logo cannot be seen on a white background. Choose it only if most of your readers see your emails on a dark background. |
| W-I94 | note, networks whose rules forbid a shape around the logo | {names}: their brand rules do not allow a shape around the logo, so we do not offer a light tile behind it. **VERIFY AT SOURCE** |
| W-I94s | the same, one network | {names}: its brand rules do not allow a shape around the logo, so we do not offer a light tile behind it. **VERIFY AT SOURCE** |
| W-I95 | note, networks with no tile rule found | {names}: we found no rule that allows a tile behind the logo, so we do not offer one. **VERIFY AT SOURCE** |
| W-I96 | note, Instagram's tile | {name}: its rules allow its logo on a tile in a row of icons. With the clear space they ask for around the logo, the tile would be {tile} tall at the logo's smallest size here, more than the largest logo size ({max}), so we do not offer one. **VERIFY AT SOURCE** |
| W-I24 | hint under the logo options | Each logo is a small picture on our server and links to your page. YouTube, Snapchat and Discord are written as words in the row: they restrict how their logos may be used, and we have not cleared those uses. LinkedIn's logo is LinkedIn's own artwork, shown only in its blue, black or white version. **VERIFY AT SOURCE** |
| W-D3, item 5 | "What it does not do" | It does not change the networks' logos beyond what their brand rules allow: a logo keeps its own colours unless the network allows another one, and LinkedIn's logo is only the [in] square of LinkedIn's own blue, black or white file, without the small registered-trademark sign beside it, which cannot be read at signature sizes. YouTube, Snapchat and Discord are written as words. **VERIFY AT SOURCE** |
| W-F7 | question and answer | Why are some networks written as words in the logo row? / YouTube, Snapchat and Discord restrict how their logos may be used, and we have not cleared those uses. Until then they are written as words. A logo is also written as a word when you choose that, below its smallest size or for a dark background. Apart from LinkedIn's, the logos are the networks' own marks, unchanged, in their own colours unless a network allows another one, and they link only to your own page. LinkedIn's logo is the [in] square from LinkedIn's own file, without the small registered-trademark sign beside it, which cannot be read at these sizes. **VERIFY AT SOURCE** |
| W-I70 | hint about the icons' sources, with the licence link | The contact icons are Google's Material Symbols (Apache License 2.0), the flags come from flag-icons (MIT licence) and the logos are drawn from Simple Icons (CC0), except LinkedIn's, which is LinkedIn's own artwork. Licences of the icons and flags. |
| W-I71 | served licence file, section 3a | 3a. LinkedIn logo / The LinkedIn logo is LinkedIn's own artwork, from the [in] logo files of LinkedIn's brand kit (blue, black and white). Link To Card uses only the [in] square of each file: the registered-trademark sign beside it is cropped off, because it cannot be read at the sizes of an email signature. Nothing else is changed: the square keeps LinkedIn's shape, colour and proportions and is scaled down. It is a link to the LinkedIn page entered by the person who makes the signature. It is LinkedIn's trademark, used under LinkedIn's brand terms. The licences in this file do not cover it. |
| W-I61 | error in the Telegram box | A Telegram username has 5 to 32 letters (a to z), digits or underscores, and it does not end with an underscore. Or paste your t.me link. |
| W-P14 | note under a preview drawn smaller to fit its box | Shown at {percent} to fit this box. The signature itself keeps its size. |

### Round 5 (2026-12-17): no logo minimums

Drafts of the round 5 addendum (`reports/email-signature-tool/spec-round5.md`). **APPROVED by the owner on 2026-12-17:
the four changed drafts below and the seven retirements** (see "The round 5 drafts to approve" below). Approval is of
the wording; the **VERIFY AT SOURCE** marks stay until those facts are checked at the source. "(changed)" replaces the latest draft of the same id above, which stays there for comparison. "Retired in
round 5" means the sentence is taken out of the page and its scripts; its earlier rows above stay as history and are
not deleted. Placeholders as in round 4. Sentences marked **VERIFY AT SOURCE** rest on search summaries only (no brand
page could be opened; `.../scratchpad/sig-r4/audit/brand.md`). "In the code" says where each sentence is once round 5's
orders A and B are committed; the final stage checks every cell against the code.

The owner's request (2026-12-17, verbatim): "Insta should has a logo too. And logo minimum size looks big, can you make
minimim size smaller?" The owner's choice, asked which minimum (verbatim): "No minimums at all - Every logo, LinkedIn
included, follows the slider from 16 px. Breaks both Instagram's 29 px and LinkedIn's 21 px guidelines; no raise note
ever shows." So every logo is drawn at the slider's size, and the sentences below that said or implied that the logos
follow the networks' smallest sizes, or that LinkedIn's artwork is used under LinkedIn's brand terms, are made true.

| id | Where | Draft | Added by | In the code |
|---|---|---|---|---|
| W-D3 (changed), item 5 | "What it does not do" [round 5: "beyond what their brand rules allow" is no longer true, because every logo now follows the slider, also below Instagram's 29 px and LinkedIn's 21 px; the sentence now speaks only of shape and colour] | It does not reshape or recolour the networks' logos beyond what each network allows: a logo keeps its own colours unless the network allows another one, and LinkedIn's logo is only the [in] square of LinkedIn's own blue, black or white file, without the small registered-trademark sign beside it, which cannot be read at signature sizes. YouTube, Snapchat and Discord are written as words. **VERIFY AT SOURCE** (each network's colour rules, icons.md section 2; LinkedIn's logo page on the trademark symbol, brand.md 1) | round 5 spec | `site/pages/tools/email-signature-generator.html`, "What it does not do", fifth item, verbatim (order B); checked by `tests/node/signature-page.test.ts` |
| W-F7 (changed) | question and answer [round 5: no logo is written as a word because of its size any more; "below its smallest size" is dropped] | Why are some networks written as words in the logo row? / YouTube, Snapchat and Discord restrict how their logos may be used, and we have not cleared those uses. Until then they are written as words. A logo is also written as a word when you choose that for a dark background. Apart from LinkedIn's, the logos are the networks' own marks, unchanged, in their own colours unless a network allows another one, and they link only to your own page. LinkedIn's logo is the [in] square from LinkedIn's own file, without the small registered-trademark sign beside it, which cannot be read at these sizes. **VERIFY AT SOURCE** (each network's brand page, icons.md section 2; LinkedIn's logo page, brand.md 1) | round 5 spec | `site/pages/tools/email-signature-generator.html`, FAQ, question and answer verbatim (order B); checked by `tests/node/signature-page.test.ts` |
| W-I71 (changed) | served licence file `site/public/assets/signature-licences.txt`, section 3a [round 5: "used under LinkedIn's brand terms" is dropped: the owner accepted those terms, but the logo is now also drawn below the 21 px minimum of LinkedIn's guidelines] | 3a. LinkedIn logo / The LinkedIn logo is LinkedIn's own artwork, from the [in] logo files of LinkedIn's brand kit (blue, black and white). Link To Card uses only the [in] square of each file: the registered-trademark sign beside it is cropped off, because it cannot be read at the sizes of an email signature. Nothing else is changed: the square keeps LinkedIn's shape, colour and proportions and is scaled down. It is a link to the LinkedIn page entered by the person who makes the signature. It is LinkedIn's trademark. The licences in this file do not cover it. | round 5 spec | `site/public/assets/signature-licences.txt` section 3a, verbatim (heading line, then the text wrapped at the file's width of 116 characters, indented by three spaces; order A); checked by `tests/node/signature-icons.test.ts`, "LinkedIn licences" |
| W-I96 (changed) | note under the dark choices, a network whose rules allow its logo on a tile (Instagram); one sentence per network, so it has no plural form [round 5: its reason, a tile taller than the largest logo at the logo's smallest size (60 px against 40), is no longer true: at 16 px a tile with Instagram's clear space would be 32 px; the owner decided in round 4 to offer no tile] | {name}: its rules allow its logo on a tile in a row of icons, but we do not offer a tile behind it. **VERIFY AT SOURCE** (icons.md 2.3: "Using a white glyph on a gray background. Using the white glyph with a solid background") | round 5 spec | `site/public/assets/js/signature-messages.js` MESSAGES['W-I96'], verbatim; shown by `signature.js` (renderLogoChoices) in `#sig-logo-tile-note` with {name} only (order B); checked by `tests/node/signature-messages.test.ts` and `signature-page.test.ts` |

Retired in round 5 (taken out of the page and its scripts by order B; their rows above stay):

| id | Where it was | Its last draft |
|---|---|---|
| W-I81 | note, two or more networks below their smallest size | At this size, {names} would be smaller than the smallest sizes we use for them, which are based on their brand rules. Choose below how to show each one. |
| W-I81s | the same, one network | At this size, {names} would be smaller than the smallest size we use for it, which is based on its brand rules. Choose below how to show it. |
| W-I82 | each name in W-I81 | {name} (at least {px}) |
| W-I83 | legend of the choice per network (LinkedIn, Instagram) | {name} at this size |
| W-I84 | its two options | All logos at least {px} / As a word |
| W-I85 | note, the row raised by two or more networks | So that every logo stays the same size, all logos are shown at {px} instead of {slider}. To keep {slider}, show these as words below: {names}. |
| W-I85s | the same, one network | So that every logo stays the same size, all logos are shown at {px} instead of {slider}. To keep {slider}, show {names} as a word below. |

Unchanged and still true after round 5 (no new draft): W-I23, W-I24, W-I70, W-I80 (now true at every size: every logo
is the slider's height), W-I90, W-I90s, W-I91, W-I92, W-I93, W-I94, W-I94s, W-I95, W-P14, W-I61. No new sentence is
added. These fourteen are not approved: of round 5, only the eleven rows of "The round 5 drafts to approve" are.
(Since 2026-12-18 all fourteen are APPROVED, on the owner's approval page, steps 3, 5, 6 and 13.)

Notes for the owner (not drafts):
- No sentence of the page says any more that the logos follow the networks' smallest sizes, and none says that they do
  not. Instagram's logo at 16 to 28 pixels and LinkedIn's at 16 to 20 pixels are below the smallest sizes their
  guidelines give (29 pixels; 21 pixels on the [in]; both from search summaries of their official pages). A sentence
  telling visitors so is not drafted here; it was offered to the owner separately, and the owner declined it on
  2026-12-17 (verbatim: "Leave out the optional guideline line under the size slider.").
- LinkedIn at 16, 17 and 19 pixels: the blue between the "i" and the "n" is one pixel wide, so on screens without high
  resolution the "in" looks softer than at 21 pixels. It is LinkedIn's file scaled down, nothing redrawn.
- Default size unchanged (36 pixels): only a visitor who moves the slider below 30 or 21 pixels gets smaller logos than
  round 4 drew.

#### The round 5 drafts to approve, with their current text

Every visitor-visible sentence round 5 changed or retired, at its latest version (R6). The final stage of round 5
checks each against the code and sends this list. **APPROVED by the owner on 2026-12-17, all eleven rows** (verbatim:
"Approved: 1. All four wording changes (W-D3 item 5, W-F7, W-I71, W-I96) and the seven retired items."). The
**VERIFY AT SOURCE** marks of W-D3 item 5, W-F7 and W-I96 stay: approving the wording does not check those facts.

| id | Where it shows | Round 5 | Current draft |
|---|---|---|---|
| W-D3, item 5 | "What it does not do" | changed | It does not reshape or recolour the networks' logos beyond what each network allows: a logo keeps its own colours unless the network allows another one, and LinkedIn's logo is only the [in] square of LinkedIn's own blue, black or white file, without the small registered-trademark sign beside it, which cannot be read at signature sizes. YouTube, Snapchat and Discord are written as words. **VERIFY AT SOURCE** |
| W-F7 | question and answer | changed | Why are some networks written as words in the logo row? / YouTube, Snapchat and Discord restrict how their logos may be used, and we have not cleared those uses. Until then they are written as words. A logo is also written as a word when you choose that for a dark background. Apart from LinkedIn's, the logos are the networks' own marks, unchanged, in their own colours unless a network allows another one, and they link only to your own page. LinkedIn's logo is the [in] square from LinkedIn's own file, without the small registered-trademark sign beside it, which cannot be read at these sizes. **VERIFY AT SOURCE** |
| W-I71 | served licence file, section 3a | changed | 3a. LinkedIn logo / The LinkedIn logo is LinkedIn's own artwork, from the [in] logo files of LinkedIn's brand kit (blue, black and white). Link To Card uses only the [in] square of each file: the registered-trademark sign beside it is cropped off, because it cannot be read at the sizes of an email signature. Nothing else is changed: the square keeps LinkedIn's shape, colour and proportions and is scaled down. It is a link to the LinkedIn page entered by the person who makes the signature. It is LinkedIn's trademark. The licences in this file do not cover it. |
| W-I96 | note, Instagram's tile | changed | {name}: its rules allow its logo on a tile in a row of icons, but we do not offer a tile behind it. **VERIFY AT SOURCE** |
| W-I81 | note, networks below their smallest size | retired in round 5 | (no longer shown) |
| W-I81s | the same, one network | retired in round 5 | (no longer shown) |
| W-I82 | each name in W-I81 | retired in round 5 | (no longer shown) |
| W-I83 | legend "{name} at this size" | retired in round 5 | (no longer shown) |
| W-I84 | "All logos at least {px} / As a word" | retired in round 5 | (no longer shown) |
| W-I85 | note, the row raised | retired in round 5 | (no longer shown) |
| W-I85s | the same, one network | retired in round 5 | (no longer shown) |

### Round 6 (2026-12-18): fixes

Drafts of the round 6 addendum (`reports/email-signature-tool/spec-round6.md`, section 1). **APPROVED on 2026-12-18 at
12:54 UTC by the owner's go-ahead (the approval page's step 17; "Production release, 2026-12-18" at the end).**
Placeholders as in round 4: {px} is a number of pixels with its word ("682 pixels"), {maxWidthPx} the guide's number.

The owner's words (2026-12-18, verbatim): "Fix first." Round 6 section 1 fixes two bugs: a doubled comma in the
address and the role line (no sentence changes), and the width the meter reports, which is now the signature's natural
width, its width when nothing forces it narrower, with a disclaimer (text made to wrap) held to the width of the rest
(spec-round6.md 1.2). One sentence is added so that the width line says so when it matters.

| id | Where | Draft | Added by | In the code |
|---|---|---|---|---|
| W-M35b | size guide row, width, in BUILD and SHRINK, in place of W-M35 when text made to wrap (BUILD: the disclaimer; SHRINK: a block of text wider than {maxWidthPx} pixels on one line) would be wider than the rest of the signature on one line | Width: {px}, not counting text that wraps to fit the mail window, such as a disclaimer. Above {maxWidthPx} pixels a signature may not fit a mail window or a phone. | round 6 spec | `site/public/assets/js/signature-messages.js` MESSAGES['W-M35b'], verbatim; shown by `signature.js` (renderBudget) when the measured width is `held` (order of spec-round6.md 1.6, step 3); checked by `tests/node/signature-page.test.ts` |

Unchanged and still true after round 6 (no new draft): W-M35 (its {px} is now the natural width: without a disclaimer,
the signature's width in a window wider than it; its second sentence is the guide), W-P14 (now also shown when a
signature whose text could wrap is wider than its box, as round 3 intended), the "Approximate preview." paragraph.
Round 6 approved nothing by itself: W-M35b was a draft, and these three kept the status they had. (On 2026-12-18 the
owner approved W-M35 and W-P14 on the approval page; W-P4, the "Approximate preview." paragraph, is in its step 2, and
W-M35b in its step 17: both APPROVED later that day by the owner's go-ahead.)

#### Round 6 part 2: picture links (2026-12-18)

Drafts of the round 6 addendum, section 2 (`reports/email-signature-tool/spec-round6.md`, "Picture links").
**APPROVED on 2026-12-18 at 12:54 UTC by the owner's go-ahead (the approval page's step 17; "Production release,
2026-12-18" at the end), every row but W-B97, which was added at release and not shown to the owner.** The owner's
approval earlier that day on the approval page came before this part and covered only the earlier text of W-B61,
W-B62, W-B62b, W-D3 item 1, W-D5, W-D8 and W-G13; their "(changed)" rows here are the text approved by the go-ahead.
"(changed)" replaces the latest draft of the same id above, which stays there for comparison. `{service}` is
one name of W-B96. **VERIFY AT SOURCE** marks a claim about Google, Dropbox, Microsoft, Apple or Box that rests on a
search summary or on our reading of a link's form (`research/picture-links.md`, evidence grades in its section 0): no
page of Google, Dropbox, Apple or Box could be opened, and nothing was requested from their file hosts. "In the code" is
filled in by the order that writes it (spec-round6.md 2.10, step 3).

The owner's words (2026-12-18, verbatim): "And i understand that the tool doesn't host photos, but the user should be
able to add logo on it, find a way. I remember that some tools allow google drive links gor logos". The "It is on a
website" choice now also takes a Google Drive or Dropbox share link and turns its text into the picture's own address;
links that can never show a picture are refused with a sentence that says what to do. The tool still hosts nothing and
loads nothing from the address.

| id | Where | Draft | Added by | In the code |
|---|---|---|---|---|
| W-B61 (changed) | option "hosted" of "How the picture gets into your emails" | It is on a website, in Google Drive or in Dropbox **VERIFY AT SOURCE** (that a converted Google Drive or Dropbox address shows in mail apps: research/picture-links.md 2.2 and 4; the live tests T1 to T19 of its section 8) | round 6 spec, part 2 | built (round 6 part 2): the page file, the `span` of `label[data-delivery="hosted"]`; checked by `tests/node/signature-page.test.ts` ("round 6: picture links") |
| W-B62 (changed) | explanation under the hosted choice; only the first sentence changes | Put the small picture on a website you control, in Google Drive or in Dropbox, and paste its address here. The signature then points to it. In mail apps that keep the link, the picture is not inside your emails and adds only its address. Some mail apps copy the picture into each email when you paste the signature; the meter shows both cases. Readers see a linked picture only if their mail app loads pictures from the web, and only while the file stays at that address. **VERIFY AT SOURCE** (as W-B61; the rest as before, section 13) | round 6 spec, part 2 | built (round 6 part 2): the page file, the first `p.hint` of the hosted block; checked by `signature-page.test.ts` ("round 6: picture links") |
| W-B62b (changed) | hint under the address field (`#sig-h-image_url`); one sentence added before the last | Is your logo already on your own website? Open the site, right-click the logo, choose the entry that copies the picture's address, and paste it here. For a picture in Google Drive or Dropbox, paste its share link. Choose the same picture above too, so the signature gets the right width and height. **VERIFY AT SOURCE** (as W-B61) | round 6 spec, part 2 | built (round 6 part 2): the page file; checked by `signature-page.test.ts` ("round 6: picture links") |
| W-B85 | note under the address field (`#sig-image-link`), first line, when the address that goes into the signature is a converted Google Drive or Dropbox address; the converted address follows in a `code` element | Recognised as a {service} link. The signature uses this address for the picture: | round 6 spec, part 2 | built (round 6 part 2): `signature-messages.js` MESSAGES['W-B85'], verbatim; shown by `signature.js` (renderPictureLink); checked by `tests/node/signature-page.test.ts` (ROUND6B, "round 6: picture links") |
| W-B86 | the same note, Google Drive: second paragraph, first sentence | In Google Drive, share the file with "Anyone with the link". **VERIFY AT SOURCE** (Drive's sharing option "Anyone with the link"; Gmail help support.google.com/mail/answer/11468381: the image's sharing "must be set to public"; research 2.3, search summary) | round 6 spec, part 2 | built (round 6 part 2): `signature-messages.js` MESSAGES['W-B86']; renderPictureLink; checked by `tests/node/signature-page.test.ts` (ROUND6B, "round 6: picture links") |
| W-B87 | the same note, Dropbox: second paragraph, first sentence | In Dropbox, set the link so that anyone who has it can see the file. **VERIFY AT SOURCE** (Dropbox's link settings; help.dropbox.com/share/force-download: a raw=1 link "should be available to anyone with no restrictions"; research 4, search summary) | round 6 spec, part 2 | built (round 6 part 2): `signature-messages.js` MESSAGES['W-B87']; renderPictureLink; checked by `tests/node/signature-page.test.ts` (ROUND6B, "round 6: picture links") |
| W-B88 | the same paragraph, Google Drive only | Google does not document this address for pictures in emails, so it may stop working without notice. **VERIFY AT SOURCE** (research 2.2: neither the lh3 nor the thumbnail address is documented by Google; Exclaimer's help: it "may become ineffective without warning", research 2.4; search summaries) | round 6 spec, part 2 | built (round 6 part 2): `signature-messages.js` MESSAGES['W-B88']; renderPictureLink; checked by `tests/node/signature-page.test.ts` (ROUND6B, "round 6: picture links") |
| W-B89 | the same paragraph, both services | If you delete the file or stop sharing it, the picture can stop showing, also in emails you have already sent. **VERIFY AT SOURCE** (Gmail help 11468381: a deleted Drive image no longer shows in the signature, search summary; unsharing and Dropbox: inferred; "can" because a mail app that keeps its own copy of the picture may still show it, as W-B62 and W-M12 say) | round 6 spec, part 2; changed in its review fixes (spec-round6.md 2.12, R6B-PW1): the build's draft said "the picture stops showing" | built (round 6 part 2): `signature-messages.js` MESSAGES['W-B89']; renderPictureLink; checked by `tests/node/signature-page.test.ts` (ROUND6B, "round 6: picture links") |
| W-B90 | the same paragraph, both services, last | Upload the small picture from "Download the small picture" above, not your original file. | round 6 spec, part 2 | built (round 6 part 2): `signature-messages.js` MESSAGES['W-B90']; renderPictureLink; checked by `tests/node/signature-page.test.ts` (ROUND6B, "round 6: picture links") |
| W-B91 | the same note, third paragraph: the words of the link to the converted address (it opens in a new tab) | Open the picture address | round 6 spec, part 2 | built (round 6 part 2): `signature-messages.js` MESSAGES['W-B91']; renderPictureLink (`a`, `href` the converted address, `target="_blank"`, `rel="noopener noreferrer"`); checked by `tests/node/signature-page.test.ts` (ROUND6B, "round 6: picture links") |
| W-B92 | the same paragraph, after the link; W-B91 and W-B92 read as one sentence | and check it in a private window: if you see the picture there, anyone with the address can see it. **VERIFY AT SOURCE** (that a signed-out request gets what readers' mail apps get: research section 8, T8, T9, T15, T18) | round 6 spec, part 2 | built (round 6 part 2): `signature-messages.js` MESSAGES['W-B92']; renderPictureLink; checked by `tests/node/signature-page.test.ts` (ROUND6B, "round 6: picture links") |
| W-B93 | error under the address field, a link of OneDrive, SharePoint, Google Photos, iCloud Drive or Box (`link-unusable`) | Mail apps cannot show pictures from {service} share links. Put the picture on your website, in Google Drive or in Dropbox, and paste its address here. **VERIFY AT SOURCE** (OneDrive and SharePoint: research 5, Microsoft's Q&A and Graph pages read at the source; Google Photos: research 3, inferred from the link's form; iCloud Drive and Box: inferred from the link's form, spec-round6.md 2.7, not in the research) | round 6 spec, part 2 | built (round 6 part 2): `signature-messages.js` MESSAGES['W-B93']; `signature.js` errorText; checked by `tests/node/signature-page.test.ts` (ROUND6B, "round 6: picture links") and `tests/node/signature-messages.test.ts` |
| W-B94 | error, a Google Drive or Dropbox folder link (`link-folder`) | This is a {service} folder link. Open the picture itself in {service} and copy its link. **VERIFY AT SOURCE** (the folder links' forms: research 2.1 and 4) | round 6 spec, part 2 | built (round 6 part 2): `signature-messages.js` MESSAGES['W-B94']; errorText; checked by `tests/node/signature-page.test.ts` (ROUND6B, "round 6: picture links") and `tests/node/signature-messages.test.ts` |
| W-B95 | error, a Google Drive address that names no picture file: a Docs, Sheets, Slides or Forms file, My Drive, an address without a file id (`link-not-file`); not a chart published as a picture or a slide exported as one (`/pubchart`, `/export/png`, `/export/jpeg`, `/export/svg`: kept as typed, spec-round6.md 2.12) | This link does not lead to a picture file in Google Drive. Open the picture itself in Google Drive and copy its link. **VERIFY AT SOURCE** (the links' forms: research 2.1) | round 6 spec, part 2 | built (round 6 part 2): `signature-messages.js` MESSAGES['W-B95']; errorText; checked by `tests/node/signature-page.test.ts` (ROUND6B, "round 6: picture links") |
| W-B96 | {service} in W-B85, W-B93 and W-B94, by the service the converter names (drive, dropbox, onedrive, sharepoint, photos, icloud, box) | Google Drive / Dropbox / OneDrive / SharePoint / Google Photos / iCloud Drive / Box | round 6 spec, part 2 | built (round 6 part 2): `signature-messages.js` MESSAGES['W-B96']; `part('W-B96', SERVICE_WORD[service])`; checked by `tests/node/signature-page.test.ts` (ROUND6B, "round 6: picture links") and `tests/node/signature-messages.test.ts` |
| W-B97 | error under the address field, a Dropbox address that is not a share link (`link-not-share`): a page of Dropbox's website (`/home/...`, `/preview/...`, `/work/...`, any path outside `/s/` and `/scl/fi/` that is not a folder link) or the short-lived address a Dropbox link redirects to (`uc<random>.dl.dropboxusercontent.com/cd/0/inline/...`, `/cd/0/get/...`); not `dl.dropboxusercontent.com/scl/fi/...` or `/s/...`, which are kept as typed (spec-round6.md 2.13) | This Dropbox address is not a share link, so the picture may not show in emails. Open the picture itself in Dropbox and copy its share link. **VERIFY AT SOURCE** (the links' forms: research 4; that a page of Dropbox's website is not a picture: research/picture-links-live.md section 3, where a link's `dl=0` preview page is HTML and Chromium did not load it as a picture; the short-lived host: the same section, a new host and token on every request, never reached in those tests, so whether such an address keeps showing the picture was not tested) | added at release on 2026-12-18 to carry out round 6 decision 5 as the owner's main chat told the owner (refuse Dropbox addresses that are not share links); its text was not shown to the owner, so the owner's approval of 2026-12-18 (12:54 UTC) does not cover it (spec-round6.md 2.13). Changed in the release review the same day: its first text said the address "can stop working", which is untrue for a page of Dropbox's website, which never shows the picture | built (release): `signature-messages.js` MESSAGES['W-B97'], verbatim; errorText (`link-not-share`); checked by `tests/node/signature-page.test.ts` (RELEASE, "round 6 decision 5") and `tests/node/signature-messages.test.ts` |
| W-D3 (changed), item 1 | "What it does not do", first item (item 5, approved, is unchanged) | It does not host your picture. You add it in your mail app, or you give the address of a picture on your own website, in Google Drive or in Dropbox. **VERIFY AT SOURCE** (as W-B61) | round 6 spec, part 2 | built (round 6 part 2): the page file; checked by `signature-page.test.ts` ("round 6: picture links") |
| W-D5 (changed) | privacy text: one sentence changes [the new link sends the converted address to Google or Dropbox when the visitor opens it] | (other sentences unchanged) It leaves the page only when you copy or download it yourself, or open the picture address the page shows you. | round 6 spec, part 2 | built (round 6 part 2): the page file; checked by `signature-page.test.ts` ("round 6: picture links") |
| W-D8 (changed) | trademark line under "What it does not do" [the page now names seven more products] | LinkedIn, X, Facebook, Instagram, YouTube, GitHub, TikTok, WhatsApp, Telegram, Pinterest, Snapchat, Threads, Discord, Gmail, Outlook, Apple Mail, Thunderbird, Google Drive, Google Photos, Dropbox, OneDrive, SharePoint, iCloud Drive and Box are trademarks of their respective owners. Link To Card is not affiliated with them. | round 6 spec, part 2 | built (round 6 part 2): the page file; checked by `signature-page.test.ts` ("round 6: picture links") |
| W-G13 (changed) | install guide, Thunderbird, the note [the picture's address may now be a Google Drive or Dropbox address, which is not the visitor's own website] | A picture that is linked from a website stays a link unless you changed Thunderbird's settings. A picture inside the signature's code is sent by Thunderbird as an attachment in every message. | round 6 spec, part 2, review fixes (spec-round6.md 2.12, R6B-PW2): "your website" became "a website", the rest unchanged | built (round 6 part 2 review fixes): `signature-guides.js` GUIDES.thunderbird.notes; checked by `tests/node/signature-page.test.ts` ("W-G13 (changed)") |

Unchanged and still true after part 2 (no new draft): W-B63 (share links start with https://), W-B14, W-B70 (also shown
in the status line for a refused link; the error under the field says why), W-B76, W-M7b ("This page cannot check which
file is at your address"), W-M12 and W-M12b ("a picture from a website": Google's and Dropbox's servers are websites),
W-F1 (the page sends nothing; only the visitor opens the link), W-P2, W-B42 (the button W-B90 names). W-G13 said "your
website" and has a changed draft above (review fixes). Approved and untouched: W-D3 item 5, W-F7, W-I71, W-I96.
(Of the unchanged ones, the owner approved all but W-B14 on 2026-12-18 on the approval page; W-B14 is in its step 2,
APPROVED later that day by the owner's go-ahead.)

VERIFY AT SOURCE in this part, in one list:

| Fact the wording depends on | Sentences | Source to open or check to do |
|---|---|---|
| A converted Google Drive address (`https://lh3.googleusercontent.com/d/ID`) and a Dropbox `raw=1` address show the picture in mail apps, signed out | W-B61, W-B62, W-B62b, W-D3 item 1, W-B92 | research/picture-links.md section 8, T1 to T19 (the lead's live tests) |
| Drive's sharing option is "Anyone with the link"; the picture must be shared publicly | W-B86 | support.google.com/mail/answer/11468381; support.google.com/drive (sharing) |
| A Dropbox link must be open to anyone who has it | W-B87 | help.dropbox.com/share/force-download; Dropbox's link settings |
| Google does not document the lh3 or thumbnail address for email | W-B88 | research 2.2 and 2.4 (Exclaimer, Google Workspace Updates) |
| Deleting or unsharing the file can break the picture in emails already sent (not where the mail app kept its own copy) | W-B89 | support.google.com/mail/answer/11468381; a test: unshare a test file and reopen a sent test email |
| OneDrive, SharePoint, Google Photos, iCloud Drive and Box share links are pages, not pictures | W-B93 | research 3 and 5; iCloud Drive and Box: one test link each, opened signed out |
| The Drive and Dropbox folder and file link forms | W-B94, W-B95 | research 2.1 and 4 |
| Dropbox addresses that are not share links may not show the picture in emails: a page of Dropbox's website is not a picture, and the short-lived `uc....dl.dropboxusercontent.com` address changes on every request | W-B97 | research 4; research/picture-links-live.md section 3 |

Notes for the owner (not drafts):
- The page does not check that the picture loads: W-B91 and W-B92 ask the visitor to open the address in a private
  window. A check by the page would need Google's and Dropbox's hosts in the site's security policy, and in a browser
  signed in to Google or Dropbox it could show a private file as working (research section 9).
- W-B92 says "anyone with the address can see it", not "your recipients will see it too": readers' mail apps, and mail
  services that load pictures through their own servers, were not tested with these addresses, and one forum reports
  that one service cannot load Drive pictures (research 2.3, Front).
- W-B89 says "delete ... or stop sharing", not "move": moving a Drive file to another folder keeps its address (inferred);
  deleting includes moving it to the bin. Since the review fixes it says "can stop showing" (the build's draft: "stops
  showing"): W-B62 and W-M12 on the same screen say that some mail apps copy the picture into each email, and those
  emails keep their copy. The brief of this round said "breaks the picture in every email already sent"
  (spec-round6.md 2.11, question 12).

### Approval page, 2026-12-18

The owner's approval page ("Signature tool approvals", a private page for the owner) showed every visitor-visible
sentence of the tool at its latest draft on staging `c41d9d20` (round 5), in 16 steps, each item with its id, where it
shows and its text, plus the lines with no id and the decisions with a default. **APPROVED by the owner on 2026-12-18,
between 04:19 and 04:26 UTC, on that page: every item of its steps 1 and 3 to 16, with no change asked** (the page's
saved ticks: each of these steps approved, no item marked "Needs a change"). That is 343 items with an id of this file
(W-D3 counted by its items: 1 to 4 and 6 to 8), the ten lines with no id and the twelve decisions. Approval is of the
wording as the page showed it; the **VERIFY AT SOURCE** marks stay. **NOT APPROVED on the page: step 2, "Preview, mail
app, your details and contact"** (the page numbers it 2; its 36 ids are listed below), and round 6, which the page
added later as steps 17 and 18. Both were APPROVED later that day by the owner's go-ahead ("Production release,
2026-12-18", next sections but one); step 19, W-X1 and W-X2, was not.

| Page step | Ids approved, each at its latest draft in this file |
|---|---|
| 1. Top of the page, tile and tools list | W-T1, W-T2, W-P7, W-P1, W-P2, W-P10, W-P5, W-P6, W-P8, W-P2b, W-C4, W-C5, W-C1, W-C2, W-C3, W-H1, W-H2, W-H3 |
| 3. Social links, button line and disclaimer | W-B17, W-B18, W-B19, W-B29, W-B30, W-B31, W-B32, W-B33, W-B33b, W-B20, W-B21, W-B22, W-B23, W-B24, W-B25, W-B83, W-I11, W-I21, W-I61 |
| 4. Picture | W-B34, W-B35, W-B36, W-B37, W-B38, W-B39, W-B40, W-B40b, W-B42, W-B43, W-B44, W-B81, W-B45, W-B47, W-B48, W-B80, W-B49, W-B60, W-B64, W-B65, W-B41, W-B66, W-B61, W-B62, W-B62b, W-B63, W-B76, W-B70, W-B67, W-B68, W-B46, W-B84 |
| 5. Logos, icons and flags | W-I1, W-I2, W-I3, W-I4, W-I5, W-I6, W-I12, W-I13, W-I14, W-I15, W-I16, W-I17, W-I18, W-I19, W-I22, W-I23, W-I24, W-I32, W-I80, W-I90, W-I90s, W-I91, W-I92, W-I93, W-I94, W-I94s, W-I95 |
| 6. Colours, fonts and layout | W-B50, W-B51, W-B52, W-B53, W-B54, W-B55, W-B56, W-B57, W-B26, W-B27, W-B28, W-B82, W-B27b, W-I30, W-I31, W-I33, W-I34, W-I35, W-I40, W-I41, W-I42, W-I43, W-I44, W-I45, W-P14 |
| 7. Size meter | W-M0, W-M1, W-M1b, W-M2, W-M3, W-M4, W-M5, W-M6, W-M7, W-M7b, W-M8, W-M9, W-M27, W-M10, W-M12, W-M12b, W-M13, W-M13b, W-M14, W-M11, W-M15, W-M16, W-M17, W-M18, W-M19, W-M24, W-M20, W-M21, W-M22, W-M22b, W-M25, W-M23, W-M26, W-M30, W-M31, W-M32, W-M32b, W-M33, W-M34, W-M35, W-M36, W-M39, W-M40, W-M41, W-M43, W-I20, W-I51, W-I52, W-M16s, W-I20s, W-I54, W-I55 |
| 8. Counting words | W-N1 to W-N16 |
| 9. Copy, download and install steps | W-M42, W-A1, W-A2, W-A13, W-A3, W-A11, W-A12, W-A4, W-A5, W-A6, W-A7, W-A7b, W-A8, W-A9, W-A10, W-G0, W-G0b, W-G12, W-G13, W-G14 |
| 10. Shrink: pasting and the report | W-S1, W-S2, W-S3, W-S4, W-S8, W-S9, W-S5, W-S6, W-S7, W-S13, W-S14, W-S10, W-S11, W-S30, W-S30b, W-S32, W-S33, W-S31, W-S34, W-S36, W-S37, W-S37b, W-S38, W-S12, W-S20, W-S22, W-S22b, W-S23, W-S24, W-S25, W-S26, W-S27, W-S66, W-S67, W-S69 |
| 11. Shrink: optional steps and results | W-S39, W-S40, W-S16, W-S41, W-S42, W-S43, W-S45, W-S46, W-S47, W-S53, W-S65, W-S68, W-S57, W-S58, W-S50, W-S59, W-S50b, W-S51, W-S52, W-S61, W-S62, W-S62b, W-S64, W-S55, W-S60, W-S63, W-S70, W-S71, W-S72, W-S73, W-S74, W-S75, W-S76, W-I53, W-S80, W-S38s, W-N17, W-N18, W-I53s |
| 12. Findings | W-L4, W-L5, W-L5b, W-L6, W-L7, W-L9, W-L10, W-L11, W-L13, W-L16, W-L17, W-L18, W-L29, W-L30, W-L32, W-L36, W-LT1, W-L0, W-S77, W-S77b, W-L4s, W-L5s, W-L5c, W-L6s, W-L7s, W-L10s, W-L11s, W-L13s, W-L16s, W-L17s, W-L18s, W-L36s, W-LT1s |
| 13. Below the tool | W-D1, W-D2, W-D3 items 1, 2, 3, 4, 6, 7 and 8, W-D8, W-D4, W-D5, W-D6, W-D7, W-I70 |
| 14. Questions and answers | W-F1, W-F2, W-F3, W-F4, W-F5, W-F6, W-F8, W-F9, W-F10, W-F11, W-F12, W-F0 |

**Approved only in the text that round 6 replaced.** The page showed these seven before round 6 changed them; the
approval covers that earlier text only, and their round 6 versions ("Round 6 part 2": W-B61, W-B62, W-B62b, W-D3 item
1, W-D5, W-D8, W-G13, each "(changed)") were NOT APPROVED on the page; the go-ahead of 12:54 UTC approved them.

| id | The approved text is the row in |
|---|---|
| W-B61 | section 2: "It is on a website: I have its address" |
| W-B62 | section 2 ("Put the small picture on a website you control and paste its address here. ...") |
| W-B62b | section 2 ("Is your logo already on your own website? ... so the signature gets the right width and height.") |
| W-G13 | section 5: "A picture that is linked from your website stays a link unless you changed Thunderbird's settings. A picture inside the signature's code is sent by Thunderbird as an attachment in every message." |
| W-D3 item 1 | section 8: "It does not host your picture. You add it in your mail app, or you give the address of a picture on your own website." |
| W-D5 | "Round 2 review fixes" (the paragraph that starts "What you type or paste, and the picture you pick, ...") |
| W-D8 | "Round 2": "LinkedIn, X, Facebook, Instagram, YouTube, GitHub, TikTok, WhatsApp, Telegram, Pinterest, Snapchat, Threads, Discord, Gmail, Outlook, Apple Mail and Thunderbird are trademarks of their respective owners. Link To Card is not affiliated with them." |

Where the page showed another text than the row, the page's text is the one approved:
- W-C4: only the heading "More free tools." (the draft's second sentence was never on the page).
- W-B18: the draft followed by "You can leave out "https://"." (the same words as W-B9; also step 15).
- W-G0: as numbered steps, with the picture step before "Save.": "1. Copy the signature with the button above. 2. In
  your mail app, open the settings, find "Signature", make a new signature, click into its box and paste. 3. If you
  chose to add the picture in your mail app: in the signature box, delete the words "[Put your picture here]" and,
  with the cursor in the same place, use the mail app's button for inserting a picture to add the small picture you
  downloaded. 4. Save. 5. Send yourself an email to check it." (step 3 only when the picture is added in the mail app).
- W-M40: its "Wording until verified" (the page showed that one; decision 6 keeps it).
- The page flagged W-B29 ("a X address"), W-L9 (element names such as "link") and W-H2 (no exception for icon,
  colour and flag choices) as open to change; the owner asked for none, so they are approved as they are.

Lines with no id, approved (step 15), at the text the page showed: the end of the social links hint ("You can leave
out "https://"."); the headings "What it does", "What it does not do" and "FAQ"; the /tools link name "Email signature
generator"; the file names (`email-signature.htm`, page title "Email signature"; `picture.png` or the file's own name;
`signature-picture-{n}.png` and `picture-{n}.png`); the example values (Alex Example, Sales Manager, Example Co, +1 555
0100, alex@example.com, example.com); the 252 country and territory names of the flag lists; sections 1 to 4 of the
licence file `site/public/assets/signature-licences.txt`.

Step 2 (36 ids), NOT APPROVED on the page, APPROVED at 12:54 UTC by the go-ahead: W-P3, W-P9, W-P4, W-P11, W-P12,
W-P13, W-B1, W-B2, W-B3, W-B71, W-B72, W-B73, W-B74, W-B75, W-B79, W-B4, W-B5, W-B78, W-B6, W-B7, W-B77, W-B8, W-B16,
W-B9, W-B10, W-B11, W-B12, W-B13, W-B14, W-B15, W-I7, W-I8, W-I9, W-I10, W-I60, W-I62.

NOT APPROVED, not on the page: W-G1 to W-G11 (shown only once a mail app is verified; decision 7), W-X1 and W-X2
(redrafted below; decision 4), W-V1 to W-V6 (version 2), W-B42b, W-H4 and W-A14 (no text), W-S59c, W-S59d, W-S78 and
W-S79 (not in the code). Round 6 (the page's steps 17 and 18): W-M35b, W-B85 to W-B96, the seven "(changed)" rows of
"Round 6 part 2" and round 6's eleven decisions, NOT APPROVED on the page and APPROVED at 12:54 UTC by the go-ahead
(decision 5 changed: "Production release, 2026-12-18").

The twelve decisions of step 16 are approved as defaults; GO-LIVE.md section 22 records them with the follow-ups they
create. Those about wording: decision 4 (W-X1 and W-X2 redrafted, below, and sent to the owner before production),
decision 6 (Gmail's limit stays worded "is reported to" until Google's page is checked; the verified wording is sent
then), decision 7 (W-G1 to W-G11 are sent after the owner's tests confirm each mail app's menus) and decision 12
(sentences marked VERIFY AT SOURCE go live as worded once the owner's mail tests have checked what they can; "How to
read it" at the top). The production release of 2026-12-18 goes without W-X1 and W-X2 and without the owner's mail
tests ("Production release, 2026-12-18").

### W-X1 and W-X2, round 6 redraft (2026-12-18)

**NOT APPROVED, and not on the site.** The owner has not seen them on any page (the approval page's step 19 was not
ticked), and the lead does not read the owner's go-ahead of 2026-12-18 as covering them: the production release of
that day goes without them, and the Terms and the Privacy Policy are unchanged (GO-LIVE.md section 22, step 3).
Decision 4 of the owner's approval page (approved 2026-12-18): the first drafts (section 11) were
written before the icons, logos and flags and say that nothing typed is sent and that the tool collects nothing, which
is no longer exactly true. These redrafts say what the tool on `signature-1216` does. They are on no page; GO-LIVE.md
section 22, step 3 of "How production gets it", applies them once approved. They replace section 11's drafts.

| id | Where it goes | Draft |
|---|---|---|
| W-X1 (round 6 redraft) | Terms (`site/content/terms.md`), section 2 "What the service is": a paragraph in its own `<!-- feature:signature -->` block after the other tools' paragraphs (after the `feature:ai` one, before "## 3. Your account"), in the form of the `feature:toolkit` paragraph on the browser-only Merge PDF and Image to PDF tools; front matter `updated.signature: <ship day>` | The website also offers a free email signature generator. It builds, measures and shrinks signatures in your browser: your name, contact details and links, the signatures you paste and the pictures you choose there are not sent to us. Its icons, logos and flags are small pictures on our server: the page loads them from there, and signatures you copy point to them there, by addresses that name only the icon or logo, its colour and size, or a flag's country and size. You are responsible for what you put in a signature, and you may use only names, titles and pictures that you have the right to use. Some of the sizes the tool shows are estimates, and it cannot test a signature in your mail app: check it before you use it. |
| W-X2 (round 6 redraft) | Privacy (`site/content/privacy.md`), section 2 "What we collect": one table row (data, then where it comes from) in its own `<!-- feature:signature -->` block after the `feature:charts` row, like the rows of the other free tools; front matter `updated.signature: <ship day>` | **Email signature generator**: the requests for its icon, logo and flag pictures, which come from our server. Their addresses name only the icon or logo, its colour and size, or a flag's country and size; the page can take the country from the calling code of a phone number you type. Like every request to this website they pass through Cloudflare (section 4); our code does not record them. Your name, contact details and links, the signatures you paste and the pictures you choose stay in your browser, and the page itself does not contact Google or Dropbox. / Your browser requests the pictures when the page shows icons, logos or flags. Readers' mail apps, or their providers' servers, request them when they show a signature that has them. A picture you give by its address is loaded from that address, not from us; a Google Drive or Dropbox picture address that the page shows is opened only if you open it. |

The code facts they rest on (branch `signature-1216` at `15714ea`):
- **Everything else stays in the browser.** The tool's scripts (`site/public/assets/js/signature*.js`) contain no
  `fetch`, `XMLHttpRequest`, `sendBeacon`, `localStorage`, `sessionStorage` or IndexedDB. Their only requests are the
  two helper bundles from our own site, loaded with `import()` (`vendor/signature-png.js` when a PNG is first made,
  `vendor/signature-html.js` on the first use of SHRINK). Both forms are `method="dialog"` and their submit is cancelled
  (`signature.js`), so nothing is posted. A chosen picture is made smaller in the browser (`signature-images.js`).
- **Icon and logo addresses** (`iconSrc` in `signature-core.js`): `{base}/i/s3/{glyph}-{rrggbb}-{px}.png`, the glyph
  being the icon or the network's logo. **Flag addresses** (`flagSrc`): `{base}/assets/signature-flags/v1/{cc}-{16 or
  20}.png`. `{base}` is empty in the preview (the page's own server) and the page's own origin in a copied signature
  (`iconBase`, `https://linktocard.com` in production). With "Show a flag before each phone number", the flag is taken
  from the number's calling code (W-I15) unless the visitor picks another.
- **What the server records.** `/i/s3/` is the Worker route `src/signature/route.ts` (registered in
  `src/routes/images.ts`): it checks the name, draws the PNG from a bundled recipe and answers with
  `Cache-Control: public, max-age=31536000, immutable`, keeping a copy in Cloudflare's edge cache (`caches.default`).
  It has no `console` output, no rate limit and no D1, R2 or KV access; the app-wide middleware in `src/index.ts` only
  adds a request id and response headers to the answer. Only `app.onError` writes to the log, and only for an
  unexpected exception (the request id and the error, not the address); nothing in the route throws in normal use.
  `wrangler.toml` sets no observability, Logpush or tail consumer. The flags are static files: `run_worker_first` does
  not include `/assets/*`, so Cloudflare's asset service serves them and our code never runs for them. Requests answered
  from a browser's own cache do not reach our server at all. Cloudflare, our host, handles every request
  (Privacy section 4), which is why W-X2 names it.
- **Google and Dropbox.** The page never loads a converted address: `renderPictureLink` in `signature.js` writes it as
  text and as a link (`target="_blank"`, `rel="noopener noreferrer"`) that only the visitor opens, and the preview
  shows the visitor's chosen file (`buildPreview` takes a `blob:` or `data:` source, never the address). The site's
  Content-Security-Policy (`site/public/_headers`: `img-src 'self' data: blob: https://*.paddle.com`, `connect-src
  'self' https://*.paddle.com https://cloudflareinsights.com`) would block a request to Google or Dropbox anyway.
- **Readers.** A copied signature holds the icon and flag addresses on our server and, for "It is on a website", the
  address the visitor gave; readers' mail apps (or their providers' servers, such as Gmail's image proxy) load them
  from there. A picture added in the mail app is not in what the page copies.

What changed from section 11's drafts: W-X1 no longer says that "what you type" is not sent (a colour typed for icons
is in their addresses), says what the icon and flag addresses hold, and says "some of the sizes" are estimates (the
HTML size is measured exactly). W-X2 no longer says "nothing": it names the picture requests and what their addresses
hold, and says the page does not contact Google or Dropbox. The legal-test pins and dates move when they are applied
(proposal decision 9).

### Production release, 2026-12-18

**Deployed on 2026-12-18:** live in production since then as Worker version `c6ad2286` from `22d05f6` (staging
`ec1b8747` first; `linktocard/GO-LIVE.md` section 22, "Done on 2026-12-18"), with the approved sentences and the
sentences added at release; W-X1 and W-X2 are not on the site.

**The owner's go-ahead.** On 2026-12-18 at 12:54 UTC, after looking at the tool on staging (version `d7e595e0`, built
from `8d20761`), the owner wrote, verbatim: "Everything looks ok, deploy it". Before that, the owner's main chat had
told the owner it would take the defaults of round 6's decisions except decision 5 (refuse Dropbox addresses that are
not share links) and keep the grey `#666666` (decision 8 of the page's step 16, the default). The owner did not tick
steps 2, 17, 18 or 19 on the approval page, and did not do the tests in Gmail, Outlook, Apple Mail and on an iPhone.

**APPROVED by that go-ahead, as the lead reads it: the wording on the staging tool page,** that is the approval page's
steps 2, 17 and 18, each id at its latest draft in this file (approval is of the wording; the **VERIFY AT SOURCE**
marks stay):

| Page step | Ids approved, each at its latest draft in this file |
|---|---|
| 2. Preview, mail app, your details and contact | W-P3, W-P9, W-P4, W-P11, W-P12, W-P13, W-B1, W-B2, W-B3, W-B71, W-B72, W-B73, W-B74, W-B75, W-B79, W-B4, W-B5, W-B78, W-B6, W-B7, W-B77, W-B8, W-B16, W-B9, W-B10, W-B11, W-B12, W-B13, W-B14, W-B15, W-I7, W-I8, W-I9, W-I10, W-I60, W-I62 |
| 17. Round 6: new and changed words | W-M35b ("Round 6"); W-B61 (changed), W-B62 (changed), W-B62b (changed), W-B85 to W-B96, W-D3 (changed) item 1, W-D5 (changed), W-D8 (changed), W-G13 (changed) ("Round 6 part 2") |
| 18. Round 6 decisions with a default | decisions 1 to 4 and 6 to 11 at their defaults (spec-round6.md 2.11; among them no sentence about Gmail's own "Insert image > Google Drive" button, decision 11); decision 5 changed: Dropbox addresses that are not share links are refused, with W-B97 (spec-round6.md 2.13) |

**Not approved, not shown, or left out:**
- **W-X1 and W-X2** (step 19, "W-X1 and W-X2, round 6 redraft"): NOT APPROVED. The owner has not seen them on any
  page; they are not in the Terms or the Privacy Policy, and the production release goes without them.
- **W-B97** ("Round 6 part 2"): added at release on 2026-12-18 to carry out decision 5 as the owner's main chat told
  the owner; its text was not shown to the owner.
- **W-G1 to W-G11** (decision 7: shown only once a mail app's menus are confirmed), **W-V1 to W-V6** (version 2, not
  built) and the seven rows of "Added during the build" that no page shows: NOT APPROVED, as before.

**Not done before production, and what follows from it:** the owner's tests in Gmail, Outlook, Apple Mail and on an
iPhone (GO-LIVE.md section 22, the manual checks) were not done, so no check has passed. Every mail app but Thunderbird
shows the general install steps (W-G0, W-G0b) and the careful wording ("we have not confirmed", "some mail apps": W-B62,
W-M12, W-S23); Gmail's limit stays worded "is reported to" (W-M40, decision 6); every sentence marked VERIFY AT SOURCE
goes live as worded, its mark kept until the fact is checked at its source (decision 12, although it had them go live
only after the owner's mail tests); the grey `#666666` goes live without the dark-mode test (decision 8, check 14); the
clean-up goes live without the Outlook test that decision 9 asked for before production (check 8), and W-S32 says the
result is not tested in Outlook for Windows (classic); the four `SIGNATURE` lists in `src/config.ts` are unchanged
(GO-LIVE.md section 22, step 4).

### Release, 2026-12-18: the featured tool and the "Made with Link To Card" line

**Added at release on 2026-12-18 on the owner's go-ahead "Ok add it as you said". The text of W-A7 (changed), W-A7b
(changed), W-F11 (changed) and W-B98, and W-B99's plain-text form and address, was not shown to the owner before
release.** The owner's words, verbatim: "Make the signature the featured tool", and "Ok add it as you said", the answer
to this proposal: a small "Made with Link To Card" line, switched on by default, easy to untick, one short grey line at
the bottom, no logo or banner, linking to linktocard.com; both copy buttons, the .htm download and the plain-text
version follow the tick box; the wording that says signatures carry no branding is updated. Shrink is left out
(`spec-round6.md` 2.14).

- **The featured tool** changes no sentence: the home page's "Featured" column shows the tool's tile, the same tile as
  in its own column (W-C1, W-C2 and W-C3, unchanged, approved on 2026-12-18 on the approval page, step 1).
- **The line** adds one tick box (W-B98) and the line itself (W-B99), and changes the two sentences that said the
  signature has no link to us and no "made with" line (W-A7, its first sentence only; W-F11, its first sentence, with
  "that line if you keep it" where the next sentence joins). Each "(changed)" row replaces the text approved before.
- **Release review (2026-12-18, before the deploy).** W-A7 now says where the box is ("to leave it out, untick the last
  box under Look", in place of "untick it to leave it out": the box is the Look group's last item, far below the copy
  buttons; "under Look" as in W-I2). W-A7b, in SHRINK, said "This page adds no link to us, no "made with" line ...",
  untrue once BUILD on the same page adds the line; it now names the step: "Shrinking adds ...". SHRINK still adds no
  line.

| id | Where | Draft | Added by | In the code |
|---|---|---|---|---|
| W-A7 (changed) | output promise, BUILD only, under the copy buttons (the first sentence replaces "The signature has no link to our website, no "made with" line and no tracking picture."; the rest is unchanged) | The signature ends with a small "Made with Link To Card" line that links to our website; to leave it out, untick the last box under Look. It has no tracking picture. Icons, logos and flags you add are small pictures on our server: the same file for everyone who picks the same icon, colour and size, or the same flag. | added at release on 2026-12-18 on the owner's go-ahead "Ok add it as you said"; text not shown to the owner before release (the release review replaced "untick it to leave it out", also never shown to the owner) | yes (the page file) |
| W-A7b (changed) | the same place in SHRINK (replaces "This page adds no link to us, no "made with" line and no tracking picture. What your signature already had stays.") | Shrinking adds no link to us, no "made with" line and no tracking picture. What your signature already had stays. | added at release on 2026-12-18 on the owner's go-ahead "Ok add it as you said"; text not shown to the owner before release | yes (the page file) |
| W-F11 (changed) | Does the signature contain a link to you or a tracker? (the answer's start replaces "No link to our website and no tracker. A signature you build here holds what you typed and, ..."; the rest is unchanged) | Only the "Made with Link To Card" line links to our website, and you can untick it. There is no tracker. A signature you build here holds what you typed, that line if you keep it, and, if you add icons, logos or flags, the addresses of those small pictures on our server. Readers' mail apps, or their providers' servers, load them from there (Apple Mail may do so when an email arrives, before it is opened); the addresses name only the icon, its colour and size, or a flag's country, and our code does not record these requests. A signature you shrink keeps what was in it; the page lists the tracking pictures it finds. **VERIFY AT SOURCE** (as W-P2b; the mark of the earlier text stays) | added at release on 2026-12-18 on the owner's go-ahead "Ok add it as you said"; text not shown to the owner before release | yes (the page file) |
| W-B98 | label of the tick box at the end of the Look group (BUILD), ticked by default | Add a "Made with Link To Card" line | added at release on 2026-12-18 on the owner's go-ahead "Ok add it as you said"; text not shown to the owner before release | yes (the page file) |
| W-B99 | the signature's last row, below the disclaimer, in every layout, while W-B98 is ticked: a link to https://linktocard.com/ in grey `#666666`, 11 px; the plain text's last line is "Made with Link To Card: https://linktocard.com/" | Made with Link To Card | added at release on 2026-12-18 on the owner's go-ahead "Ok add it as you said"; its words are those of the proposal the owner approved; its plain-text form "Made with Link To Card: https://linktocard.com/" and the address were added at release on 2026-12-18 on the owner's go-ahead "Ok add it as you said"; text not shown to the owner before release | yes (`site/public/assets/js/signature-core.js` MADE_WITH) |

Checked and unchanged, each still true with the line on by default: W-T2 (the meta description), W-F12 ("Is it
free?": "Yes. No account, no payment, no limit on how often you use it."), the tile and the hub block (W-C1 to W-C3,
W-H1 to W-H3), W-D2 ("Copies the signature exactly as built"), W-P2, W-P2b, W-D5 and W-F1.
The size figures of the wording do not rest on the default signature's size: W-B33 (a link's characters, measured with
and without the links, both with the line), W-M42 (the 38% and 51% of two hand copies tested in Chrome), W-F3, W-F5 and
W-D7 (pictures and Word files); every number the meter shows is measured on the output, the line included. The Terms
and Privacy drafts W-X1 and W-X2 (NOT APPROVED, not on the site) say nothing of a line or a link either way.
