# Free and freemium email signature generators: hands-on research

Date: 2026-12-15. Angle: every free or freemium generator a person finds by searching, tried hands-on.
Reader: whoever builds the Link To Card signature generator, size meter and optimizer.

## 0. Read this first: what could and could not be done

**The session's network policy blocks every commercial competitor site.** A single request to each of 55 hosts
(HubSpot, mail-signatures.com, Mailmeteor, Canva, Designhill, signature.email, si.gnatu.re, htmlsig, gimm.io,
Adobe, Zoho, Bybrand, Wix, WiseStamp, Newoldstamp, MySignature, Signature Hound, Hunter, lemlist, Woodpecker,
Mailtrack, Exclaimer, Proton and others) was refused by the proxy with `HTTP 403 (this session's network
settings don't allow this host)`. WebFetch fails the same way (`getaddrinfo ENOTFOUND`). Image CDNs
(img.icons8.com, upload.wikimedia.org, cdn2.hubspot.net and so on) are blocked too, so **no remote image could
be fetched and no remote image byte size could be measured.**

What works: WebSearch (summaries only), `git clone` from github.com, GitHub search through `gh api`, npm.

So the evidence in this file has four grades, and every fact carries one:

| Label | Meaning here |
|---|---|
| **measured** | I ran the generator in Chromium (Playwright, 1280 px, deviceScaleFactor 1) from a local copy of its public repo, typed the fictional data, captured the output and measured it. Or I measured a file. |
| **opened** | I loaded the page (local copy of the repo, not the live site) and read it. |
| **read-in-code** | I read the source in the cloned repo but did not run it. |
| **search-summary** | Only a web-search summary. Not seen by me. Treat as a lead, not a fact. |
| **inferred** | My reasoning or general knowledge. Needs checking. |

Hands-on was therefore done on **8 open-source generators that need no account** (the task asked for at least 6).
Seven of them name a public live URL in their repo; I ran the same code from the repo, not the live site. For the commercial tools I add a second,
weaker kind of measurement: **real signatures that people made with HubSpot, WiseStamp, CodeTwo, MySignature
and Gimmio and committed to public GitHub repos**. I measured their structure only (no personal text is
reproduced here). Their age is the repo's last-commit date, not the date the signature was generated.

Building third-party repos was refused by the session's permission system (`npm install` + `vite build` of
mysigmail was denied), so mysigmail, inkly, egnature and the other source-only apps are **read-in-code** only.

Fictional data used everywhere: Alex Example, Marketing Manager, Example Co, +1 555 0100, https://example.com,
alex@example.com, fictional social URLs. Test uploads: a 600x600 PNG of 313,212 bytes, the same image as JPEG
(15,309 bytes), and an 800x300 PNG logo of 18,970 bytes (made by `scripts/mkimg.js`).

Files:
- Outputs: `/tmp/claude-0/-home-user-My-Coding-Projects/70f133a4-117f-556d-9972-d1c5365e2e92/scratchpad/sig/competitor-outputs/` (32 files, `<tool>.<variant>.html`)
- Screenshots: `/tmp/claude-0/-home-user-My-Coding-Projects/70f133a4-117f-556d-9972-d1c5365e2e92/scratchpad/sig/competitor-shots/` (`<tool>.png` at 1280 px, `<tool>-mobile375.png`)
- Per-file metrics (JSON): `/tmp/claude-0/-home-user-My-Coding-Projects/70f133a4-117f-556d-9972-d1c5365e2e92/scratchpad/sig/research/measure/` and `.../research/measure-realworld/`
- Scripts: `/tmp/claude-0/-home-user-My-Coding-Projects/70f133a4-117f-556d-9972-d1c5365e2e92/scratchpad/sig/scripts/` (`lib.js`, `measure.js`, `summary.js`, `drive-*.js`, `serve.js`)
- Repo clones (untrusted): `/tmp/claude-0/-home-user-My-Coding-Projects/70f133a4-117f-556d-9972-d1c5365e2e92/scratchpad/sig/dl/`

---

## 1. The measured table (hands-on, fictional data)

All rows **measured**. "HTML bytes" is the UTF-8 size of what the tool hands you. "gzip" is level 9. "Inline CSS" is
the count of `style=""` attributes and their total characters. Tracking = pixel images or redirect/UTM links.
None of the 8 tools added a tracking pixel, a tracked link or a branding line.

| Tool, variant | HTML bytes | gzip | Images | Image hosts | Embedded image bytes | width / height / alt set | Layout | CSS | Over 10,000 chars? |
|---|---|---|---|---|---|---|---|---|---|
| clarkemedia, logo URL + 4 socials + 1 button + disclaimer | 5,897 | 1,227 | 5 | user URL x1, img.icons8.com x4 | 0 | 5/5, 4/5, 5/5 | 4 tables, 23 td, 3 p, 0 div | 40 inline (3,128 chars), no style block, no classes | no |
| clarkemedia, same without disclaimer | 5,157 | 987 | 5 | same | 0 | same | 4 tables, 21 td | 37 inline (2,909) | no |
| clarkemedia, **logo uploaded** (18,970 B PNG) | **30,447** | 19,182 | 5 | data: URI x1, icons8 x4 | 18,972 | same | same | same | **yes** |
| mailsig, Classic | 1,429 | 522 | 1 | user URL | 0 | 1/1, 1/1, 1/1 | 1 table, 2 td, 6 span | 16 inline (613) | no |
| mailsig, Classic, "Copy signature" (rich) | 3,070 | 725 | 1 | user URL | 0 | same | same | 21 inline (2,209) | no |
| mailsig, Stacked | 1,794 | 513 | 1 | user URL | 0 | 1/1/1 | 2 tables, 6 td | 17 inline (777) | no |
| mailsig, Minimal (text only) | 1,417 | 425 | 0 | none | 0 | n/a | 1 table, 2 td, 9 span | 18 inline (578) | no |
| bradmca | 1,423 | 548 | 2 | user URL, upload.wikimedia.org | 0 | 1/2, 1/2, 2/2 | 1 table, 5 td | 13 inline (445); 467 B is indentation | no |
| tawanda, 10 templates, no images | 2,211 to 2,680 | 574 to 672 | 0 | none (text-glyph icons) | 0 | n/a | 2 to 4 tables + 3 to 5 div | 14 to 16 inline (1,251 to 1,401) | no |
| tawanda, Classic, **photo uploaded** (313,212 B PNG) | **420,072** | 315,032 | 1 | data: URI | 313,212 | 1/1, 1/1, 0/1 | 2 tables | 17 inline | **yes (42x)** |
| sigmaker | 1,377 | 691 | 1 | user URL | 0 | 1/1/1 | full XHTML document, 1 table, 2 td | 12 inline (506) | no |
| al3xsus (company-specific) | 2,121 | 922 | 5 | tool's own origin x1, www.freepnglogos.com x3, seeklogo.com x1 | 0 | 4/5, 4/5, 0/5 | 1 table, 7 td, 2 div | 4 inline + 5 class attributes | no |
| MailCraft Studio, Corporate preset, default avatar | **27,052** | 15,553 | 6 | data: URI x1, mailcraftstudio.vercel.app x5 | 13,638 | 6/6, 6/6, 6/6 | 4 tables, 11 td, 9 div, 7 span | 1 style block (2,260 chars) + 46 inline (3,171) + 18 classes, 4 comments | **yes** |
| MailCraft Studio, Corporate, photo uploaded (313,212 B PNG, "smart" compression) | 14,432 | 5,889 | 6 | same | 4,173 | same | same | same | **yes** |
| MailCraft Studio, Corporate, "Copy Rich Signature" | 24,640 | 14,983 | 6 | same | 13,638 | same | same | no style block, 45 inline (3,413) | **yes** |
| EmailForge, Minimal, "Copy HTML" | 3,752 | 1,161 | 3 | data:image/svg+xml x3 | 1,076 | 3/3/3 | 2 tables, 7 td, 4 span | 22 inline (1,118); 463 B whitespace | no |
| EmailForge, Minimal, "Outlook" copy | 3,923 | 1,245 | 3 | same | 1,076 | same | + MSO comment and wrapper div | 23 inline | no |
| EmailForge, Minimal, **photo uploaded** (313,212 B PNG) | **421,593** | 315,611 | 4 | data: URIs | 314,288 | 4/4/4 | same | 24 inline | **yes (42x)** |

Notes on the table:
- The "10,000 chars" column uses the threshold that mysigmail's own code warns about (section 4.1). Whether Gmail
  really refuses longer signatures must be confirmed by the client-limits research. **inferred**.
- Remote image byte sizes: **not measurable** (hosts blocked). Local icon files in two repos were measured:
  MailCraft mono icons are 64x64 PNG, 696 to 3,141 bytes, median 1,928 (21 files); mysigmail icons are 40x40 or
  48x48 PNG, 225 to 988 bytes, median 617 (43 files). **measured** on repo files.
- All 8 tools fit a 375 px phone viewport with no horizontal scroll (`scrollWidth == innerWidth`). **measured**.

### 1.1 The four findings that matter most for our build

1. **Uploads are embedded as base64 with no resize in 3 of the 4 tools that accept uploads.** clarkemedia
   (`reader.readAsDataURL(file)` straight into the `src`), tawanda and EmailForge all turn a 313 KB photo into a
   420 KB signature and say nothing. Only MailCraft resizes and recompresses (313,212 B PNG became a 4,173 B JPEG
   shown at 95 px). **measured**. An embedded image is paid for again on every sent message. **inferred**.
2. **Only one tool shows a size, and it measures against the wrong limit.** MailCraft shows a header badge
   `SIZE: 26.4 KB // 90% OK` and a "Gmail 102KB Clipping Limit Meter: 26.4 KB / 102 KB (26%) PASS"
   (screenshot `competitor-shots/mailcraft-linter.png`). 102 KB is the threshold for clipping a whole message.
   A 27,052-character signature passes its audit. **measured**. mysigmail has a yes/no warning above 10,000
   characters and nothing else (**read-in-code**). No tool counts remote image bytes, the cost per send, or the
   cost per mailbox per year.
3. **No tool optimizes a signature it did not make.** None of the 8 has a "paste your existing HTML" input.
   MailCraft's linter only audits its own output. **measured** (UI inspected).
4. **"Copy rendered signature" can double the HTML.** mailsig's rich copy (selection + `execCommand('copy')`)
   put 3,070 bytes on the clipboard for a signature whose source is 1,429 bytes (2.15x), because Chromium
   writes computed styles into every element (`box-sizing`, `orphans`, `widows`, `text-decoration-thickness`,
   and so on). Tools that write their own string with `navigator.clipboard.write([new ClipboardItem({'text/html': ...})])`
   (clarkemedia: 5,898 vs 5,897) do not inflate. **measured**.

---

## 2. Per-tool records: the 8 generators driven hands-on

Repo commit and date are given so the run can be repeated.

### 2.1 clarkemedia Email Signature Generator
- URL: https://signatures.clarkemedia.ie (live, blocked here); repo https://github.com/clarkemedia/email-signature-generator, 193 stars, commit e624f07 (2026-10-01), v1.4.1. **measured** from repo.
- Account: none. Page text: "No sign-up, no tracking, fully open source."
- Fields (collapsible sections, one open at a time): Your details (Full Name, Job Title, Company); Contact (phone,
  email, website, street, city, postcode, country); Branding (logo URL or file, logo width slider 50 to 220 px
  step 5 default 120, font, text size, accent colour with hex box); Social links; Buttons; Disclaimer.
- Templates: 1 layout.
- Photo/logo: URL or upload. Upload is read as a data URL and embedded unchanged (18,970 B PNG gave a 30,447 B
  signature). No crop, no compression, no warning.
- Social icons: LinkedIn, Twitter/X, Facebook, Instagram, GitHub, YouTube, TikTok, Pinterest, WhatsApp, plus 2
  custom (URL + icon URL). Icons are hotlinked from icons8: `https://img.icons8.com/color/48/linkedin.png`
  (48 px source shown at 26 px). Exact tag:
  `<img src="https://img.icons8.com/color/48/linkedin.png" alt="LinkedIn" width="26" height="26" style="display: block; width: 26px; height: 26px; border: 0;">`
- Colours and fonts: one accent colour; 13 fonts (Arial, Helvetica, Calibri, Segoe UI, Verdana, Tahoma, Trebuchet
  MS, Lucida Sans, Georgia, Palatino, Garamond, Times New Roman, Courier New); 4 sizes (Small/Medium/Large/Extra
  Large = name 14/16/18/20 px, text 11/12/14/15 px, disclaimer 9/10/11/12 px).
- CTA: up to 3 buttons (`MAX_BUTTONS = 3`), each text + link + colour, or one colour for all. No banner image.
- Disclaimer: checkbox "Include email disclaimer" + editable textarea, default text starts "Important: The content of this email is confidential...".
- Delivery: "Copy signature" (ClipboardItem with `text/html` + `text/plain`), "Copy HTML source", "Export settings" /
  "Import settings" (JSON file), "Reset to defaults". No .htm download.
- Install guides (tabs): New Outlook, Classic Outlook, Outlook (Mac), Gmail, Apple Mail. The Classic Outlook guide
  tells the user to open `%appdata%\Microsoft\Signatures`, edit the `.htm` in Notepad and paste the HTML source.
- Branding line: none. Tracking: none in output. The page itself requests Google Fonts and checks GitHub for a new release.
- Free limits / paid: none; "Buy me a coffee" link.
- Storage: `localStorage` key `emailSignatureGenerator`, with a checkbox "Save my details in this browser".
- Mobile: fits 375 px.
- Annoying: the form is pre-filled with the author's real name, phone and email as defaults; the logo `<img>` has
  `width` but no `height` attribute (`height:auto` in the style); light/dark toggle is preview-only.
- Output shape: starts `<table cellpadding="0" cellspacing="0" border="0" style="font-family: Arial, Helvetica, sans-serif; color: #222222; line-height: 1.5; max-width: 600px;"><tbody><tr>...`. 53% of the bytes are inline style text (3,128 of 5,897); `font-family` is repeated 14 times.

### 2.2 MailSig (robin0725)
- URL: https://robin0725.github.io/mailsig/ (surfaced in web search for "no signup"); repo https://github.com/robin0725/mailsig, commit ae94878 (2026-06-14). Single 28,158-byte HTML file. **measured**.
- Account: none. Headline: "Professional email signatures in 2 minutes. Free." Sub-line: "No subscription, no signup, no sneaky "made with" branding injected into YOUR signature."
- Fields: Full name*, Job title, Company, Phone, Email, Website, Photo / logo image URL, LinkedIn, X / Twitter, Instagram, GitHub, accent colour.
- Templates: 3 (Classic, Stacked, Minimal).
- Photo: URL only. Page says: "Paste a hosted image URL — email clients block embedded images." Output sets `width="76" height="76"` and `border-radius:50%`.
- Social: text links, no icons ("LinkedIn · X · Instagram").
- Delivery: "Copy signature" (selection-based; 3,070 B on clipboard) and "Copy HTML code" (1,429 B). Preview sits inside a fake "New Message" compose window.
- Install guides: Gmail; Outlook (new Outlook & Outlook on the web); Outlook (classic desktop); Apple Mail (macOS).
- Branding: none. Page promise: "Clean output promise: what you see is exactly what you get — no MailSig link, badge, or tracking pixel is ever added to your signature."
- Paid: header button "Pro — $9 lifetime, coming soon"; text says any future charge "will be a one-time purchase — never a subscription".
- Page analytics: loads `gc.zgo.at/count.js` (GoatCounter). Not in the signature.
- Mobile: fits 375 px.
- Complete Classic output (1,429 bytes), a good reference for "small and correct":

```html
<table cellpadding="0" cellspacing="0" border="0" style="font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#333333;"><tr><td style="vertical-align:middle;padding-right:14px;"><img src="https://example.com/photo.jpg" width="76" height="76" alt="Alex Example" style="display:block;border:0;border-radius:50%;"></td><td style="vertical-align:middle;border-left:3px solid #2563eb;padding-left:14px;line-height:1.6;"><span style="font-size:17px;font-weight:bold;color:#2563eb;">Alex Example</span><br><span style="color:#555555;">Marketing Manager, Example Co</span><br><a href="tel:+15550100" style="color:#444444;text-decoration:none;">+1 555 0100</a><span style="color:#9b9b9b;">&nbsp;&#183;&nbsp;</span><a href="mailto:alex@example.com" style="color:#2563eb;text-decoration:none;">alex@example.com</a>...</td></tr></table>
```

### 2.3 Signature Maker (bradmca)
- Repo https://github.com/bradmca/email-signature-maker, commit ef5b24f (2026-02-04); static HTML + JS. **measured**.
- Account: none. Fields (7): Logo Image URL, Company Name, Company Website, Full Name, Job Title, Phone Number, LinkedIn Profile URL. 1 template.
- Logo: URL only; output `<img ... style="display: block; border: 0; max-height: 50px;">` with **no width or height attribute**.
- Social: LinkedIn only; icon hotlinked from Wikimedia: `https://upload.wikimedia.org/wikipedia/commons/c/ca/LinkedIn_logo_initials.png` (14x14 attributes).
- Delivery: one "Copy Signature" button. Guides in a modal "How to Import Your Signature": Gmail, macOS Mail, iOS Mail. No Outlook guide.
- Output: 1,423 B, of which 467 B is source indentation. No branding, no tracking. Dark-mode toggle for the page. Fits 375 px.

### 2.4 Email Signature Generator, "10 Free Templates" (tawandajosephmutsena)
- URL https://emailsig.ottomate.space (blocked); repo https://github.com/tawandajosephmutsena/email-signature-generator, commit 214eb66 (2026-06-25). Single 44,876-byte HTML file. **measured**.
- Account: none. Fields: Full name, Job title, Company, Tagline, Email, Phone, Mobile, Website, Address (optional), LinkedIn, Twitter / X, Instagram, Facebook, YouTube, photo (upload or URL), logo (upload or URL), accent colour (8 presets + custom).
- Templates: 10 (Classic, Modern, Banner, Card, Sidebar, Minimal, Social, Elegant, Corp, Edge). Sizes with the same data: 2,211 to 2,680 bytes.
- Images: "Image URL or Google Drive link". A Drive share link is rewritten to `https://drive.google.com/uc?export=view&id=<id>` (**read-in-code**). Upload is embedded as a base64 data URI with no resize: 313,212 B PNG gave **420,072 B** of HTML. In my run a typed URL did not appear in the output (it is applied on blur; the URL was unreachable here), so URL images are not in the measured files.
- Social "icons": no images. Each is a styled link holding a letter or glyph, which costs zero image requests:
  `<a href="..." style="text-decoration:none;display:inline-block;width:20px;height:20px;line-height:20px;text-align:center;border-radius:50%;background:#e11d48;color:#fff;font-size:10px;font-weight:700;margin:0 2px;" target="_blank">in</a>`
  Contact rows use emoji (✉ ✆ 🌐). Rendering of `inline-block` circles in Outlook desktop is doubtful. **inferred**.
- Delivery: "Copy HTML" (plain text only, no rich copy), "Download" (.html file), a visible HTML textarea with its own Copy. No install guides.
- Branding: none. Tracking: none. Fits 375 px.
- Annoying: pre-filled with the author's own name, email and social links.

### 2.5 Sigmaker (Burry)
- URL sigmaker.app per the repo CNAME file (not checked live); repo https://github.com/Burry/Sigmaker, gh-pages build f86f463 (2019-03-05). React. **measured**.
- Account: none. Fields: first and last name, Email, Phone (country dial-code select + number), Site, Image URL, Image Size (px, default 65), Border Radius (px, default 4), Role, Company, Company Site, Salutation (Best, Regards, Best Regards, Sincerely, Warmly, Thanks, From, Love, ...), Show line, Link Color. Each field has an on/off checkbox.
- Image: URL only; if empty it requests a Gravatar from the MD5 of the email (`www.gravatar.com/avatar/<md5>`), so the email hash leaves the browser. **measured** (request seen with the fictional address).
- Delivery: an "HTML Signature" code block + "Copy". Output is a **whole XHTML document** (`<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Strict//EN" ...><html ...><head><title></title></head><body style="word-wrap:break-word;-webkit-nbsp-mode:space;line-break:after-white-space">Best,<br/>Alex<hr .../>`), 1,377 B, with `width="65" height="65"` on the image. Looks made for Apple Mail's `.mailsignature` files. **inferred**.
- No social icons, no templates, no guides in the page. No branding. Fits 375 px.

### 2.6 al3xsus Email signature generator
- URL https://al3xsus.github.io/email-signature-generator/; repo gh-pages 0b9d0b9 (2022-06-03). React. **measured**.
- A company-style tool: Full Name, Position, Skype, Telephone, "No photo" checkbox, CLEAR, COPY TO CLIPBOARD. 1 template.
- Icons hotlinked from third-party logo sites: `https://www.freepnglogos.com/uploads/linkedin-social-media-logo-7.png`, `https://seeklogo.com/images/B/behance-icon-logo-...png`, with `width="32px"` (invalid unit in an attribute) and no alt text. The company logo points at the tool's own origin.
- Output keeps 5 `class` attributes that only work with the generator page's CSS.
- Why it is listed: it is typical of the dozens of small GitHub generators (hotlinked icons, no alt, class leftovers).

### 2.7 MailCraft Studio (heisenberg-611) — the most complete free tool found
- URL https://mailcraftstudio.vercel.app/ (blocked); repo https://github.com/heisenberg-611/MailCraft_Studio, commit 8ab5900 (2026-10-06), v2.2.0, MIT, 2 stars. Static vanilla JS, `studio.html`. **measured**.
- Account: none; "100% Client-Side".
- Modes: [01] Individual, [02] Team Batch, [03] Email Builder. Tabs: Identity, Dual Media, Design, Socials, Custom, Add-ons.
- Fields: Full Name, Status / Role Pill, Prefix, Suffix / Credentials, Job Title, Organization, Department, Phone, Email, Website, Street, Country; custom rows; label schemes for contact rows.
- Templates: README lists 13 "Signature Blueprints"; preset dropdown has 13 presets (Developer Terminal, Academic Scholar, Corporate Executive, Creative Agency, Header Hero Banner, Academic Multi-Affil, Micro-Thread Reply, Obsidian ASCII Terminal, Minimalist One-Liner, Marketing Promo, Silicon Valley, Nordic Clean, plus the author's own).
- Photo/logo: external HTTPS URL (badge "Mobile Gmail Safe") or upload. Upload options: "Smart High-DPI (Recommended · Full DPI · ~12 KB)", "Ultra-HD Quality (Full DPI · ~22 KB)", "Lossless PNG (Uncompressed Master)"; DPI buttons 1x STD / 2x RETINA / 3x SUPER / 4x ULTRA; shape Circle / Squircle / Rounded / Square; display size, zoom/crop, border, brightness, contrast, saturation sliders. Code uses canvas `toDataURL('image/jpeg', 0.88)` then 0.84 if still over 35 KB (**read-in-code**). Uploaded images are still **embedded** as base64.
- Social icons: 21 link slots (Facebook, X, YouTube, LinkedIn, Instagram, GitHub, ORCID, Google Scholar, ResearchGate, website, WhatsApp, Telegram, Discord, Behance, Dribbble, Medium, phone, email, Calendly, Maps, custom). Icon style select (brand, brand-dark, mono, white, accent). Icons hosted on the project's Vercel site: `https://mailcraftstudio.vercel.app/assets/icons/mono/linkedin.png`, 64x64 files shown at 18x18 with `width`, `height`, `alt`, `border="0"`.
- Colours and fonts: 9 separate colours (accent, name, title, body, labels, links, dividers, quote, disclaimer); font family select; line-spacing presets; divider style.
- Add-ons: promo banner (URL + click URL) and a banner designer; status badge; booking badge; QR code (vCard or URL) with .vcf download; badge; CTA button; "green" note; quote (160+ built in, optional auto-shuffle on copy); legal disclaimer. Blocks can be reordered.
- Delivery: "Copy Rich Signature", "Copy HTML Source", "Download .html", "Export 3x HD PNG"; "Desktop" export for Apple Mail `.mailsignature`, Outlook `.htm`, Thunderbird; "Deploy" modal that generates a Google Apps Script (Gmail API `sendAs`) and a Microsoft 365 PowerShell script (`Set-MailboxMessageConfiguration`) (**read-in-code**); Team CSV to ZIP of .html files; a Chrome extension folder.
- Preview: client chrome for Gmail, Apple Mail, Outlook, Yahoo Mail; Compose view / Inbox snippet; Light / Dark inbox; zoom.
- Size features: header badge `SIZE: 26.4 KB // 90% OK`; audit modal with "Gmail 102KB Clipping Limit Meter" and checks named "Gmail 102KB Clipping Safety", "Outlook (Word MSO Engine) Table Grid", "Email-Safe Inline CSS", "Dark Mode Dual Protocol", "Retina Images & Explicit Sizing", "Mobile Gmail Image Compatibility", "HTML Entity Integrity", "Outlook VML Vector Buttons"; "Copy Audit Report". Thresholds in code: under 40,960 B = pass, over 102,400 B = fail.
- Output facts: 27,052 B with the default embedded avatar; opens with a `<style>` block of 2,260 chars for `@media (prefers-color-scheme: dark)` using 18 class hooks; 4 HTML comments (`<!-- Email Signature Start -->` ...). Gmail's signature box strips style blocks. **inferred**.
- Branding: none. Tracking: none. Fits 375 px (has separate mobile tabs "Form Config" / "Live Preview").
- Annoying: opens pre-filled with the author's full personal details (name, phone, university email, home address) and a fake inbox; UI is dense and themed like a terminal; the default signature is already 2.7x over the 10,000-character mark that mysigmail warns about.

### 2.8 EmailForge (ICodingStack)
- URL https://icodingstack.github.io/EmailForge/ (blocked); repo https://github.com/ICodingStack/EmailForge, commit be86ef7 (2026-05-06). Static JS; depends on `cdn.tailwindcss.com` (blocked here, so the page ran unstyled but working). **measured**.
- Account: none. Multiple named profiles ("My signatures", "+ New").
- Tabs: Info, Design, Social, "AI Magic". Fields: First name, Last name, Job title, Department, Company, Website, Email, Phone, Address, photo upload, Personal tagline. Social: LinkedIn, X / Twitter, Instagram, GitHub, Dribbble, YouTube, "Book a Meeting" (Calendly), WhatsApp.
- Templates: 6 in code (minimal, executive, modern, creative, corporate, luxury) (**read-in-code**; only "minimal" driven).
- Design: 10 colour presets (Indigo, Sky, Emerald, Amber, Red, Violet, Pink, Orange, Midnight, Teal) + custom; 6 fonts (Arial, Georgia, Trebuchet MS, Palatino, Verdana, Courier New); base font size slider; toggles for divider, avatar, social icons, tagline.
- "AI Magic": asks name, title, company and a tone (Executive, Creative, Minimal, Warm, Technical). The code has no network call; it maps tone to a template. **read-in-code**.
- Photo: upload only, embedded unchanged (313,212 B PNG gave 421,593 B).
- Social icons: **SVG data URIs** inside `display:inline-flex` circles, for example `<img src="data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D'http...">`, 335 to 398 B each. No external requests, but SVG and data URIs are not shown by Gmail or Outlook. **inferred**.
- Delivery: "Copy HTML" (plain text), "Gmail" (puts `text/html` on the clipboard), "Outlook" (copies source with this prefix, as plain text: `<!--[if mso]><xml><o:OfficeDocumentSettings><o:AllowPNG/></o:OfficeDocumentSettings></xml><![endif]--><div style="font-family:Calibri,sans-serif;font-size:14px;">`), "Plain Text":

```
── Alex Example ──
Marketing Manager · Example Co

Email: alex@example.com
Phone: +1 555 0100
Web:   https://example.com

LinkedIn: https://... | X/Twitter: https://... | Instagram: https://...
```
- Preview tabs: Gmail, Outlook, Apple Mail, in a fake compose window. No branding, no tracking. Width at 375 px measured 379 (4 px over; unstyled run).

---

## 3. Real signatures made with commercial generators (measured on third-party files)

Found with GitHub code search for each vendor's asset host, fetched one file each, measured structure only.
These are **real outputs but of unknown age, and some were edited by their owners**. No personal text is copied here.

| # | Made with (identified by) | HTML bytes | Images | Image hosts | width / height / alt | Tables | Inline styles | Other |
|---|---|---|---|---|---|---|---|---|
| s2 | HubSpot (`cdn2.hubspot.net/hubfs/53/tools/email-signature-generator/icons/`) | 5,681 | 6 | cdn2.hubspot.net x3, i.imgur.com x3 | 3/6, 3/6, 3/6 | 9 (26 td) | 47 (2,453 chars) | 26 class attributes = 650 B |
| s3 | HubSpot | 5,896 | 4 | cdn2.hubspot.net x3, docs.google.com x1 | 4/4, **0/4**, 3/4 | 8 (24 td) | 44 (1,688) | 25 class attributes = **1,271 B (21.6% of the file)**; branding link present |
| s9 | HubSpot, file named "...outlook" (repo commit 2026-12-07) | 7,164 | 8 | cdn2.hubspot.net x7, i.imgur.com x1 | 7/8, 1/8, 4/8 | 8 (19 td) | 45 (2,072) | 3,934 B whitespace |
| s1 | HubSpot, edited by owner (repo commit 2026-01-16) | 16,530 | 11 | cdn2.hubspot.net x7, esg.hubwt.com x1, github.com x3 | 9/11, 1/11, 8/11 | 9 (30 td) | 67 (3,837) | 14,505 B is indentation; 18 comments |
| s5 | WiseStamp (`tracy.srv.wisestamp.com`) | 12,848 | 7 | d36urhup7zbd7q.cloudfront.net x2, cdn.gifo.wisestamp.com x2, img.icons8.com x1, s3.amazonaws.com x1, tracy.srv.wisestamp.com x1 | 4/7, 5/7, 2/7 | **13** (20 td) | 48 (2,520) | **tracking pixel**; "green" footer image; 9,519 B whitespace; full document wrapper |
| s6 | CodeTwo (`www.mail-signatures.com/signature-generator/img/templates/`) | 5,715 | 10 | www.mail-signatures.com x8, user's host x2 | 10/10, 4/10, 10/10 | 4 (11 td) | 42 (1,392) | 3 comments |
| s7 | CodeTwo | 5,186 | 7 | www.mail-signatures.com x7 (includes the template's own placeholder `logo.png`) | 7/7, 0/7, **0/7** | 1 (4 td), 16 span | 22 (1,291) | none |
| s8 | Gimmio (`img1.gimm.io/assets/social/`) | 16,464 | 5 | img1.gimm.io x3, img.icons8.com x1, raw.githubusercontent.com x1 | 5/5/5 | 5 (17 td) | 41 (3,570) | style block 3,980 B; 23 comments (792 B); full document wrapper |
| s4 | MySignature (`img.mysignature.io`), inside a larger page, sizes not usable | n/a | 7 vendor images | img.mysignature.io | width set, height not, alt empty | n/a | n/a | icons at `/s/v3/...png` shown at 23 px; photo at `/p/...png` |

Exact strings worth keeping (**measured** in those files):

- HubSpot branding link (viral loop), with UTM parameter and build-tool class names left in:
  `<a href="https://www.hubspot.com/email-signature-generator?utm_source=create-signature" target="_blank" rel="noopener noreferrer" style="font-size: 12px; display: block; color: rgb(0, 0, 0);" class="viral-link__Anchor-sc-1kv0kjx-0 bZUgRQ">Create Your Own Free Signature</a>`
  It appears in 1 of the 4 HubSpot samples, so it can be absent or removed.
- HubSpot contact icon: a white glyph PNG coloured by CSS background, width only, plus an invalid `color` attribute:
  `<img src="https://cdn2.hubspot.net/hubfs/53/tools/email-signature-generator/icons/email-icon-2x.png" color="#FF9D02 " alt="emailAddress" width="13" style="display: block; background-color: rgb(255, 157, 2);" class="contact-info__ContactLabelIcon-sc-mmkjr6-0 cnkwri">`
- HubSpot-hosted upload in the newest sample: `https://esg.hubwt.com/prod/<uuid>-<timestamp>.png` (suggests the tool now hosts uploaded images). **inferred** from one file.
- WiseStamp tracking pixel, no size attributes: `<img moz-do-not-send="true" src="https://tracy.srv.wisestamp.com/px/<numeric id>.png" alt="">`
- WiseStamp social icon, colour and size in the URL: `https://cdn.gifo.wisestamp.com/social/linkedin/0077b5/32/0/background.png` shown at 16x16.
- WiseStamp eco footer image: `https://s3.amazonaws.com/images.wisestamp.com/widgets/green_32.png`.
- CodeTwo icon, hotlinked from the generator's own template folder: `<img border="0" width="26" style="border:0; height:26px; width:26px" src="https://www.mail-signatures.com/signature-generator/img/templates/two-column-minimalist/fb.png">`
- Gimmio icon: `<img class="social-icon-img" height="24" width="24" alt="LinkedIn" border="0" src="https://img1.gimm.io/assets/social/96/000000/4/linkedin.png" ...>` (a 96 px source for a 24 px slot).

What these samples say:
- Commercial output is typically **5 to 7 KB of HTML with 8 or 9 nested tables** (HubSpot), 4 to 10 remote images, all on the **vendor's CDN**. Every open of every email calls the vendor's server.
- Height attributes are routinely missing (HubSpot 0 of 4 and 1 of 8; CodeTwo 0 of 7; MySignature none).
- Dead weight is common: class names from the generator's build (HubSpot, 11 to 22% of the file), comments and style blocks (Gimmio, 4.8 KB of 16.5 KB), indentation.

---

## 4. Open-source generators read in code, not run

### 4.1 MySigMail (the best-known open-source generator)
- URL https://mysigmail.com (blocked); repo https://github.com/antonreshetov/mysigmail, 1,572 stars, commit 3cc8793 (2026-12-15), v2.0.0, AGPL-3.0, Vue 3 + Vite. Build refused here. All **read-in-code**.
- Templates: 9 (`Template1.vue` to `Template9.vue`). README says the hosted site has "100+ presets".
- Fields: Avatar (image), Full Name and more; user-added fields typed Text / Email / Phone / Link; job-field separators "/", "|", "at", new line; drag to reorder (vuedraggable).
- Options: avatar size 50 to 150 px, shape Round / Square / Rounded corners; font sizes Small 11, Medium 12, Large 13; fonts Arial, Comic Sans MS, Lucida Grande, Tahoma, Trebuchet MS, Verdana, Courier New, Lucida Console.
- Social: 44 networks in `src/data/socials.ts`; 43 icon PNGs in `public/assets/icons/`, 40x40 or 48x48, 225 to 988 bytes each (**measured** on files).
- Add-ons: Mobile App (App Store / Google Play badges), Disclaimer (presets: Confidentiality, Data protection, Ecommerce, GDPR, "HIPPA"), Banner, Video Conference, CTA, Logo.
- Image upload: straight to an S3 bucket from the browser (`@aws-sdk/client-s3`, env `VITE_AWS_S3_*`); cropper included (`cropperjs`). Self-hosters must bring their own S3.
- Copy: `navigator.clipboard.write` with `text/html` = the preview node's `outerHTML` and `text/plain` = its text; separate "copy HTML"; JSON download and upload of signatures.
- **Size warning, the only one of its kind found**: `const isHtmlLarge = computed(() => html.value.length > 10000)` shows an alert titled "Signature is too large" with the text: "The HTML code for the signature exceeds 10,000 characters, which may be too much for some email clients (e.g., Outlook or Gmail). We recommend reducing the size: remove unnecessary add-ons or shorten the text." No number is shown and nothing is fixed for the user.
- Branding component exists: "Email signature by mysigmail.com" linking to `https://mysigmail.com?ref=email`, 10 px grey text with a top border. Where it is switched on was not found in the open-source code.
- Hosted-version claims in the README (not checked): free tier + flat-rate plans, managed CDN for images, shareable personalization links, QR and vCard business cards, click analytics, tools "Sign Off", "URL Builder", "Banner Maker".

### 4.2 Inkly
- URL https://inkly.hrcd.fr; repo https://github.com/HugoRCD/inkly, 34 stars, commit 47fa72d (2026-12-08), Nuxt + Tailwind. One page, two components (`SettingsOption.vue`, `SignaturePreview.vue`). "The most simple open-source email signature generator". Not run. **read-in-code**.

### 4.3 Others seen on GitHub (stars at search time; not run)
danmindru/responsive-html-email-signature (881; a build-your-own template kit, not a form), LoginRadius/egnature (35),
chancesmith/Email-Signature-Generator (29), ronfybish/Signature-Generator (27, just-sign.com, needs Firebase),
shazzad/signature-generator (8; opened locally: company picker, name, title, two phone fields, "COPY SIGNATURE",
"COPY HTML", guides for Outlook and Gmail), cendance (3), byurhannurula (3), vedangit/Signoff (1), and about
40 more with under 10 stars. **search-summary** (GitHub search API) unless stated.

---

## 5. Commercial and lead-magnet generators (search summaries only)

Nothing in this section was opened. Where sources disagree both versions are given. Prices and counts must be
re-checked on the vendor's page before anyone quotes them.

| Tool | URL | Account to get the signature? | Templates | What the result is | Free limits / paid | Notes |
|---|---|---|---|---|---|---|
| HubSpot | https://www.hubspot.com/email-signature-generator | Conflicting. HubSpot's page: "no account required". Two third-party reviews say it asks for an email or account. | HubSpot's page: 12. One review: 6. | Copy signature / copy source code; guides for Gmail, Outlook, Apple Mail, Yahoo Mail, HubSpot CRM | Free | Reviews: 10 fields + 1 custom, up to 4 social links, photo and logo, colours and fonts, CTA button. HubSpot FAQ: "currently a desktop-only tool". Images added by URL under an Images tab. Branding link and CDN icons measured in section 3. |
| CodeTwo | https://www.mail-signatures.com/signature-generator/ | No (one review) | "various", minimalist to photo/banner/logo/social | Pick the email platform first (Outlook, New Outlook, Outlook 365, Gmail, Apple Mail, Thunderbird, Exchange, Yahoo, AOL, Zoho are named), then copy to clipboard or take HTML, with step-by-step guide for that platform | Site says "100% free! No subscriptions, no hidden costs, no premium plans." | Lead magnet for CodeTwo's paid Microsoft 365 product. Icons hotlinked from the generator's own folder (section 3). |
| Mailmeteor | https://mailmeteor.com/tools/email-signature-generator | not established | not established | "WYSIWYG" HTML builder | "totally free" | Lead magnet for a mail-merge product. |
| Canva | https://www.canva.com/create/email-signatures/ | not established (Canva normally needs a login to download; inferred) | one comparison says 1,000+ | **An image** (JPG/PNG). Canva help: "Exporting as an HTML is not yet available in Canva." | Free tier | Links must be added by hand in the mail client; text is not selectable. |
| Designhill | (generator page URL not confirmed) | Conflicting (one review: no sign-up; another: sign up first) | 8 (one review) | not established | not established | Reviews praise social icons and CTA buttons. |
| Signature.email | https://signature.email/ | not established | 6 free (one review) | Design editor, HTML output | Third-party: "Free forever" plan limited to 10 fields and 2 images; paid from US$19 or $16.58/month (conflict); a reviewer mentions one-off pricing | |
| si.gnatu.re | https://si.gnatu.re/ | not established | not established | HTML signature | Help centre: "create any number of HTML email signatures for free", voluntary one-off contribution; after 30 days you can no longer go back and edit. Reviews mention US$5 to keep editing and US$35 for 10. | |
| htmlsig | https://htmlsig.com/ | not established | not established | HTML signature | Pricing page: Starter $8.00/month or $80/year with 3 signatures. Free terms not established. | |
| Gimmio | https://gimm.io/ | not established | "premium templates" | HTML signature | Paid, roughly $2 to $4 per signature per month (sources conflict); free trial; a free version is disputed | Icons on img1.gimm.io (section 3). |
| MySignature | https://mysignature.io/ | **Yes** ("you need an account to save, copy, and manage") | not established | Copy after sign-up | Support article: 1 free signature, a MySignature branding line, "branded links and a redirect to the MySignature website"; paid $2.40 to $4/month (conflict) | The redirect means links in a free signature pass through the vendor. |
| WiseStamp | https://www.wisestamp.com/email-signature-generator | **Yes**; one source says it does not give a signature to copy and paste (extension-based) | Review: 2 free, 12 paid | Installed through account/extension | Help centre: free plan = one signature, one user, WiseStamp branding, restricted design; branding removed on paid plans. Price conflicting ($5.80 to $8/month). | Tracking pixel measured in section 3. |
| Newoldstamp | https://newoldstamp.com/editor/ | not established | not established | HTML signature | Listings: $6 to $11/month tiers (page last updated 2021) | |
| Adobe Express | https://www.adobe.com/express/create/signature/email | Adobe account (inferred) | image templates | **An image**; the "free email signature generator" page points to a third-party "Digital Signature" add-on that draws or types a signature and downloads PNG | Free tier | No HTML export found in the summaries. |
| Zoho | https://www.zoho.com/toolkit/email-signature-generator.html | not established | 4 | Copy into the composer, or copy as HTML | Free, unlimited | Fields: name, title, contact details, photo, logo, social handles. |
| Bybrand | https://www.bybrand.io/ | Yes | not established | HTML editor, integrations | No real free plan: base plan $8/month for up to 10 signatures, $0.80 per extra signature, 14-day trial | |
| Wix | none found | | | | | Only a 2019 blog post; no Wix generator surfaced. |
| Signature Hound | https://signaturehound.com/ | not established | 9 base + custom (one review) | HTML signature | Pricing page headline "Now completely free"; older listings show $4 to $10/month | |
| Exclaimer (free tool) | https://exclaimer.com/email-signature-generator | No | 4 (one review: Modern, Personable, Classic, a Gmail one without logo/banner/social) | Copy for Gmail and Outlook | Free; lead magnet for the enterprise product | Social icons by username (URL filled in automatically); legal disclaimer field. |
| Proton | https://proton.me/mail/email-signature-generator | No | "customizable templates" | Copy or download | Free | |
| Maileroo | https://maileroo.com/tools/free-email-signature-generator | No | 16 | Copy into Gmail, Outlook, Apple Mail | Free; its own blog says no "powered by" watermark | Whether uploads are hosted: not established. |
| Network Solutions | https://www.networksolutions.com/tools/email-signature | No | "pick a style" | Copy | Free | |
| Elfsight | https://elfsight.com/tools/email-signature-generator/ | No ("it's all made in your browser") | not established | not established | Free | |
| Geekflare | https://geekflare.com/tools/email-signature-generator/ | not established | not established | "Download HTML" file | Free | |
| systeme.io | https://systeme.io/free-tools/email-signature-generator/ | not established | not established | "Copy as rich text" + copy HTML | Free | |
| WPBeginner | https://www.wpbeginner.com/tools/email-signature-generator/ | not established | not established | Rich text and HTML | Free | |
| Linktree | https://linktr.ee/tools/email-signature-generator | No | not established | Copy | Free | |
| Designmodo | https://designmodo.com/tools/email-signature-generator/ | No | "pick a template" | Copy or download | Free | |
| Textmagic | https://freetools.textmagic.com/email-signature-generator | not established | | | Free | Appears in results; no details. |
| Hunter, lemlist, Woodpecker, Mailtrack | | | | | | **No signature generator from these four surfaced in search.** lemlist has a free "email size checker" that checks text only. |

Also ranking for the target phrases (seen in result lists, not examined): template.net "AI email signature
generator", quillbot.com email signature templates, famewall.io, acumbamail.com, maestrolabs.com, signnow.com,
arcade.pirillo.com/signoff.html, clean.email round-ups, capital.edu and lsco.edu staff generators.

Size-related tools that exist (**search-summary**): Sequenzy "Email Size Checker" (HTML size, image count, Gmail
clipping risk at 102 KB) and "Email Signature Size Guide" (pixel dimensions; warns that base64 images inflate
the body by about a third); signatureforemail.com mobile/desktop preview with checks (fixed widths over 400 px,
text under 8 px, inline styles); Selzy and lemlist email size calculators. **No dedicated "optimize my existing
signature" tool surfaced.**

---

## 6. Feature matrix

Y = yes, N = no, ? = not established. Rows 1 to 8 are measured; mysigmail is read-in-code; the rest are search summaries.

| Tool | No account | Templates | Photo/logo | Where images live | Social icons | Colour / font | CTA / banner | Disclaimer | Copy rendered | Copy HTML | Download file | Install guides | Branding forced | Size shown | Optimizes | Mobile OK |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| clarkemedia | Y | 1 | URL or upload | user URL, or base64 in the HTML | 9 + 2 custom, icons8 hotlink | 1 colour, 13 fonts, 4 sizes | up to 3 buttons / N | Y, editable | Y | Y | N (settings JSON only) | New Outlook, Classic Outlook, Outlook Mac, Gmail, Apple Mail | N | N | N | Y |
| mailsig | Y | 3 | URL only | user URL | 4, text links | 1 colour | N | N | Y (inflates 2.15x) | Y | N | Gmail, Outlook new/web, Outlook classic, Apple Mail | N | N | N | Y |
| bradmca | Y | 1 | URL only | user URL | LinkedIn only, Wikimedia hotlink | N | N | N | Y | N | N | Gmail, macOS Mail, iOS Mail | N | N | N | Y |
| tawanda | Y | 10 | URL, Drive link or upload | user URL, or base64 | 5, text glyphs (no images) | 8 presets + custom | N | N | N | Y | Y (.html) | N | N | N | N | Y |
| sigmaker | Y | 1 | URL or Gravatar | user URL / gravatar.com | N | link colour | N | N | Y | Y | N | N | N | N | N | Y |
| al3xsus | Y | 1 | fixed | tool origin + logo sites | fixed 4, hotlinked | N | N | N | Y | N | N | N | N | N | N | Y |
| MailCraft Studio | Y | 13 | URL or upload with crop, DPI, compression | user URL, or base64 (compressed) | 21 slots, 5 styles, own Vercel CDN | 9 colours, fonts, spacing | Y / Y (+ banner designer) | Y | Y | Y | Y (.html, PNG, .mailsignature, .htm, ZIP) | Gmail, Apple, iOS, Outlook + admin scripts | N | **Y (vs 102 KB)** | compresses its own uploads only | Y |
| EmailForge | Y | 6 | upload only | base64 (unchanged) | 8, SVG data URIs | 10 presets + custom, 6 fonts | Calendly link | N | Y ("Gmail") | Y (+ "Outlook" variant) | N | Gmail, Outlook, Apple Mail previews | N | N | N | Y |
| mysigmail (OSS) | Y | 9 | upload to S3 with crop | S3 / hosted CDN | 44, own PNGs under 1 KB | fonts, sizes | CTA, banner, app badges, video link | 5 presets | Y | Y | JSON | ? | component exists | **warning over 10,000 chars** | N | ? |
| HubSpot | conflicting | 12 or 6 | URL (upload hosted in a newer sample) | HubSpot CDN | up to 4 links | Y | CTA | ? | Y | Y | ? | Gmail, Outlook, Apple Mail, Yahoo, HubSpot | "Create Your Own Free Signature" link seen | N | N | N (desktop-only per its FAQ) |
| CodeTwo | Y | many | Y | vendor folder hotlinks seen | Y | Y | banner | ? | Y | Y | ? | per chosen platform | ? | N | N | ? |
| WiseStamp | N | 2 free / 12 paid | Y | vendor CDN | 36 (one review) | Y | Y | Y | N (extension/account) | ? | ? | ? | Y on free | N | N | ? |
| MySignature | N | ? | Y | vendor CDN | Y | Y | Y | ? | after sign-up | ? | ? | ? | Y on free + redirected links | N | N | ? |
| Canva / Adobe Express | N (inferred) | many | n/a | image you upload yourself | drawn into the image | full design tool | n/a | n/a | image only | N | PNG/JPG | N | N | N | N | Y |
| Zoho | ? | 4 | Y | ? | Y | ? | ? | ? | Y | Y | ? | ? | ? | N | N | ? |
| Exclaimer free | Y | 4 | ? | ? | by username | ? | ? | Y | Y | ? | ? | Gmail, Outlook | ? | N | N | ? |
| Maileroo | Y | 16 | logo | ? | Y | Y | ? | ? | Y | Y | ? | Gmail, Outlook, Apple Mail | N (own claim) | N | N | ? |

---

## 7. Table stakes: what every good generator has, so ours must too

1. **No account, no email gate, nothing uploaded** to get the signature. Every tool driven works this way, and the newer ones say so in the headline. (measured)
2. **Live preview** that updates on every keystroke, ideally inside a fake compose window (mailsig, EmailForge, MailCraft). (measured)
3. **Core fields**: name, job title, company, phone, email, website; address; photo or logo; social links. **Empty fields disappear from the output.** (measured in all 8)
4. **Several layouts**: 3 is the floor (mailsig), 9 to 16 is normal (mysigmail 9, tawanda 10, MailCraft 13, Maileroo 16, HubSpot 12 claimed). (measured / search-summary)
5. **Accent colour** and a **web-safe font list** (clarkemedia's 13 is the widest seen). (measured)
6. **Social icons** for at least LinkedIn, X, Facebook, Instagram, YouTube, GitHub, WhatsApp, TikTok; 9 to 44 networks seen. (measured / read-in-code)
7. **Two copy buttons**: "Copy signature" (rendered, for pasting into Gmail/Outlook settings) and "Copy HTML" (source). (measured in 5 of 8)
8. **Install guides** for Gmail, new Outlook / Outlook on the web, classic Outlook, Outlook for Mac, Apple Mail. (measured: clarkemedia has all five)
9. **Table layout with inline styles**, `cellpadding="0" cellspacing="0" border="0"`, explicit `width` and `height` on images, `alt` text, `tel:` and `mailto:` links. (measured)
10. **No branding line, no tracking pixel** in the free output, and say so. mailsig and Maileroo sell on exactly this. (measured / search-summary)
11. **Disclaimer** toggle with editable text, and at least one **CTA button**. (measured: clarkemedia, MailCraft, mysigmail)
12. **Remembers the form** in the browser, with a clear off switch (clarkemedia), and **works at phone width**. (measured)

---

## 8. Nobody does this well: gaps we can fill

1. **A true size meter.** Nobody shows: HTML bytes, the same after the mail client re-encodes it, bytes of each
   image (remote or embedded), total per sent message, and totals per mailbox per year. The only meter found
   (MailCraft) compares HTML bytes with Gmail's 102 KB message-clipping line and passes a 27 KB signature;
   mysigmail only says "too large" past 10,000 characters. (measured / read-in-code)
2. **Optimizing an existing signature.** No tool accepts pasted HTML or an uploaded `.htm`. The real samples show
   what a pass could remove without changing the look: class attributes (HubSpot: 650 to 1,271 B, 11 to 22%),
   comments and style blocks (Gimmio: 4.8 KB of 16.5 KB), indentation (bradmca 33%, a WiseStamp sample 9.5 KB),
   repeated `font-family` (14 times in clarkemedia), full-document wrappers, `rgb()` colours, selection-copy bloat
   (2.15x). (measured)
3. **Safe image handling on upload.** Three of four upload-capable tools embed the raw file as base64 (a 313 KB
   photo becomes a 420 KB signature that is re-sent with every email). Only MailCraft resizes and recompresses,
   and it still embeds. Nobody offers "resize to the displayed size at 2x, compress, **host it**, and show the
   bytes before and after". Link To Card already has image hosting on R2, which is the missing half. (measured)
4. **Self-contained, reliable icons.** Free tools hotlink icons from places they do not control (icons8,
   Wikimedia, freepnglogos.com, seeklogo.com); commercial tools serve them from their own CDN, which is also a
   tracking point (WiseStamp adds a real pixel). Icon sources are 2x to 4x larger than displayed (96 px for a
   24 px slot at Gimmio). Small is possible: mysigmail's icons are 225 to 988 bytes. Zero-image text icons
   (tawanda) are an option nobody labels as "the lightest". (measured)
5. **Honest per-client output.** One HTML for all clients is the norm. EmailForge's "Outlook" button and
   CodeTwo's "pick your platform first" are the only attempts. Style blocks and dark-mode classes (MailCraft) and
   SVG data URIs (EmailForge) are shipped although major clients drop them. (measured; client behaviour inferred)
6. **Missing `height` attributes and alt text** are normal in commercial output (HubSpot 0 of 4, CodeTwo 0 of 7). A linter that fixes them is new. (measured)
7. **Clean demo data.** clarkemedia, tawanda and MailCraft open with the author's own personal details in the form. (measured)
8. **Plain-text version.** Only EmailForge exports one; only clarkemedia and mysigmail put a `text/plain` flavour on the clipboard. (measured / read-in-code)
9. **No lock-in and no decay.** Free commercial tiers come with one signature, a branding line, redirected links (MySignature), a tracking pixel (WiseStamp), an edit window that closes after 30 days (si.gnatu.re), or image-only output (Canva, Adobe). (search-summary, pixel measured)
10. **Phone use.** HubSpot's own FAQ calls its generator desktop-only. All 8 small tools fit a phone, but none lets you finish the install on a phone. (search-summary / measured)

---

## 9. Best ideas worth copying, and who has them

| Idea | Tool | Evidence |
|---|---|---|
| Clipboard write of our own string as `text/html` + `text/plain` (no computed-style bloat) | clarkemedia, mysigmail | measured / read-in-code |
| Header size badge that is always visible, plus an audit dialog with named PASS/FAIL checks and "Copy Audit Report" | MailCraft Studio | measured |
| Warning with a plain sentence when the HTML passes 10,000 characters | mysigmail | read-in-code |
| Upload pipeline: crop/zoom, shape, 1x/2x/3x/4x, compression presets that state the expected KB | MailCraft Studio | measured |
| Pick the mail client first, then give output and steps for that client; "Outlook" copy adds `<!--[if mso]>...<o:AllowPNG/>` and a Calibri wrapper | CodeTwo, EmailForge | search-summary / measured |
| Classic Outlook guide that edits the `.htm` in `%appdata%\Microsoft\Signatures` | clarkemedia | measured |
| Downloads for Apple Mail `.mailsignature`, Outlook `.htm`, Thunderbird; admin scripts for Google Workspace (Apps Script, `sendAs`) and Microsoft 365 (`Set-MailboxMessageConfiguration`) | MailCraft Studio | read-in-code |
| CSV of staff to a ZIP of signatures, all in the browser | MailCraft Studio | read-in-code |
| Preview inside a fake compose window; client chrome switcher; compose vs inbox snippet; light and dark | mailsig, EmailForge, MailCraft, clarkemedia | measured |
| "Clean output promise" wording next to the copy buttons | mailsig | measured |
| Export / import settings as a small JSON file; "Save my details in this browser" checkbox with a privacy sentence | clarkemedia | measured |
| Google Drive share link auto-converted to a direct image URL | tawanda | read-in-code |
| Zero-image social icons (letters in coloured circles) as the lightest option | tawanda | measured |
| Plain-text export | EmailForge | measured |
| Named profiles for several signatures | EmailForge, mysigmail | measured / read-in-code |
| Typed custom fields (text, email, phone, link) and drag to reorder; block reorder | mysigmail, MailCraft | read-in-code / measured |
| Add-ons: app-store badges, video-meeting link, booking link, QR vCard, disclaimer presets (Confidentiality, Data protection, Ecommerce, GDPR, HIPAA) | mysigmail, MailCraft | read-in-code / measured |
| Up to 3 CTA buttons with per-button colour; logo width slider | clarkemedia | measured |
| Social links by username only | Exclaimer | search-summary |
| Gravatar as a fallback photo (but it sends an email hash out; make it opt-in) | Sigmaker | measured |
| One-time price instead of a subscription, stated on the page | mailsig, si.gnatu.re | measured / search-summary |

---

## 10. Gaps (not established)

- No live commercial generator could be opened or driven: all hosts blocked by the session's network policy. Everything in section 5 is search-summary and several items conflict (HubSpot account gate and template count; Designhill; prices for WiseStamp, MySignature, Gimmio, Signature.email, Newoldstamp).
- No remote image could be fetched, so byte sizes of icons on icons8, HubSpot, WiseStamp, CodeTwo, Gimmio, MySignature and Vercel are unknown. Only icon files inside two repos were measured.
- mysigmail, inkly, egnature and other source-only apps could not be built (permission system refused running third-party builds), so their output HTML was not captured.
- Real-world vendor samples (section 3) are of unknown generation date and some were hand-edited; one HubSpot sample is from a repo last committed 2026-12-07.
- The 10,000-character figure comes from mysigmail's code and general knowledge, not from a test in Gmail here.
- How Gmail, Outlook and Apple Mail rewrite pasted HTML (and so the stored size) was not tested.
- Hunter, lemlist, Woodpecker, Mailtrack: no signature generator found; Wix: none found; Mailmeteor, Zoho, Proton, Elfsight, Geekflare, systeme.io, WPBeginner, Linktree, Designmodo, Textmagic, Network Solutions: existence and a few claims only.
- tawanda: image-by-URL output not captured (URL applied on blur and unreachable here).
- EmailForge ran without its Tailwind CDN stylesheet; behaviour measured, looks not judged.
