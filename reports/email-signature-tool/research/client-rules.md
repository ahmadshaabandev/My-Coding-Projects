# Email client rules a signature must obey

Research date: 2026-12-15. Angle: technical rules per email client (install steps, limits, images, HTML/CSS, dark mode, replies).
Fictional data only was used (Alex Example, Example Co, +1 555 0100, example.com). No account was created anywhere.

## 0. How to read this file

Evidence labels used on every fact:

| Label | Meaning |
| --- | --- |
| **opened** | I loaded the page or file in this session and read it (URL or repo path given). |
| **read-in-code** | I read it in source code or a data file cloned in this session (repo + commit given). |
| **measured** | I ran it locally (Chromium 157.0.8103.78 headless, Playwright) and measured. Script path given. |
| **search-summary** | Only a web-search summary of the page. The page itself was NOT opened. Treat as a lead. |
| **inferred** | My own reasoning, arithmetic, or memory of the product. Not confirmed in this session. |

**Access limits (important).** The session network policy blocked every vendor help site I tried:
support.google.com, support.microsoft.com, support.apple.com, help.yahoo.com, support.mozilla.org, proton.me,
www.caniemail.com, www.litmus.com, www.emailonacid.com, www.hteumeuleu.com, developers.google.com.
What did work: learn.microsoft.com (opened), public GitHub repos by `git clone` (caniemail data, Cerberus,
Thunderbird source, Proton web clients, Gmail API discovery document), and web search (summaries only).
So: Microsoft admin limits, the Word rendering engine reference, all HTML/CSS/image-format support data, and the
Thunderbird and Proton behaviour are first-hand. Gmail, Apple, Yahoo, Samsung menu names and limits are
search-summary only and must be re-checked on a real account before the install guides are published. See section 13.

Local data files written by this step:

- `/tmp/claude-0/-home-user-My-Coding-Projects/70f133a4-117f-556d-9972-d1c5365e2e92/scratchpad/sig/research/client-rules-data/caniemail-matrix-2026-09-16.txt` (all 308 caniemail features x 19 client columns, with notes)
- `/tmp/claude-0/-home-user-My-Coding-Projects/70f133a4-117f-556d-9972-d1c5365e2e92/scratchpad/sig/research/client-rules-data/clipboard-measure.json` (raw clipboard contents per copy method)
- `/tmp/claude-0/-home-user-My-Coding-Projects/70f133a4-117f-556d-9972-d1c5365e2e92/scratchpad/sig/research/client-rules-data/safe-skeleton.html` and `safe-skeleton.png` (the recipe in section 9, rendered)
- Scripts: `/tmp/claude-0/-home-user-My-Coding-Projects/70f133a4-117f-556d-9972-d1c5365e2e92/scratchpad/sig/scripts/client-rules/` (`caniemail_extract.py`, `caniemail_matrix.py`, `clipboard-measure.js`, `skeleton-copy.js`)

Repos read (all cloned 2026-12-15):

| Repo | Commit | Commit date |
| --- | --- | --- |
| github.com/hteumeuleu/caniemail | cb8109c3f865 | 2026-09-16 |
| github.com/emailmonday/Cerberus | af3cec9dd12f | 2026-09-14 |
| github.com/mozilla/releases-comm-central (Thunderbird) | c7641672d04c | 2026-12-15 |
| github.com/ProtonMail/WebClients | f3dd084bcdce | 2026-12-15 |
| github.com/googleapis/google-api-go-client (gmail/v1/gmail-api.json, revision 20261201) | 630c9a7a1cf6 | 2026-12-14 |

---

## 1. Findings that should change what gets built

1. **How the page copies the signature matters as much as the HTML.** (measured) A normal select-and-Ctrl+C of a rendered
   signature in Chromium put 1,961 characters on the clipboard for a 1,424-character signature (+38%), and 1,186 for a
   787-character one (+51%). Chrome adds a block of about 330 characters of computed styles to the top element, rewrites
   `#222222` as `rgb(34, 34, 34)`, adds `<tbody>`, drops every `mso-` property and every HTML comment, and **leaks the
   generator page's own font and colour** into the signature (`font-family: system-ui, sans-serif; font-size: 16px`).
   A `copy` event handler that calls `event.clipboardData.setData('text/html', exactString)` put the exact 1,424
   characters on the clipboard, byte for byte. Use that. `navigator.clipboard.write()` is second best: it re-serialises
   (adds `<html><head></head><body>`, `<tbody>`, 787 -> 842 characters) but keeps inline styles and comments.
2. **`blob:` image URLs must never reach the clipboard.** (measured) Chromium copies `src="blob:http://127.0.0.1:.../uuid"`
   as is. That URL is dead outside the page. An uploaded logo that is only previewed from a blob will paste as a broken image.
3. **`data:` URI images are not a portable option.** caniemail lists base64 images as not supported in Gmail (web, iOS,
   Android, mobile web), not supported in Outlook 2007-2016, partial in Outlook 2019 (read-in-code). On size alone a
   7.3 KB image as a data URI is 9,990 characters, the whole Gmail signature limit (inferred, arithmetic).
4. **Limits to design the size meter around:** Gmail signature 10,000 characters (search-summary of Google's page; vendors
   say HTML markup counts); Exchange Online disclaimer 5,000 characters "including tags" (opened); Outlook add-in
   signature API 30,000 characters (opened); Gmail clips a whole message at about 102 KB of HTML (search-summary).
5. **Hosted https PNG/JPG with explicit pixel `width` and `height` is the only image form that works everywhere.**
   WebP fails in Outlook classic; SVG is rasterised or blocked in several places and Microsoft's own add-in docs say
   "SVG files aren't supported in mail signatures. Use JPG or PNG files instead." (opened).
6. **Embedded images multiply storage; hosted images do not.** Thunderbird always turns a `data:` image into a MIME part in
   every message (read-in-code). Apple Mail and Outlook classic embed pasted or dragged signature images
   (search-summary). MIME base64 adds about 37% (inferred, arithmetic): a 30 KB logo costs about 42 KB in every message.
7. **Gmail strips a whole `style` attribute for one modern colour function.** `rgb(0 128 0)` or other modern colour syntax in an
   inline style removes all inline styles on that element (read-in-code, caniemail `css-rgb` note 3 and `css-modern-color` note 2).
   The checker must flag anything that is not `#rrggbb` (or comma `rgb()`).
8. **Nothing in `<head>` or `<style>` can be relied on.** Gmail does not support `<style>` inside `<body>`, which is where a
   signature lives (read-in-code). So no media queries, no dark-mode CSS, no data-detector resets. Inline styles only.

---

## 2. Limits

| Where | Limit | What counts | Evidence |
| --- | --- | --- | --- |
| Gmail signature (web settings) | 10,000 characters | Google's page: "You can put up to 10,000 characters in your signature"; the en-GB page adds that the image also counts towards the limit. Vendors (Exclaimer, Xink, MySignature, Letsignit) say the count is the HTML code, not the visible text. | search-summary of https://support.google.com/mail/answer/8395 and of exclaimer.com, support.xink.io, mysignature.io, help.letsignit.com. Not opened. |
| Gmail API `users.settings.sendAs.signature` | No number in the field description. Exclaimer says the API has the same 10,000 character limit. | Field text: "An optional HTML signature that is included in messages composed with this alias in the Gmail web UI. This signature is added to new emails only." | read-in-code (gmail-api.json rev 20261201); limit is search-summary |
| Google Workspace admin "Append footer" | 10,000 characters | "You can enter up to 10,000 characters." Images must be on a public web server; Drive images cannot be used; plain-text messages get a plain-text footer; not supported with client-side encryption. | search-summary of https://support.google.com/a/answer/2364576 |
| Gmail message clipping | about 102 KB | HTML of the whole message (markup, text, inline CSS). Hosted images do not count. Base64 images inside the HTML do count. Not documented by Google as far as I could find. | search-summary (Higher Logic, Upland Adestra, Stripo, Klaviyo) |
| Gmail iOS app clipping | reported about 20 KB (Email on Acid measured about 20,540 characters), applied inconsistently | Same idea, lower threshold | search-summary, low confidence |
| Exchange Online mail flow rule disclaimer (`DisclaimerText`) | 5,000 characters | "can include HTML tags, inline cascading style sheet (CSS) tags, and images by using the IMG tag. The maximum length is 5000 characters, including tags." | opened: https://learn.microsoft.com/en-us/exchange/security-and-compliance/mail-flow-rules/mail-flow-rule-actions (updated 2026-12-09) |
| Outlook add-in `Office.context.mailbox.item.body.setSignatureAsync` | 30,000 characters | "This string is limited to 30,000 characters." Error `DataExceedsMaximumSize`. | opened: https://learn.microsoft.com/en-us/javascript/api/outlook/office.body (updated 2026-07-03) |
| Outlook classic, new Outlook, Outlook on the web, Outlook.com signature editors | No published limit found | Vendor blogs quote 30 to 40 KB for Outlook web; none is from Microsoft | search-summary; see gaps |
| Apple Mail, Yahoo Mail, Thunderbird, Proton Mail, Samsung Email | No published limit found | | not established; see gaps |

Size arithmetic for the meter (inferred, computed with `python3`):

- Base64 length = 4 x ceil(bytes / 3). Data URI prefix `data:image/png;base64,` = 22 characters.
- 1 KB image -> 1,390 characters. 5 KB -> 6,850. 7.3 KB -> 9,990. 10 KB -> 13,678. 20 KB -> 27,330. 50 KB -> 68,290.
- Largest image that fits in 10,000 characters as a data URI with no other markup: 7,482 bytes. Beside the section 9 skeleton (1,424 characters): 6,414 bytes.
- As a MIME inline part (base64, 76-character lines + CRLF) an image costs about 1.37 x its file size in every message.

---

## 3. Per-client notes

### 3.1 Gmail (web)

Install, rich copy (search-summary of Google's page plus vendor guides; exact button labels from memory, verify):
1. Open Gmail. Top right: Settings (gear) -> **See all settings**.
2. General tab, scroll to the **Signature** section. Click **Create new**, name it.
3. Click in the box on the right and paste (Ctrl+V / Cmd+V).
4. Under **Signature defaults** choose the signature **For new emails use** and **On reply/forward use**.
5. Optional checkbox: **Insert signature before quoted text in replies and remove the "--" line that precedes it**.
6. Scroll to the bottom, **Save Changes**.

HTML source: not possible. The editor is rich text only; pasted `<img>` code is treated as text (search-summary). The only
source route is the Gmail API `sendAs.signature` field (read-in-code), which is for Workspace tools, not end users.

Images: three official ways (search-summary of https://support.google.com/mail/answer/11468381): a web address (URL) of a
public image, a public image from My Drive, or upload. A Drive image must be shared publicly or external recipients do
not see it. A urlscan record shows uploaded signature images served from `ci3.googleusercontent.com/mail-sig/`
(search-summary, single source, low confidence). Recipients in Gmail get remote images through Google's image proxy
(search-summary of Google's admin page "Set up an image URL proxy allowlist"). Base64/data URI images: not rendered
(read-in-code, caniemail `image-base64`: Gmail web "n" tested 2020-02 and 2024-05; iOS, Android, mobile web "n").

Plain text mode: if the composer is in plain text mode the HTML signature is not rendered as designed (search-summary).

Wrapper Gmail puts round a signature: `<div class="gmail_signature" data-smartmail="gmail_signature">` (inferred, memory;
useful for detecting a signature inside pasted mail HTML, verify).

### 3.2 Gmail (Android, iOS)

- Android (search-summary, vendor guides quoting Google): Gmail app -> Menu (top left) -> Settings -> choose the account ->
  **Mobile Signature** -> type -> **OK**.
- iPhone/iPad (search-summary): Gmail app -> Menu -> Settings -> under "Compose and reply" tap **Signature settings** ->
  turn on **Mobile Signature** -> type.
- The mobile field is plain text: no images, no formatting, no HTML (search-summary).
- If the mobile field is empty the app uses the web signature; one guide says Google states that on Android an empty
  mobile signature brings the computer signature's images into the app (search-summary, one source).
  Guide text for users: "set the signature on the web, leave the app's Mobile Signature empty".

### 3.3 Outlook classic for Windows (Word rendering engine)

Install, rich copy (search-summary; consistent across guides):
1. **File -> Options -> Mail -> Signatures...** (or New Email -> Message tab -> **Signature -> Signatures...**).
2. **New**, name it, paste into **Edit signature**.
3. Under **Choose default signature** pick the e-mail account, **New messages**, **Replies/forwards**. **OK**.

Install, HTML source:
- Signature files live in `%APPDATA%\Microsoft\Signatures\` as `<name>.htm`, `<name>.rtf`, `<name>.txt` plus a `<name>_files` folder
  (opened: a Microsoft Q&A thread refers to editing the `.htm` in `%appdata%\Microsoft\Signatures`; folder layout is
  inferred from memory). Create a placeholder signature in Outlook, close Outlook, replace the body of the `.htm`, reopen.
  This is the method in the danmindru project README (opened, local clone, written for Outlook 2010).
- Roaming signatures: on Microsoft 365 mailboxes signatures are stored in the mailbox and synced, so local file edits can
  be overwritten. Per-device off switch: DWORD `DisableRoamingSignatures` = 1 under
  `HKEY_CURRENT_USER\SOFTWARE\Microsoft\Office\16.0\Outlook\Setup` (or the `Policies` path)
  (search-summary of https://support.microsoft.com/outlook/outlook-roaming-signatures).

Rendering engine (opened: https://learn.microsoft.com/en-us/previous-versions/office/developer/office-2007/aa338201(v=office.12)):
"Microsoft Office Outlook 2007 uses the HTML parsing and rendering engine from Microsoft Office Word 2007 to display HTML
message bodies." Word supports a subset of HTML 4.01 and CSS 1. The page lists as unsupported, among others:
`background-image`, `background-position`, `background-repeat`, `float`, `clear`, `display`, `position`, `top/left/right/bottom`,
`max-width`, `min-width`, `max-height`, `min-height`, `overflow`, `border-spacing`, `table-layout`, `text-shadow`,
`text-transform`, `word-spacing`, `z-index`, `visibility`, `list-style-image`; elements `form`, `input`, `button`, `iframe`,
`object`, `script`, `select`; attribute `title`; "Animated GIF images. Only a static representation of the GIF image shows."
CSS support is tiered: `span` gets CORE (colour, font, text-decoration, background colour, line-height, border...);
`div` and `p` add margins and text-indent; **width, height and padding only exist in the FULL tier**, i.e. on table
elements, images and similar, not on `span`, `div` or `p`. This is the reason for "padding on `<td>` only".
The page is from August 2006; a Microsoft Q&A answer says "it still applies as not much has changed since then"
(search-summary, community opinion). caniemail's current Outlook Windows data agrees (read-in-code, section 4).

Images:
- Formats (read-in-code, caniemail, Outlook Windows 2019 column): PNG y, JPG y, GIF partial (no animation; with an Office 365
  account plays three times then shows a play button), BMP y, WebP n, AVIF n, ICO n, APNG n, SVG y from 2019 (n in 2007-2016),
  base64 partial in 2019 (no base64 GIF), n in 2007-2016, embedded `<svg>` n.
- SVG in a signature: "by default, Outlook will replace any SVG files you put in your signature with PNG files rendered from
  the SVG" (opened: community answer on https://learn.microsoft.com/en-us/answers/a/9030619, 2022; one user reports the result was blurry).
- Linked or embedded (conflicting, search-summary): Microsoft KB 2779191 says that in Outlook 2013 and 2016 a missing
  `Send Pictures With Document` value behaves as 0 and Outlook 2007/2010 behaves as 1. Slipstick, msoutlook.info and
  Exclaimer read 0 as "linked pictures stay linked", 1 as "force embedding". Key:
  `HKEY_CURRENT_USER\Software\Microsoft\Office\16.0\Outlook\Options\Mail`. To insert a linked image from the editor:
  Insert Picture, paste the full URL as the file name, then the arrow next to Insert -> **Link to File** (search-summary,
  mail-signatures.com). What a browser paste does (copy the images into `<name>_files` and embed them as `cid:` parts in
  every message) is the widely reported behaviour but I could not confirm it first-hand: **inferred, needs a real Outlook test**.
- Images blocked for recipients: CodeTwo says most business mail apps, including Outlook, do not show linked images by
  default (search-summary). So hosted images are small but may show as placeholders until the recipient downloads pictures.
- Known issue (search-summary of Microsoft's known-issues page): after the 12 May 2026 updates classic Outlook showed a
  red X / "linked image cannot be displayed" for images in emails and signatures; marked FIXED in later builds;
  workaround was to avoid "Top and Bottom" text wrapping and use "In Line with Text".

DPI scaling:
- Opened (https://learn.microsoft.com/en-us/troubleshoot/outlook/user-interface/graphics-file-attachment-grows-larger-in-recipient-email, updated 2025-09-11,
  original KB 3042197): with Windows scaling at "125 DPI or 150 DPI", when you send, reply or forward a message with a
  picture, "the graphics file image appears larger in the recipient's copy of the message". Cause: "a change that was
  introduced in Microsoft Word 2010. Outlook 2010 and later versions use Word as the email editor." Fix: DWORD
  `DontUseScreenDpiOnOpen` = 1 under `HKEY_CURRENT_USER\Software\Microsoft\Office\16.0\Word\Options`.
- Read-in-code (caniemail `html-width` / `html-height`, Outlook Windows): "Sizes set in attributes don't scale in 120 dpi
  mode." and "Percentage width on `<img>` elements are based on the physical file's width, not on the parent element's width."
- Search-summary (Xink, MySignature, Newoldstamp, a Microsoft Q&A thread): classic Outlook sizes an inserted picture from
  the file's DPI metadata; a 264 x 73 px image at 96 dpi was written into the `.htm` as 396 x 110 (factor 1.5); common
  advice is to save at 96 DPI and at the exact display size. Xink says Outlook also recompresses images on send.
- Read-in-code (Cerberus): the head snippet `<!--[if gte mso 9]><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]-->`
  is documented as "Makes background images in 72ppi Outlook render at correct size." It needs a `<head>`, so it can only
  travel in a full `.htm` file dropped into the Signatures folder, never in a pasted signature. Whether Outlook honours it
  when it merges a signature into a new message is not established.
- Standard fix used in the recipe: integer `width` and `height` attributes in pixels on every `<img>`, the same numbers
  again as CSS `width`/`height`, never percentages, never `height:auto` alone.

### 3.4 New Outlook for Windows, Outlook on the web, Outlook.com

Install (search-summary, consistent across 2026 guides): **Settings (gear) -> Accounts -> Signatures** -> new signature ->
name -> paste -> choose defaults for new messages and for replies/forwards -> **Save**. No HTML source import.
Signatures are roaming (stored in the mailbox). Admin switch (opened,
https://learn.microsoft.com/en-us/powershell/module/exchangepowershell/set-organizationconfig, updated 2026-12-09):
"The PostponeRoamingSignaturesUntilLater parameter controls whether roaming signatures are enabled or disabled in Outlook
on the web ... and the new Outlook for Windows." `$false` (enabled) is the default. While roaming signatures are on,
`Set-MailboxMessageConfiguration -SignatureHtml` "doesn't work" (opened, same cmdlet family, updated 2026-05-16); when it
does apply: "You can use plain text or text with HTML tags. However, any JavaScript code is removed."

Images:
- Formats (read-in-code, caniemail Outlook.com column, used as a proxy for new Outlook because caniemail's 2024-01-29 post
  says the new Outlook aims "to unify its support with Outlook.com"): PNG, JPG, GIF, BMP y; WebP y (depends on browser);
  AVIF y (depends on browser/OS); SVG as a linked file y; base64 y; embedded `<svg>` n.
- SVG in signatures: CodeTwo says Microsoft blocks all inline SVG images in Outlook on the web and new Outlook; they show
  as blank space (search-summary). Microsoft's add-in doc: "SVG files aren't supported in mail signatures. Use JPG or PNG files instead." (opened).
- Inline images: since 15 November 2025 the HTML body in Outlook on the web and new Outlook identifies an inline image by
  `cid:` in `src` instead of a URL carrying the attachment id (search-summary of Microsoft 365 dev blog 2025-10-06 and MC1174855).
- What a pasted hosted image becomes (kept as a remote URL, or uploaded as an inline attachment): **not established.**
  Blogs disagree and one says images "never paste from a web page" (search-summary).
- The add-in doc also says `setSignatureAsync` "doesn't support inline CSS. Use internal or external CSS instead." (opened).
  That is about the add-in API, not about pasted signatures, but it warns that Microsoft's signature plumbing is not uniform.

Dark mode: Outlook.com and the Outlook mobile apps add `data-ogsc`, `data-ogac`, `data-ogsb`, `data-ogab` attributes when
viewing in dark mode (read-in-code, caniemail `css-at-media-prefers-color-scheme` note 3).

### 3.5 Outlook for Mac

Install (search-summary of Microsoft's page and 2026 Q&A answers): **Outlook -> Settings -> Signatures** (under Email) ->
**+** -> paste the rendered signature (Cmd+V) -> close. Paste the rendered output, not HTML source text. A Q&A answer
(April 2026) says signatures still support embedded images and that an image-button bug in build 16.107.x was fixed later.
Microsoft's page says support for legacy Outlook for Mac ends in October 2026 (search-summary).
Formats (read-in-code, caniemail Outlook macOS 16.80): PNG, JPG, GIF, WebP, AVIF, SVG, base64 y. CSS: no `@font-face`,
no `linear-gradient`, `table-layout` forced to fixed, `align="left/right"` on tables does not work (use float).
The new Outlook on macOS supports 162 of 272 tested features, down from 236 (read-in-code, caniemail post 2024-01-29).

### 3.6 Apple Mail (macOS)

Install, rich copy (search-summary of https://support.apple.com/guide/mail/mail11943/mac):
**Mail -> Settings -> Signatures**, select the account, **+**, paste into the preview area on the right. If the signature
was created under **All Signatures** it must be dragged onto an account before it can be used. Older macOS says
Preferences instead of Settings. Unticking **Always match my default message font** so the fonts survive is common
advice (inferred, memory; the search did not confirm the label).

Install, HTML source (search-summary of several 2026 guides; opened: danmindru README for the method):
1. In Mail create a new signature with placeholder text. Quit Mail completely.
2. Open `~/Library/Mail/V10/MailData/Signatures/` (V10 is quoted for Ventura, Sonoma and Sequoia; guides say "use the
   highest V number"; the number for macOS 26 Tahoe was **not confirmed**). With iCloud Drive Mail enabled the README
   gives `~/Library/Mobile Documents/com~apple~mail/Data/V3/MailData/Signatures/ubiquitous_*.mailsignature` (older macOS).
3. Open the most recently modified `.mailsignature` file in a text editor. Keep the header lines at the top. Replace the
   `<body>...</body>` content with the signature HTML.
4. Lock the file so Mail does not overwrite it: Finder -> Get Info -> **Locked**, or `chflags uchg <file>` (unlock with `chflags nouchg`).
5. Open Mail. "Images won't appear in the signature preview, but will work fine when you compose a message." (README).
An Apple Community thread reports signatures disappearing after the update to macOS 26.1 (search-summary).

Images:
- Formats (read-in-code, caniemail): PNG, JPG, GIF, BMP, ICO, APNG, base64 y; WebP y from Mail 14 (n in Mail 13);
  SVG y from Mail 14; AVIF y from macOS 13.3. `srcset` y; `<picture>` partial.
- Dragging or pasting an image into the signature editor makes Mail embed it and send it with every message; recipients
  may see it as an attachment. An HTML signature that points to a hosted URL stays remote (search-summary: Apple Community
  threads, world.hey.com/tasos "Remote images in Apple Mail signatures").
- **"The `width` attribute is ignored on CID embedded images."** (read-in-code, caniemail `html-width` note 3, Apple Mail
  macOS, caniemail issue 171). So an embedded 2x image can display at double size in Apple Mail. Hosted images avoid this;
  if embedding, the file's pixel size should equal the display size, and CSS width/height should be set as well.

### 3.7 Apple Mail (iOS, iPadOS)

Install (search-summary): iOS 18 and later: **Settings -> Apps -> Mail -> Signature** (iOS 17 and earlier: Settings -> Mail ->
Signature). **Per Account** is available there. The field is plain text, but a rendered signature can be pasted: send the
signature to yourself, open it in Mail on the phone, select and copy it, paste into the Signature field, then shake the
device and choose undo to restore the formatting (search-summary, one source for the shake step; test on device).
Mac and iOS signatures do not sync (search-summary).
Formats (read-in-code): WebP y from iOS 14, SVG y from iOS 15, AVIF y from iOS 16.4, base64 y.
Auto-linking: iOS detects phone numbers, addresses and dates and makes them links. WebKit does not linkify text that is
already inside an `<a>` (search-summary of a WebKit bug). The usual resets (`a[x-apple-data-detectors]` in a style block,
`<meta name="format-detection">`, both read-in-code in Cerberus) need `<head>`/`<style>` and so are not available to a signature.

### 3.8 Yahoo Mail

Install (search-summary of https://help.yahoo.com/kb/SLN28060.html and SLN36697): classic: **Settings menu icon -> More
Settings -> Writing email**, switch the signature on for the address, type or paste. New Yahoo Mail: **More options icon ->
Settings -> Writing email**. No HTML source option. Whether the box keeps pasted images: vendors disagree (search-summary).
No limit found.
Formats (read-in-code, caniemail): PNG, JPG, GIF, WebP (browser dependent), SVG, AVIF, base64 y. CSS quirks: `rem` not
supported, `height` replaced by `min-height`, `box-shadow` n, `box-sizing` n, `rgb()` whitespace syntax n,
`!important` removed in one background-image case, HTML5 semantic tags stripped.

### 3.9 Thunderbird (read-in-code unless noted)

UI strings (`mail/locales/en-US/chrome/messenger/am-main.dtd`, `am-addressing.dtd`):
- Account Settings, top page of the account: **"Signature text:"**, checkbox **"Use HTML (e.g., <b>bold</b>)"**,
  checkbox **"Attach the signature from a file instead (text, HTML, or image):"**.
- Account Settings -> **"Composition & Addressing"**: "When quoting," "start my reply above the quote" / "start my reply
  below the quote"; "and place my signature" "below the quote (recommended)" / "below my reply (above the quote)";
  **"Include signature for replies"**, **"Include signature for forwards"**.

Install, HTML source: paste the HTML source into "Signature text:" and tick "Use HTML". Or save the HTML as a file and use
"Attach the signature from a file instead". If the file option is ticked the text box is ignored (code comment, bug 324495).

What the code does (`mailnews/compose/src/nsMsgCompose.cpp`, `MessageSend.sys.mjs`):
- Wraps the signature in `<div class="moz-signature">` and puts `-- ` plus `<br>` in front, unless the identity pref
  `suppress_signature_separator` is set or the reply is top-posted with the signature above the quote.
- Image file chosen as the signature: converted to a data URL and inserted as `<img src='data:...' border=0>`.
- On send, for every `<img>`: an `http(s)` URL is **left as a remote link** unless pref `mail.compose.attach_http_images`
  is true (default false) or the tag has `moz-do-not-send="false"`. A `data:` URL is **always** converted to a `cid:` MIME
  part ("shouldEmbed = true"). The same URL used twice is attached once.
- Forward inline / Edit as new: existing embedded objects are tagged `moz-do-not-send="true"` so they are not re-attached.

Formats (read-in-code, caniemail): PNG, JPG, GIF, WebP, SVG, AVIF (no animated AVIF), base64, embedded `<svg>` y. `<style>` y.
Receiving: many users block remote content, so a hosted image may not show unless attached (search-summary of Mozilla's KB "Signatures").

### 3.10 Proton Mail

Install (read-in-code for labels, `packages/mail-settings/addresses/EditAddressesSection.tsx`; menu path is search-summary):
Settings -> **Identity and addresses** -> fields **"Display name"** and **"Signature"** (rich editor) -> **"Update"**. The
tooltip links to proton.me/support/display-name-email-signature: "Click here to learn how to create a customized
signature with HTML." The iOS app uses the signature installed in the web account (search-summary).
What the code does (`packages/mail-message/src/helpers/message/messageSignature.ts`): the signature goes through the
message sanitiser and is wrapped as `<div class="protonmail_signature_block"><div class="protonmail_signature_block-user">...</div>
<div class="protonmail_signature_block-proton">...</div></div>`; it is inserted at the start of the body, i.e. above quoted
text. The Proton footer text is "Sent with Proton Mail secure email." when that setting is on.
Formats (read-in-code, caniemail): PNG, JPG, GIF, WebP, SVG, AVIF (browser dependent), base64 y. Web client: class
selectors n, `:link` n; `!important` only in lowercase. How the signature editor treats pasted remote and `data:` images: not established.

### 3.11 Samsung Email (Android)

Install (search-summary, vendor guides only, no Samsung page found): Email app -> Settings -> the account -> **Signature**.
Workaround quoted for a formatted signature: email it to yourself, copy it from the received message (not a forward),
paste into the signature box; results are inconsistent across devices.
Formats (read-in-code, caniemail): PNG, JPG, GIF, WebP, SVG, AVIF, base64, embedded `<svg>` y. `prefers-color-scheme` y.
Several features are "Not supported with Hotmail/Outlook accounts" (media queries, gradients, `light-dark()`).

### 3.12 Google Workspace admin signatures (one paragraph)

Admins add a domain-wide footer in the Admin console under Gmail compliance settings, **Append footer** ("Add a standard
footer to outgoing emails", support.google.com/a/answer/2364576): up to 10,000 characters; images must be hosted on a
public web server and Drive images cannot be used; plain-text messages get a plain-text footer; not supported with
client-side encryption; changes can take up to 24 hours (all search-summary). Exclaimer says the footer lands at the very
bottom of the whole chain, not under each reply (search-summary, vendor claim). Per-user signatures can be written by
tools through the Gmail API `users.settings.sendAs` `signature` field: "An optional HTML signature that is included in
messages composed with this alias in the Gmail web UI. This signature is added to new emails only." (read-in-code).

### 3.13 Microsoft 365 admin signatures (one paragraph)

Opened (https://learn.microsoft.com/en-us/exchange/security-and-compliance/mail-flow-rules/disclaimers-signatures-footers-or-headers
and `/mail-flow-rule-actions`, both updated 2026-12-09): Exchange admin center -> **Mail flow -> Rules -> Add a rule -> Apply
disclaimers**; action **append a disclaimer** (or prepend). "Disclaimer text can include HTML tags and inline cascading
style sheet (CSS) tags. You can add images using the IMG tag." "The maximum length is 5000 characters, including tags."
Sender tokens such as `%%DisplayName%%`, `%%Title%%`, `%%Phone%%`, `%%MobilePhone%%`, `%%Company%%`, `%%StreetAddress%%` are
supported. Fallback when the message cannot be changed (encrypted, signed): **Wrap** (default), **Ignore**, **Reject**.
"To avoid multiple disclaimers in an email conversation, add an exception that looks for unique text in your disclaimer."
Microsoft's own example uses a hosted image: `<img alt='Contoso logo' src='http://www.contoso.com/images/logo.gif'>`.
Client-side signatures are separate: roaming signatures in the mailbox, switch `PostponeRoamingSignaturesUntilLater`, and
Microsoft recommends vendors use the add-in signature API (30,000 characters, no SVG).

---

## 4. HTML and CSS support (caniemail data, read-in-code, commit of 2026-09-16)

Column key: GmW Gmail web, GmI Gmail iOS, GmA Gmail Android, OlWin Outlook classic Windows (2019 column), OlMac Outlook
macOS, OlCom Outlook.com, ApM/ApI Apple Mail macOS/iOS, YaW Yahoo web, Tb Thunderbird, PmW Proton web, Sam Samsung.
y = supported, a = partial, n = not supported. "non-Google" = Gmail app used with a non-Google (IMAP) account.

| Feature | GmW | GmI/GmA | OlWin | OlMac | OlCom | ApM/ApI | YaW | Tb | PmW | Sam | Note that matters for a signature |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `<table>`, `cellpadding`, `cellspacing`, `valign`, `<span>`, `<p>`, `<div>`, `<strong>` | y | y | y | y | y | y | y | y | y | y | Safe base |
| `<style>` element | a | a | a | y | y | y | y | y | y | y | Gmail: "Not supported inside the `<body>`"; Gmail apps: "Not supported with non Google accounts"; Gmail web limits `<style>` to 16 KB |
| class selectors | y | a | y | y | y | y | y | y | n | y | Only via `<style>`, which a signature cannot count on |
| `display:flex` | y | a | n | y | y | y | y | y | y | y | n in Outlook classic; non-Google n |
| `display:grid` | y | a | n | y | y | y | y | y | y | y | same |
| `float` | y | a | n | y | y | y | a | y | y | y | Outlook classic: use `align` attribute instead |
| `padding` | y | y | a | y | y | y | y | y | y | y | Outlook classic: "Only supported on table cells"; "Vertical padding will be the same for all cells of a same row" |
| `margin` | a | a | a | a | a | y | a | y | y | y | Negative values not supported; Outlook classic: not on `<span>`/`<body>`, `auto` not supported |
| `width` (CSS) / `width` attr | y | y | a | y | y | y | y | y | y | y | Outlook classic: % width on `<img>` is based on the file's width; attribute sizes do not scale at 120 dpi |
| `height` (CSS) | y | y | a | y | y | y | n | y | y | y | Outlook classic: not on `<body>`, `<span>`, `<div>`, `<p>`; Yahoo turns `height` into `min-height` |
| `max-width` | y | y | a | y | y | y | y | y | y | y | Outlook classic: only on `<table>` |
| `min-width`, `max-height` | y | y | n | y | y | y | y | y | y | y | |
| `border` | y | y | a | y | y | y | y | y | y | y | Outlook classic: not bigger than 8px; unreliable on `<p>`/`<div>` |
| `border-radius` | y | y | n | y | y | y | a | y | y | y | Square corners in Outlook classic |
| `border-collapse` | y | y | y | y | y | y | y | y | y | y | |
| `border-spacing` | y | y | n | n | y | y | y | y | y | y | Use `cellspacing="0"` |
| `background-color` | y | y | y | y | y | y | y | y | y | y | |
| `background-image` | y | y | n | y | y | y | a | y | y | y | n in Outlook classic (VML only) |
| `box-shadow` | n | a | n | y | y | y | n | y | y | y | |
| `opacity` | y | y | n | y | y | y | y | y | y | y | |
| `linear-gradient` | y | y/a | n | n | n | y | n | y | y | a | |
| `line-height` | y | y | a | y | y | y | y | y | y | y | Outlook classic: "`em` and `px` units behave weirdly. Use `mso-line-height-rule:exactly`." |
| `letter-spacing` | y | y | a | y | y | y | y | y | y | y | |
| `font-weight` | y | y | a | y | y | y | a | y | y | y | Outlook classic: 0-599 = normal, 600-1000 = bold |
| `font-size` | y | y | a | y | y | y | a | y | y | a | `rem` not supported in Outlook classic and Yahoo. Use px. |
| `@font-face` (web fonts) | n | n | a | n | n | y | n | y | n | y | Outlook classic: remote fonts ignored and the stack falls back to Times New Roman |
| `text-decoration` | y | a | a | y | y | y | y | y | y | y | Outlook classic: not with multiple values |
| `text-transform` | y | y | a | y | y | y | y | y | y | y | Outlook classic: `lowercase` not supported |
| `text-shadow` | n | n | n | n | n | y | y | y | y | y | |
| `vertical-align` | y | y | y | y | y | y | y | y | y | y | |
| `rgb()` comma syntax | a | a | a | y | y | y | a | y | y | y | **Whitespace syntax in a `style` attribute: Gmail strips the whole attribute** |
| `rgba()` | a | a | n | y | y | y | a | y | y | y | n in Outlook classic |
| modern colour functions | n | n | n | n | n | y | n | n | y | n | **Gmail: "will remove all inline styles applied to that element"** |
| CSS variables | n | n | n | n | n | y | n | y | y | y | |
| `calc()` | y | a | n | n | n | y | n | y | y | y | |
| `!important` | a | a | a | y | y | y | a | y | a | y | Outlook classic: "Not supported inline"; Gmail and Proton web: lowercase only |
| `position` | n | n | n | a | a | a | a | y | y | a | |
| `object-fit` | y | a | n | y | y | y | n | y | y | y | |
| `@media` | a | a | n | a | a | y | a | n | a | a | Needs `<style>` |
| `@media (prefers-color-scheme)` | n | n | n | y | y | y | n | n | n | y | Needs `<style>` |
| `<meta name="color-scheme">` | n | a | n | n | n | y / n | n | y | n | n | Needs `<head>` |
| `<picture>`, `srcset` | n | n | n | n | n | y | n | y | n | y | Do not use for retina; use a 2x file with fixed attributes |
| embedded `<svg>` | n | n | n | n | n | a / y | n | y | y | y | |
| `target` | n | n | a | a | n | a | n | a | n | a | `target="_blank"` is forced on all links in webmails. Harmless. |
| `role` attribute | y | y | y | y | y | y | a | y | y | y | Yahoo: only on `<table>` |
| HTML5 semantic tags | a | a | n | a | a | y | n | y | y | y | Use table/td/span/a/img/br only |
| HTML comments | y | y | y | y | y | y | y | y | y | y | Supported when delivered; but a native browser copy drops them (measured) |

`mso` properties worth using (they are inline declarations, so they survive anywhere inline styles survive; other clients ignore them):
- `mso-line-height-rule:exactly` next to every `line-height` (read-in-code, caniemail note and Cerberus body tag).
- `mso-table-lspace:0pt; mso-table-rspace:0pt` on tables: "Stops Outlook from adding extra spacing to tables." (read-in-code, Cerberus).
- `-ms-interpolation-mode:bicubic` on images: "Uses a better rendering method when resizing images in IE." (read-in-code, Cerberus). Old; optional; costs 33 characters per image.
- `mso-hide:all` hides an element in Outlook classic (read-in-code, Cerberus). Rarely needed in a signature.
- Conditional comments `<!--[if mso]>...<![endif]-->` work in Outlook classic (read-in-code, Cerberus uses them throughout)
  but only reach Outlook when the HTML source is installed as a file. A native browser copy drops them (measured). Do not
  make the layout depend on them.

Other rules from Cerberus (read-in-code), with what a signature can and cannot use:
- "Prevents Gmail from displaying a download button on large, non-linked images." (their fix is a `.a6S` style rule;
  a signature cannot ship that, so the practical rule is: wrap every image in a link).
- "Prevents Gmail from changing the text color in conversation threads." (`.im { color: inherit !important; }`).
  Confirms that Gmail recolours repeated text via a `.im` wrapper. A signature cannot ship the rule; put an explicit
  `color` on every text-bearing element instead (an inner inline colour beats the wrapper's colour).
- "Prevents Windows 10 Mail from underlining links despite inline CSS. Styles for underlined links should be inline."
- "Desktop Outlook chokes on web font references and defaults to Times New Roman, so we force a safe fallback font."
- Images carry `alt` plus `font-family`, `font-size`, `line-height`, `color` in their inline style so the alt text looks
  right when images are blocked.

---

## 5. Images

Three forms a generator can hand over, and what they are worth:

| Form | In the clipboard (measured, Chromium) | Outcome |
| --- | --- | --- |
| Hosted `https://` URL | `src` copied unchanged | Works in every client that loads remote images. Smallest messages. Blocked by default for recipients in Outlook classic and for users who block remote content (search-summary). The file must stay online for ever. |
| `data:` URI | Whole base64 string copied inside the HTML | Not rendered in Gmail; n in Outlook 2007-2016; counts in full toward the 10,000 / 5,000 / 30,000 character limits and toward the 102 KB clip. Thunderbird converts it to an attachment in every message (read-in-code). |
| `blob:` URL | `src="blob:http://origin/uuid"` copied unchanged | Dead outside the page. Broken image everywhere. Never emit. |

Formats (read-in-code, caniemail; latest tested version per client):

| Format | Gmail (all) | Outlook classic Win | Outlook.com / new Outlook | Outlook Mac | Apple Mail | Yahoo | Thunderbird | Proton | Samsung |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| PNG | y | y | y | y | y | y | y | y | y |
| JPG | y | y | y | y | y | y | y | y | y |
| GIF | y | partial: no animation (3 loops with Office 365 account) | y | y | y | y | y | y | y |
| WebP | partial: converted to JPG, no animation | **n** | y (browser dependent) | y (16.47+) | y (Mail 14+, iOS 14+) | y | y | y | y |
| SVG (linked file) | partial since 2026-09: "rendered but rasterized in PNG" (n before) | y in 2019 column, n in 2007-2016; in signatures replaced by a PNG rendering | y; inline SVG in signatures reported blocked | y | y (Mail 14+, iOS 15+) | y | y | y | y |
| AVIF | partial: converted to JPG | **n** | y (browser/OS dependent) | y | y (macOS 13.3+, iOS 16.4+) | y | y, no animation | y | y |
| base64 / data URI | **n** | n (2007-2016), partial (2019: no GIF) | y | y | y | y | y | y | y |
| BMP | partial on web: wrong colours | y | y | y | y | y | y | y | y |

Conclusion: PNG or JPG only. GIF only if a static first frame is acceptable.

Retina: there is no `srcset` in Gmail, Outlook or Yahoo. Use one file at 2x the display size in pixels and set
`width`/`height` attributes to the display size. Keep the file small, because clients that embed will carry it in every message.

---

## 6. Dark mode

What clients do (search-summary of Litmus's guides as restated by several secondary sources; Litmus pages not opened):

| Client | Behaviour |
| --- | --- |
| Gmail web | No colour changes to message content |
| Gmail Android app | Partial invert (light backgrounds darkened, dark text lightened) |
| Gmail iOS app | Full invert, including already-dark areas and buttons |
| Outlook classic Windows (2021, Microsoft 365) | Full invert |
| Outlook.com, new Outlook, Outlook iOS/Android | Partial invert; changed elements get `data-ogsc` / `data-ogsb` attributes (the attributes: read-in-code) |
| Apple Mail | Sources disagree: no change to HTML mail unless it opts in; but messages without their own background behave like plain text and get the dark theme. A signature usually sits in exactly such a message. |
| Yahoo, Proton web, Thunderbird | `prefers-color-scheme` not supported (read-in-code); behaviour for content not established |

Support for the CSS hooks (read-in-code): `prefers-color-scheme` works in Apple Mail, Outlook Mac/Outlook.com/Outlook
mobile and Samsung; not in Gmail, Outlook classic, Yahoo, Thunderbird, Proton web. Gmail apps support
`<meta name="color-scheme">` only with the value `light only`. All of these need `<head>` or `<style>`, which a signature
does not control. So the defences have to be in the artwork and colour choices:

1. Transparent PNG logos with dark artwork disappear on a dark background. Give the artwork a light outline or halo, or
   put it on its own solid light plate with padding (advice attributed to Litmus for Gmail iOS and Outlook; search-summary).
2. Choose text colours that read on white and on near-black (mid greys such as `#555555` to `#777777`, mid-saturation
   brand colours). Avoid text that is only legible on white.
3. Do not set a white `background-color` on the signature table: partial-invert clients will darken it and full-invert
   clients will flip it, either way producing a box. Leave the background unset.
4. Put the colour on each text element, not only on the table, so that client recolouring of a wrapper does not win.
5. Offer a dark-background preview in the generator and a contrast check against both `#ffffff` and `#121212`.

---

## 7. Replies, forwards and threads

- **Gmail** places the signature at the bottom of a reply, after the quoted text, behind a `--` line; the checkbox "Insert
  signature before quoted text in replies and remove the "--" line that precedes it" moves it above the quote
  (search-summary, BetterCloud and Xink describing Google's option). Gmail collapses content it has already shown in the
  thread behind the "..." (Show trimmed content) control, and repeated signature text can turn purple (search-summary;
  the `.im` recolouring is confirmed by the Cerberus comment, read-in-code).
- **Gmail API**: "This signature is added to new emails only." (read-in-code).
- **Outlook** (classic and new) has separate defaults for new messages and for replies/forwards (search-summary). Guide
  text: offer a full signature and a compact text-only reply signature.
- **Embedded images multiply.** Each new message from a client that embeds signature images carries its own copy as a
  MIME part; quoted history carries the earlier copies along when the client keeps them. Thunderbird de-duplicates
  within one message and marks forwarded inline content `moz-do-not-send` so it is not attached again (read-in-code).
  Apple Mail and Outlook classic re-embedding per message is search-summary/inferred. Hosted images add only the `<img>` tag text.
- **Server-side footers** (Microsoft 365 rule, Google Append footer) are added to every message that matches, so they
  stack in a thread unless the rule has an exception matching unique footer text (opened, Microsoft) and they sit at the
  very end of the message, under the quoted history (inferred from "end of the message"; Exclaimer says the same for Google).
- **Thunderbird** default: signature below the quote; "Include signature for replies" and "Include signature for forwards"
  are separate switches (read-in-code).
- **Proton** inserts the signature at the start of the body, above the quote (read-in-code).

Storage arithmetic for the "memory" feature (inferred; state it as an estimate with the formula visible):
bytes per message = 1.37 x sum of embedded image bytes + HTML characters. Example: one 30 KB embedded logo at 40 messages a
day for 250 working days = 10,000 messages x 42 KB = about 420 MB a year in one sender's Sent folder, before recipients'
copies and quoted threads. The same signature with a hosted logo and 1,424 characters of HTML = about 14 MB.

---

## 8. Clipboard measurements (how the generator must copy)

Script: `/tmp/claude-0/-home-user-My-Coding-Projects/70f133a4-117f-556d-9972-d1c5365e2e92/scratchpad/sig/scripts/client-rules/clipboard-measure.js` and `skeleton-copy.js`.
Chromium 157.0.8103.78 headless on Linux, page served from http://127.0.0.1. Read back with
`navigator.clipboard.read({unsanitized:['text/html']})` and from a `paste` event's `clipboardData.getData('text/html')`;
the two were identical in every run.

| Copy method | 787-char test signature | 1,424-char skeleton | What changed |
| --- | --- | --- | --- |
| Select the rendered signature, Ctrl+C (native) | 1,186 (+51%) | 1,961 (+38%) | Adds about 330 characters of computed styles on the top element (`font-style: normal; font-variant-ligatures: normal; ... text-decoration-color: initial;`), page font and colour leak in, hex -> `rgb()`, spaces after colons, `<tbody>` added, `href="https://example.com"` -> `https://example.com/`, **all `mso-` properties gone, conditional comment gone**. Class-based styles from the page's `<style>` are inlined, `class` attributes stay. |
| `copy` event + `e.clipboardData.setData('text/html', html)` + `preventDefault()` | 787, identical | 1,424, identical | Nothing. Comments and `mso-` properties intact. |
| `navigator.clipboard.write([new ClipboardItem({'text/html': blob})])` | 842 | not run | Re-serialised: wrapped in `<html><head></head><body>`, `<tbody>` added, href normalised. Inline styles, `mso-` properties and comments kept. |
| Native copy of `<img src="data:...">` and `<img src="blob:...">` | both `src` values copied unchanged | | data URI rides along in full; blob URL is useless elsewhere |

Also measured: when the exact-string clipboard HTML is pasted into a plain `contenteditable` in Chromium the DOM keeps the
inline styles, hex colours and the conditional comment and only gains `<tbody>` (802 characters from 787).
What Gmail's, Outlook's or Apple's editors do on paste was not measured (no accounts).

Build rules that follow:
1. The Copy button writes the exact minified HTML string with `setData('text/html', ...)` inside a `copy` event, plus a
   `text/plain` version. Do not rely on the user selecting the preview.
2. The size meter measures that exact string, and should also show "if you select and copy by hand it becomes about 40% larger".
3. Render the preview inside an isolated container (iframe or shadow root) so page CSS cannot leak into a hand copy.
4. Images in the copied HTML must already be `https://` URLs. Block Copy while any `src` is `blob:` or `data:`
   (or offer data URI only as an explicit, warned option for clients that take it).
5. Firefox and Safari clipboard behaviour was not measured.

---

## 9. (A) Safe HTML recipe

The skeleton. 1,424 characters minified = 14.2% of Gmail's 10,000 and 28.5% of Microsoft 365's 5,000 (measured).
Rendered 274 x 72 CSS px in Chromium (measured). File: `.../research/client-rules-data/safe-skeleton.html`.
It has been checked for rendering in Chromium only; it has **not** been sent through real Gmail, Outlook or Apple Mail.

```html
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt;">
<tr>
<td valign="top" style="padding:0 12px 0 0;vertical-align:top;">
<a href="https://example.com" target="_blank" style="text-decoration:none;"><img src="https://example.com/logo-128.png" width="64" height="64" alt="Example Co" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:64px;height:64px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#555555;"></a>
</td>
<td valign="top" style="padding:0;vertical-align:top;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#333333;">
<span style="font-size:15px;font-weight:bold;color:#111111;">Alex Example</span><br>
<span style="color:#555555;">Sales Manager, Example Co</span><br>
<a href="tel:+15550100" style="color:#333333;text-decoration:none;"><span style="color:#333333;text-decoration:none;">+1 555 0100</span></a><span style="color:#999999;">&nbsp;|&nbsp;</span><a href="mailto:alex@example.com" style="color:#333333;text-decoration:none;"><span style="color:#333333;text-decoration:none;">alex@example.com</span></a><br>
<a href="https://example.com" target="_blank" style="color:#1a5fb4;text-decoration:underline;"><span style="color:#1a5fb4;text-decoration:underline;">example.com</span></a>
</td>
</tr>
</table>
```

(Emit it minified, with no line breaks between tags: whitespace between `<td>` and `<a>` costs characters and can add gaps.)

Rules, each with its reason and evidence:

| # | Rule | Reason | Evidence |
| --- | --- | --- | --- |
| A1 | Layout with `<table>`/`<tr>`/`<td>` only. No flex, grid, float, position. | Outlook classic supports none of them; Gmail apps with non-Google accounts drop flex/grid. | read-in-code (caniemail); opened (Word engine reference) |
| A2 | `role="presentation" cellpadding="0" cellspacing="0" border="0"` on every table, plus `border-collapse:collapse`. | Attributes are supported everywhere; `border-spacing` is not (Outlook classic and Mac). | read-in-code |
| A3 | Inline `style` only. No `<style>`, `<link>`, classes, ids. | Gmail does not support `<style>` in the body; paste loses the head. | read-in-code |
| A4 | Spacing by `padding` on `<td>` (or spacer rows). No margins for layout, never negative. | Outlook classic: padding only on table cells; margin not on span, no `auto`; negative margin unsupported in Gmail, Outlook, Yahoo. | read-in-code; opened |
| A5 | Same vertical padding on all cells of a row. | Outlook classic applies the biggest vertical padding to the whole row. | read-in-code |
| A6 | Declare `font-family`, `font-size`, `line-height`, `color` on every text `<td>`. System font stack only (Arial, Helvetica, sans-serif; Georgia, serif; etc.). | Web fonts are unsupported in Gmail, Outlook, Yahoo; Outlook classic falls back to Times New Roman. Repeating on each cell is standard practice against Word's cell defaults (inferred). | read-in-code (caniemail, Cerberus) |
| A7 | Sizes in `px`. No `rem`, `em` for line-height, `%` on images, `calc()`. | `rem` unsupported in Outlook classic and Yahoo; Outlook line-height in em/px is unreliable without the mso rule. | read-in-code |
| A8 | `mso-line-height-rule:exactly` wherever `line-height` is set. | caniemail: "Use `mso-line-height-rule:exactly`." | read-in-code |
| A9 | Colours as `#rrggbb` only. No `rgb()` with spaces, `rgba()`, `hsl()`, `oklch()`, named modern colours, CSS variables. | Gmail strips the entire `style` attribute for whitespace/modern syntax; Outlook classic has no rgba. | read-in-code |
| A10 | No `!important` in inline styles. | Outlook classic: not supported inline; Gmail: lowercase only. | read-in-code |
| A11 | Every `<img>`: absolute `https://` `src`, integer `width` and `height` attributes, the same sizes in CSS, `border="0"`, `display:block`, `alt`, alt text styling. | Outlook classic sizes from attributes and misreads % widths; Apple Mail ignores the width attribute on embedded images so CSS must repeat it; `display:block` removes the gap under images; styled alt text survives image blocking. | read-in-code (caniemail, Cerberus); opened (DPI article) |
| A12 | PNG or JPG only (static GIF allowed). No SVG, WebP, AVIF, base64. | See section 5. Microsoft: "SVG files aren't supported in mail signatures. Use JPG or PNG files instead." | read-in-code; opened |
| A13 | Source image at 2x display pixels; no `srcset`/`<picture>`. | No srcset in Gmail, Outlook, Yahoo. | read-in-code |
| A14 | Wrap every image in an `<a>`. | Gmail shows a download overlay on large non-linked images. | read-in-code (Cerberus comment) |
| A15 | Every link: `color` and `text-decoration` inline on the `<a>` and repeated on an inner `<span>`. | Clients restyle links (default blue, underline); Windows Mail underlines despite CSS unless inline. The inner span is common practice against Outlook's link colour (inferred, not verified here). | read-in-code (Cerberus) for the inline rule |
| A16 | Phone, email and address are explicit links (`tel:`, `mailto:`, `https://`) with inline colours. | Auto-detection in iOS and Gmail restyles bare numbers; WebKit does not linkify text already inside an anchor; a signature cannot ship the head-level resets. | search-summary; read-in-code (Cerberus resets need a style block) |
| A17 | No `background-image`, gradients, `box-shadow`, `opacity`, `text-shadow`, `border-radius` that the design depends on. Round avatars are baked into the PNG. | Not supported in Outlook classic (and several in Gmail web). | read-in-code |
| A18 | No background colour on the outer table. | Dark-mode clients turn it into a box. | search-summary / inferred |
| A19 | Only `table, tr, td, a, img, span, br, strong, b, i, em`. No `<p>`/`<div>` for layout, no semantic tags, no `<svg>`, forms, scripts, iframes. | Semantic tags are stripped or replaced in Gmail, Outlook, Yahoo; Word adds paragraph spacing to `<p>` (inferred); width/height/padding do not exist on span/div/p in Word. | read-in-code; opened |
| A20 | No dependence on conditional comments or anything in `<head>`. `mso-` inline properties are fine. | A browser copy drops comments and unknown properties (measured); only file-based installs keep them. | measured |
| A21 | Borders at most 8px, on `<td>` not on `<p>`/`<div>`. | Outlook classic limits. | read-in-code |
| A22 | Total width fixed and modest (the skeleton is 274px; keep under about 450px so it fits a phone without media queries). | No media queries are available to a signature. | inferred |
| A23 | Minify: no comments, no whitespace between tags, shortest safe declarations. | Characters count toward 10,000 / 5,000 / 30,000. | search-summary; opened |
| A24 | For file installs (Outlook `.htm`, Apple `.mailsignature`, Thunderbird file) wrap the same fragment in a minimal document with `<meta http-equiv="Content-Type" content="text/html; charset=utf-8">`. | Avoids mojibake for non-ASCII names when a desktop client reads the file. | inferred |

Size budgets to show in the meter: green up to 5,000 characters ("fits Gmail and a Microsoft 365 rule"), amber 5,001 to
10,000 ("fits Gmail only"), red over 10,000 ("Gmail will refuse it"), with 30,000 as the Outlook add-in ceiling.

---

## 10. (B) Per-client install guide table

Menu names: see the evidence label. Anything not "opened" or "read-in-code" must be checked on a live account before publishing.

| Client | Rich signature (copy from the generator page) | HTML source route | Evidence for menu names |
| --- | --- | --- | --- |
| Gmail web | Settings (gear) -> See all settings -> General -> Signature -> Create new -> paste -> set Signature defaults -> Save Changes (bottom) | None for users. Gmail API `sendAs.signature` for admin tools | search-summary; API read-in-code |
| Gmail Android | Menu -> Settings -> account -> Mobile Signature -> OK. Text only. Leave empty to use the web signature | None | search-summary |
| Gmail iOS | Menu -> Settings -> Signature settings -> Mobile Signature on. Text only | None | search-summary |
| Outlook classic (Windows) | File -> Options -> Mail -> Signatures... -> New -> paste -> Choose default signature -> OK | `%APPDATA%\Microsoft\Signatures\<name>.htm` (create a placeholder first, edit with Outlook closed). Roaming signatures can overwrite it | search-summary; folder opened via Microsoft Q&A + danmindru README |
| New Outlook (Windows), Outlook on the web, Outlook.com | Settings (gear) -> Accounts -> Signatures -> new -> paste -> defaults -> Save | None | search-summary |
| Outlook for Mac | Outlook -> Settings -> Signatures -> + -> paste (Cmd+V) | None supported | search-summary |
| Apple Mail (macOS) | Mail -> Settings -> Signatures -> account -> + -> paste; drag onto the account if made under All Signatures | Placeholder signature, quit Mail, edit newest `.mailsignature` in `~/Library/Mail/V10/MailData/Signatures/` (use the highest V folder), replace the body, lock the file | search-summary; README opened |
| Apple Mail (iOS/iPadOS) | Settings -> Apps -> Mail -> Signature -> paste a copied rendered signature -> shake to undo the formatting change | None | search-summary |
| Yahoo Mail | Settings -> More Settings -> Writing email -> switch signature on -> paste (new Yahoo: More options -> Settings -> Writing email) | None | search-summary |
| Thunderbird | Account Settings -> account -> "Signature text:" (paste rich text is not the intended route) | Tick "Use HTML (e.g., <b>bold</b>)" and paste the source; or "Attach the signature from a file instead (text, HTML, or image):" | read-in-code |
| Proton Mail (web) | Settings -> Identity and addresses -> Signature editor -> Update | Proton documents an HTML method at proton.me/support/display-name-email-signature (page not opened) | labels read-in-code; path search-summary |
| Samsung Email | Email -> Settings -> account -> Signature; paste a signature copied from a received message | None | search-summary (vendor guides only) |
| Google Workspace (admin) | Admin console -> Gmail -> Compliance -> Append footer | Gmail API per user | search-summary; API read-in-code |
| Microsoft 365 (admin) | Exchange admin center -> Mail flow -> Rules -> Add a rule -> Apply disclaimers -> append a disclaimer | `New-TransportRule -ApplyHtmlDisclaimerText "<html>"` (5,000 characters including tags) | opened |

---

## 11. (C) Per-client image behaviour table

"Embeds in each message?" = does the sender's client put the image bytes inside every outgoing message.

| Client (as the sender's client) | Remote https URL kept? | data: URI works? | Embeds in each message? | Formats that display when this client is the reader |
| --- | --- | --- | --- | --- |
| Gmail web | Yes for a public URL, by Google's own "web address (URL)" option (search-summary). Uploads appear to be hosted on googleusercontent.com (search-summary, low confidence). Recipients in Gmail load it through Google's image proxy (search-summary) | **No.** Base64 images are not rendered (read-in-code) | No evidence that it does; inferred no for URL and upload | PNG, JPG, GIF; WebP and AVIF converted to JPG; SVG rasterised to PNG since 2026-09 |
| Gmail Android / iOS apps | Mobile signature is text only (search-summary) | No (read-in-code) | n/a | same as Gmail web |
| Outlook classic (Windows) | Only when inserted as a linked picture or written by hand in the `.htm`; registry `Send Pictures With Document` 0/absent keeps links, 1 embeds (search-summary, sources conflict) | No in 2007-2016; partial in 2019 (read-in-code) | Yes for pasted/inserted pictures (inferred + search-summary; needs a live test) | PNG, JPG, static GIF, BMP; SVG 2019+; **no WebP, AVIF** |
| New Outlook (Windows) / Outlook on the web / Outlook.com | Not established | Rendering: yes (read-in-code). Pasting one into the signature editor: blogs say it is stripped or turned into an attachment (search-summary) | Images added with the editor's picture button are inline `cid:` attachments (search-summary) | PNG, JPG, GIF, WebP, AVIF (browser dependent); inline SVG in signatures reported blocked |
| Outlook for Mac | Not established | Rendering: yes (read-in-code) | Embedded images supported in signatures (search-summary) | PNG, JPG, GIF, WebP, AVIF, SVG |
| Apple Mail (macOS) | Yes when the signature HTML references a hosted URL (`.mailsignature` method) (search-summary) | Rendering: yes (read-in-code) | **Yes for dragged or pasted images**, sent with every message, may show as an attachment (search-summary). Width attribute ignored on these (read-in-code) | PNG, JPG, GIF, WebP, SVG, AVIF |
| Apple Mail (iOS) | Not established | Rendering: yes (read-in-code) | Not established | PNG, JPG, GIF, WebP, SVG, AVIF |
| Yahoo Mail | Not established | Rendering: yes (read-in-code) | Not established | PNG, JPG, GIF, WebP, SVG, AVIF |
| Thunderbird | **Yes**, unless `mail.compose.attach_http_images` is true or the tag has `moz-do-not-send="false"` (read-in-code) | Yes to compose, and it is **always converted to a `cid:` attachment on send** (read-in-code) | Yes for data URIs and image-file signatures; no for http(s) (read-in-code) | PNG, JPG, GIF, WebP, SVG, AVIF |
| Proton Mail | Not established | Rendering: yes (read-in-code) | Not established | PNG, JPG, GIF, WebP, SVG, AVIF |
| Samsung Email | Not established | Rendering: yes (read-in-code) | Not established | PNG, JPG, GIF, WebP, SVG, AVIF |
| Microsoft 365 rule / Google Append footer | Yes: both are designed for a hosted `IMG` URL (opened for Microsoft; search-summary for Google, which requires a public web server) | Would count in full against 5,000 / 10,000 characters (inferred) | No | n/a |

`blob:` URLs: broken in every row (measured in the clipboard; inferred for the clients).

Image blocking by default on the reader's side: reported for Outlook classic and for Thunderbird users who block remote
content (search-summary). Not established first-hand for Gmail, Apple Mail, Yahoo, Proton, Samsung.

---

## 12. (D) Lint rules for a signature checker

Severity: E = will break or be refused somewhere, W = likely visual defect or waste, I = information.
Each rule can be applied to pasted HTML without rendering unless noted.

| # | Sev | Check | Reason | Evidence |
| --- | --- | --- | --- | --- |
| L1 | E | HTML length > 10,000 characters | Gmail signature limit; markup counts | search-summary |
| L2 | W | HTML length > 5,000 characters | Exceeds the Exchange Online disclaimer limit "including tags" | opened |
| L3 | I | HTML length > 30,000 characters | Exceeds the Outlook add-in signature API | opened |
| L4 | E | `<img src="data:...">` | Not rendered in Gmail or older Outlook; counts in full toward every limit; Thunderbird turns it into an attachment per message | read-in-code |
| L5 | E | `<img src="blob:...">`, `file:`, `cid:`, relative or protocol-relative `src`, or `http://` | Dead or blocked outside the source page; `http:` is mixed content in webmail | measured (blob); inferred (others) |
| L6 | E | Image file type by extension or content type is SVG, WebP, AVIF, HEIC, TIFF, ICO | See format table; Microsoft says no SVG in signatures | read-in-code; opened |
| L7 | E | `style` contains `rgb(` or `rgba(` with space-separated values, `hsl(`, `hwb(`, `lab(`, `lch(`, `oklab(`, `oklch(`, `color(`, `color-mix(`, `light-dark(` | Gmail removes the whole style attribute | read-in-code |
| L8 | W | `rgba(` or 8-digit / 4-digit hex colours | No alpha in Outlook classic | read-in-code |
| L9 | E | `<style>`, `<link>`, `<script>`, `<iframe>`, `<form>`, `<input>`, `<button>`, `<video>`, `<audio>`, `<object>`, `<svg>`, `<picture>`, `<source>` present | Stripped or unsupported in Gmail and/or Outlook classic | read-in-code; opened |
| L10 | W | `class=` or `id=` attributes with no inline style on the same element | Styling will be lost when `<style>` is stripped | read-in-code |
| L11 | E | `<img>` without integer `width` and `height` attributes, or with `%`, `auto`, `px` suffix in the attribute | Outlook classic sizing and DPI behaviour | read-in-code; opened |
| L12 | W | `<img>` attributes and CSS `width`/`height` disagree, or CSS size missing | Apple Mail ignores the attribute on embedded images | read-in-code |
| L13 | W | `<img>` without `alt` | Images are blocked by default in some clients | search-summary |
| L14 | W | `<img>` not inside an `<a>` | Gmail download overlay on non-linked images | read-in-code (Cerberus) |
| L15 | W | `<img>` without `display:block` and `border:0` | Gap under images, legacy link borders | read-in-code (Cerberus pattern) |
| L16 | W | Intrinsic pixel size smaller than the display size, or more than about 3x larger (needs the image fetched) | Blurry on retina, or wasted bytes when a client embeds it | inferred |
| L17 | W | Image file larger than a set budget, for example 20 KB per image and 50 KB in total (needs the image fetched) | Embedding clients copy it into every message, x1.37 in MIME | inferred (arithmetic) |
| L18 | W | `display:flex`, `display:grid`, `display:inline-block`, `float`, `position`, `gap` in any style | Unsupported in Outlook classic; partly in Gmail apps | read-in-code; opened |
| L19 | W | `margin` on `span`, negative margins, `margin:auto`; `padding`, `width`, `height` on `span`, `div`, `p` | Word engine tiers; caniemail notes | read-in-code; opened |
| L20 | W | `background-image`, `background:url(`, `linear-gradient`, `box-shadow`, `text-shadow`, `opacity`, `filter`, `transform`, `border-radius` | Ignored in Outlook classic (and several in Gmail web) | read-in-code |
| L21 | W | `font-family` names a web font first with no generic fallback, or `@font-face` / Google Fonts link present | Times New Roman fallback in Outlook classic; no web fonts in Gmail | read-in-code |
| L22 | W | Font sizes or line-heights in `rem`, `em`, `%`, `vw`; `line-height` without `mso-line-height-rule:exactly` | Outlook classic and Yahoo unit support | read-in-code |
| L23 | W | `!important` inside an inline style | Not supported inline in Outlook classic | read-in-code |
| L24 | W | `<a>` without inline `color` and `text-decoration` | Client default blue and underline | read-in-code (Cerberus) |
| L25 | W | Text that looks like a phone number, email or URL and is not inside an `<a>` | Auto-linking restyles it | search-summary |
| L26 | W | Text-bearing element with no explicit `color` anywhere on its ancestor chain | Gmail recolours repeated text in threads; dark mode recolours defaults | read-in-code (Cerberus); search-summary |
| L27 | W | Explicit white or near-white `background-color` / `bgcolor` on the signature | Becomes a box in dark mode | search-summary / inferred |
| L28 | W | Text colour contrast below 4.5:1 against `#ffffff` or below 3:1 against a dark surface such as `#121212` | Readability in light and dark | inferred |
| L29 | I | Chrome copy residue: `font-variant-ligatures`, `-webkit-text-stroke-width`, `text-decoration-thickness: initial`, `orphans: 2`, `widows: 2`, `caret-color` | About 330 wasted characters per copied block; safe to delete | measured |
| L30 | I | Word/Outlook residue: `class="MsoNormal"`, `<o:p>`, `mso-` properties other than the three useful ones, `<!--[if gte mso 9]><xml>`, `v:` VML, `font-family:"Calibri",sans-serif` repeated per span | Typical bloat in existing Outlook signatures; candidates for the optimiser | inferred (memory of Word HTML); not measured here |
| L31 | I | Editor wrappers: `gmail_signature`, `moz-signature`, `protonmail_signature_block`, `AppleMailSignature`, `id="Signature"` | Lets the tool find the signature inside pasted mail HTML. Only `moz-signature` and `protonmail_signature_block` are confirmed | read-in-code (Thunderbird, Proton); others inferred |
| L32 | I | HTML comments, runs of whitespace, empty `<span>`/`<font>` wrappers, default-value declarations, `rgb(r, g, b)` that could be 7-character hex | Free characters to reclaim | measured (rgb form comes from native copy) |
| L33 | W | Borders wider than 8px, or borders on `<p>`/`<div>` | Outlook classic | read-in-code |
| L34 | W | Rendered width above about 600px (needs rendering) | Horizontal scroll on phones; no media queries available | inferred |
| L35 | I | More than about 6 images | Each is a request for hosted images and a MIME part for embedding clients | inferred |
| L36 | W | Animated GIF | Static first frame in Outlook classic | read-in-code; opened |
| L37 | W | Tracking parameters or redirect links adding more than a set number of characters per link | Letsignit suggests removing a tracking link to get under 10,000 | search-summary |

Optimiser actions that map to these rules: re-host data URI images and replace with https URLs (L4), resize and
recompress images to 2x display size (L16, L17), convert SVG/WebP to PNG/JPG (L6), strip Chrome and Word residue
(L29, L30, L32), convert `rgb()` to hex (L7, L32), move class styles inline and drop `<style>` (L9, L10), add missing
image attributes (L11 to L15), minify (L32). Report characters and estimated bytes per message before and after.

---

## 13. Gaps (not established in this session)

1. Vendor help pages could not be opened: support.google.com, support.microsoft.com, support.apple.com, help.yahoo.com,
   support.mozilla.org, proton.me. Every Gmail, Apple, Yahoo, Samsung and most Outlook menu names above are search-summary
   or memory. Re-check on live accounts before publishing install guides.
2. caniemail.com, litmus.com, emailonacid.com, hteumeuleu.com could not be opened. caniemail data was read from its GitHub
   repo instead (first-hand). Litmus and Email on Acid dark-mode and clipping material is search-summary only.
   hteumeuleu/email-bugs issues could not be read (the GitHub API is not available for unattached repos).
3. What counts toward Gmail's 10,000 characters is not confirmed at the source. Google's sentence was seen only in a search
   summary; "HTML counts" comes from vendors. A test on a real Gmail account would settle it in minutes.
4. Gmail's 102 KB clipping threshold has no Google source that I could find; the iOS "about 20 KB" figure is weaker still.
5. What Gmail does with a pasted hosted image (keeps the URL or copies it to Google's servers) was not verified.
   Same for new Outlook, Outlook on the web, Outlook for Mac, Yahoo, Proton, Samsung and Apple Mail on iOS.
6. Outlook classic: whether a browser paste embeds images in every message, and the true default of
   `Send Pictures With Document` in current builds. Sources conflict. Needs a real Outlook test.
7. No published signature size limit was found for Outlook (any version), Apple Mail, Yahoo, Thunderbird, Proton or Samsung.
8. Apple Mail signature folder number on macOS 26 Tahoe (V10 or V11) and the current iCloud path are unconfirmed.
   The "Always match my default message font" label is from memory.
9. Samsung Email: no Samsung documentation found; menu path and rich-text support come from vendor guides.
10. Dark-mode behaviour per client was not tested; Apple Mail's treatment of HTML messages is disputed between sources.
11. The section 9 skeleton was rendered in Chromium only. It has not been sent through Gmail, Outlook classic, new Outlook,
    Apple Mail, Yahoo, Thunderbird, Proton or Samsung.
12. Clipboard behaviour was measured in headless Chromium on Linux only. Firefox, Safari, and what each mail client's editor
    does to pasted HTML were not measured.
13. Default image blocking on the reader's side was not verified first-hand for any client.
14. The inner-span link colour trick (A15) and per-cell font repetition (A6) are common practice that I did not verify here.
15. Word/Outlook residue patterns in L30 and the Gmail/Apple/Outlook wrapper names in L31 are from memory; collect real
    samples before coding the optimiser against them.

---

## 14. Sources

Opened (learn.microsoft.com):
- https://learn.microsoft.com/en-us/exchange/security-and-compliance/mail-flow-rules/disclaimers-signatures-footers-or-headers (updated 2026-12-09)
- https://learn.microsoft.com/en-us/exchange/security-and-compliance/mail-flow-rules/mail-flow-rule-actions (updated 2026-12-09)
- https://learn.microsoft.com/en-us/powershell/module/exchangepowershell/set-mailboxmessageconfiguration (updated 2026-05-16)
- https://learn.microsoft.com/en-us/powershell/module/exchangepowershell/set-organizationconfig (updated 2026-12-09)
- https://learn.microsoft.com/en-us/javascript/api/outlook/office.body (updated 2026-07-03)
- https://learn.microsoft.com/en-us/previous-versions/office/developer/office-2007/aa338201(v=office.12) (August 2006, page updated 2018-04-13)
- https://learn.microsoft.com/en-us/troubleshoot/outlook/user-interface/graphics-file-attachment-grows-larger-in-recipient-email (updated 2025-09-11)
- https://learn.microsoft.com/en-us/answers/a/9030619 (community Q&A, SVG in Outlook signature, 2022)
- https://learn.microsoft.com/en-us/answers/questions/5870703/outlook-red-xs (AI-generated answer plus moderator reply, April 2026; used only as a pointer)
- https://learn.microsoft.com/en-us/answers/a/9263719 (moderator answer, May 2024; generic advice)

Read in code (git clones listed in section 0):
- caniemail `_features/*.md` and `_posts/2024-01-29-new-outlook-macos.md`, `2025-04-24-april-updates.md`, `2025-08-29-august-updates.md`
- Cerberus `cerberus-fluid.html`
- Thunderbird `mail/locales/en-US/chrome/messenger/am-main.dtd`, `am-addressing.dtd`, `mailnews/compose/src/nsMsgCompose.cpp`, `mailnews/compose/src/MessageSend.sys.mjs`
- Proton `packages/mail-message/src/helpers/message/messageSignature.ts`, `packages/shared/lib/mail/signature.ts`, `packages/mail-settings/addresses/EditAddressesSection.tsx`
- Gmail API discovery document `gmail/v1/gmail-api.json` (revision 20261201)
- danmindru/responsive-html-email-signature `README.md` (clone made by a sibling step, commit e54a82f, 2026-05-12)

Search-summary only (pages not opened):
- https://support.google.com/mail/answer/8395 , https://support.google.com/mail/answer/11468381 , https://support.google.com/a/answer/2364576 , https://support.google.com/a/answer/176652
- https://support.microsoft.com/outlook/outlook-roaming-signatures , https://support.microsoft.com/kb/2779191 , https://support.microsoft.com/en-us/support/known-issues/images-are-not-displayed-in-emails-newsletters-or-signatures-in-classic-outlook , https://support.microsoft.com/outlook/create-insert-or-change-a-signature-in-outlook-for-mac
- https://devblogs.microsoft.com/microsoft365dev/changes-to-inline-images-in-outlook , https://mc.merill.net/message/MC1174855
- https://support.apple.com/guide/mail/mail11943/mac , https://support.apple.com/guide/mail/cpmlprefsig/mac
- https://help.yahoo.com/kb/SLN28060.html , https://help.yahoo.com/kb/SLN36697.html
- https://support.mozilla.org/en-US/kb/signatures
- https://www.litmus.com/blog/the-ultimate-guide-to-dark-mode-for-email-marketers , https://www.litmus.com/blog/coding-emails-for-dark-mode , https://help.litmus.com/article/207-removing-blue-links-on-ios-devices
- https://www.emailonacid.com/blog/article/email-development/gmail-ios-app-email-clipping/
- https://www.codetwo.com/kb/prevent-embedding-pictures-in-outlook/ , https://www.codetwo.com/kb/svg-images-in-signatures/ , https://www.codetwo.com/kb/inline-images-in-outlook/ , https://codetwo.com/kb/base64-images , https://www.codetwo.com/kb/images-online-vs-embedded/
- https://www.slipstick.com/outlook/email/adding-a-graphic-to-a-signature/ , https://www.mail-signatures.com/articles/insert-internetlinked-image-outlook-signature/ , https://msoutlook.info/?p=730
- https://exclaimer.com/email-signature-handbook/how-to-fix-the-gmail-signature-too-long-error , https://support.xink.io/support/solutions/articles/1000299609 , https://mysignature.io/gmail-signature-too-long , https://help.letsignit.com/en/articles/83105-google-clients-best-practices-to-stay-within-10k-characters
- https://support.xink.io/support/solutions/articles/1000245198 , https://support.xink.io/support/solutions/articles/1000274276
- https://www.bettercloud.com/monitor/the-academy/insert-gmail-signature-before-quoted-text/ , https://support.xink.io/support/solutions/articles/1000228799
- https://world.hey.com/tasos/remote-images-in-apple-mail-signatures-725607b6 , https://www.hubspot.com/email-signature-generator/add-html-signature-mail-mac
- https://support.higherlogic.com/hc/en-us/articles/40187262318100 , https://stripo.email/blog/what-is-email-clipping-causes-limits-and-how-to-fix-it/ , https://help.klaviyo.com/hc/en-us/articles/115000591251
- https://rocketseed.com/resources/how-to/samsung-email-signature-set-up , https://exclaimer.com/en/email-signature-handbook/android-email-signature/
