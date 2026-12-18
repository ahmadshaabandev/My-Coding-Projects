# Email signature size: bytes, storage cost, and how to shrink a signature

Research notes for the Link To Card signature tool. Written 2026-12-15.
Angle: how big signatures are, what that costs in mailbox storage, how far "optimising the size reduces cloud storage" is true, and how to measure and shrink a signature in the browser.

## 0. How to read these notes

Every fact carries one of these labels:

- **opened**: I loaded the page and read the text myself.
- **measured**: I ran it here and measured the bytes. Scripts and data paths are in section 10.
- **read-in-code**: I read it in a cloned repository (data file or source).
- **search-summary**: I only saw a search engine's summary of the page. The page itself would not open. Treat as unverified.
- **inferred**: my reasoning from the facts above, or general knowledge I could not verify today.

Network limits in this session: only `learn.microsoft.com`, GitHub and the npm registry opened. These hosts were refused by the network policy, so everything from them is search-summary at best: `techcommunity.microsoft.com`, `web.archive.org`, `support.google.com`, `exclaimer.com`, `mail-signatures.com`, `www.theregister.com`, `practical365.com`, `www.itprotoday.com`, `dalebasler.com`, `kylefhartzenberg.com`, `www.scribe-mail.com`, `suped.com`.

The word "memory" in the owner's request means storage bytes (the size of the signature inside each email and in mailboxes), not RAM. The product should say "size" and "mailbox storage".

## The short answer

1. **True and provable:** a signature with embedded images adds a fixed number of bytes to every email that carries it, and that number can be computed exactly for the email as it travels (section 7). Those bytes count against the mailbox quota of the sender (Sent folder) and of every recipient who keeps the email.
2. **True and provable:** most of the weight is images, and resizing them to the size they are shown at removes almost all of it. In my test a 2.1 MB pasted photo became 2.5 KB at 120 px (section 8a).
3. **True only for some users:** if the images are linked from a web server (Gmail's normal way), the emails carry only a URL. Optimising such images saves download bytes for the reader, but it does **not** reduce mailbox storage at all.
4. **Not provable:** how many bytes the provider physically stores. Exchange keeps one copy per mailbox (no single-instance storage since 2010) and at least three database copies of every mailbox database; Google publishes nothing about de-duplication. The meter must report "bytes added to each email" and "bytes counted in mailboxes", and label any storage-per-year figure as an estimate.
5. **No CO2 claim is defensible.** No reliable per-KB or per-GB figure for email storage exists (section 5).

## 1. How a signature is stored and sent

### 1.1 The parts of a message

- A normal rich email is `multipart/alternative` with a `text/plain` part and a `text/html` part. The signature is simply part of both bodies. (inferred; standard MIME structure, and it matches all 37 real Outlook messages I parsed in section 8d.)
- Images are attached in one of three ways:
  1. **Linked**: `<img src="https://...">`. The email carries only the address (about 85 bytes per image in my test, section 8c). The image bytes live on a web server.
  2. **Embedded as inline attachment (CID)**: the HTML says `<img src="cid:image001.png@01DC...">` and the image travels as its own MIME part, base64 encoded, inside a `multipart/related` wrapper. It is carried in **every** message.
  3. **Embedded as a base64 `data:` URI** inside the HTML itself.
- Base64 makes binary data about a third bigger. Microsoft's own wording: "Base64 encoding increases the size of the message by approximately 33%", and "the size increase caused by Base64 encoding could be greater than 33%". (opened: https://learn.microsoft.com/en-us/exchange/architecture/client-access/client-message-size-limits)
- The exact figure as MIME carries it (76-character lines, CRLF line ends) is **+36.85%**, plus the part's headers. For a 40,000-byte image: 54,740 bytes of base64 text, 55,026 bytes with headers and boundary (**+37.56%**). (measured, section 8c)
- On 44 distinct real embedded images of 2 KB or more, taken from real Outlook messages, the MIME part was 1.354 to 1.493 times the image file, median **1.38**. (measured, section 8d)

### 1.2 Which clients embed and which link

| Client | What happens to a picture in the signature | Label |
|---|---|---|
| Outlook classic for Windows | A picture inserted from a file is saved beside the signature (`<name>_files/image001.png`) and sent as an inline CID attachment in every message. In 7 real Outlook signature files, 5 referenced local image files (22 references), 1 used `https://` URLs, 1 had no image. | The file references are measured (section 8d). That Outlook then attaches them is inferred; it is consistent with the 117 `cid:` image references in the 37 real Outlook messages. |
| Outlook classic, pictures that are linked by URL | Registry value `Send Pictures With Document` under `HKCU\Software\Microsoft\Office\<version>\Outlook\Options\Mail`. Missing value means 0 in Outlook 2013 and 2016 (linked pictures stay linked) and 1 in Outlook 2007 and 2010 (linked pictures are fetched and embedded). | search-summary of Microsoft KB 2779191 (https://support.microsoft.com/en-us/kb/2779191), repeated in several Microsoft Q&A answers |
| Outlook on the web and new Outlook | "Outlook on the web treats signature images as inline images". A pasted signature can produce the error "This draft is larger than the maximum allowed length and it can't be sent or saved correctly. To fix this, try moving embedded images to attachments." | opened, but these are community answers on Microsoft Q&A, not product documentation: https://learn.microsoft.com/en-us/answers/questions/5953618/to-send-your-files-or-images-remove-large-inline-i and https://learn.microsoft.com/en-us/answers/questions/5493918/new-signature-is-not-working-due-to-images |
| Apple Mail | Dragging or pasting an image into the signature editor embeds it, so it goes out as an attachment on every message. A hosted image needs a hand-made HTML signature. | search-summary (Apple community threads, for example https://discussions.apple.com/thread/254552833, and vendor blogs). I found no Apple documentation. |
| Gmail (web) | An image is added "from Drive, from their computer, or from a Web address (URL)". The signature HTML then points at a URL. Gmail does not display base64 `data:` images at all. | first sentence search-summary of Google help (https://support.google.com/a/answer/176652); the `data:` point is read-in-code (caniemail data, section 6.2). That Gmail's uploaded signature image is hosted and linked, not attached, is **inferred**: I did not capture a Gmail message. |
| Exchange Online transport-rule disclaimer | "Disclaimer text can include HTML tags and inline cascading style sheet (CSS) tags. You can add images using the IMG tag." Microsoft's example uses `<img alt='Contoso logo' src='http://www.contoso.com/images/logo.gif'>`, a link. | opened: https://learn.microsoft.com/en-us/exchange/security-and-compliance/mail-flow-rules/disclaimers-signatures-footers-or-headers (updated 2026-12-09) |
| Server-side signature products (Exclaimer, CodeTwo, others) | Both modes exist and vendors disagree: CodeTwo says embedded images "perform better for most common email signature scenarios"; Exclaimer favours hosted images where Outlook is involved; Opensense recommends inline for Microsoft 365. | search-summary. Vendor opinion. |

Consequence for the product: **ask or detect how the images are attached before saying anything about storage.** For a linked signature the per-email cost is the HTML only.

### 1.3 Do servers store one copy or many?

**Exchange (on-premises).** Single-instance storage was removed in Exchange 2010.

- "Attachments are stored per mailbox. Single Instance Storage disappeared in Exchange 2010", and from a Microsoft-vendor moderator: "the single instance storage was removed from exchange 2010. For example, If a user send a 10MB file to 10 mailboxes. Exchange would keep 10 copies of the message." (opened: https://learn.microsoft.com/en-us/answers/questions/779721/exchange-2013-2016-2019-attachments-consult, March 2022. Community Q&A, not product documentation.)
- A Microsoft employee blog titled "No more single Instance in Exchange 2010.. WHAT???!!?" links to the Exchange Team post. (opened: https://learn.microsoft.com/en-us/archive/blogs/ferris/no-more-single-instance-in-exchange-2010-what. The page holds only the title and the link.)
- The primary source is the Exchange Team blog post "Dude, Where's My Single Instance?", 22 February 2010: "In Exchange Server 2010, there is no more single instance storage (SIS)", tied to the move "from a per-database table structure to a per-mailbox table structure". The post gives an example in which one attachment is stored five times in a database, taking 150 MB, and is not compressed. A second Exchange Team post, "Top 10 Exchange Storage Myths" (29 March 2010), says Exchange 2010 provides "20% database compression for HTML/Plain Text Messages". So message text is compressed at rest and attachments are not. (search-summary: https://techcommunity.microsoft.com/blog/exchange/dude-wheres-my-single-instance/595267 and https://techcommunity.microsoft.com/blog/exchange/top-10-exchange-storage-myths/594493. Host blocked here. **Not opened.**)
- The Exchange 2010 "core store" documentation I opened describes the schema change but does not mention single-instance storage. (opened: https://learn.microsoft.com/en-us/previous-versions/office/exchange-server-2010/bb125040(v=exchg.141))

**Exchange Online.** I found no Microsoft statement that Exchange Online de-duplicates attachments across mailboxes or messages. What is documented:

- Quotas are per mailbox, so each mailbox's copy counts against that mailbox. (opened, limits page below)
- "every mailbox database has at least three copies that are distributed across multiple datacenters", most commonly "three database copies in three datacenters". (opened: https://learn.microsoft.com/en-us/compliance/assurance/assurance-exchange-data-resiliency) So the physical bytes are a multiple of the logical bytes, and the user never sees that.
- Whether today's Exchange Online store differs from Exchange Server in this respect: **unknown**.

**Gmail and Google Workspace.** Google says Gmail messages and attachments, including Spam and Trash, count toward storage. (search-summary: https://support.google.com/googleone/answer/9312312) I found **no public statement** on whether Google stores identical attachments once. The search engine's summary says the same: "none of the results mention deduplication". **Unknown.**

**What the product may say:** "Each copy counts against that mailbox's storage allowance." It must not say how many bytes the provider physically keeps.

**One more unknown that affects any stored-bytes figure:** the wire size is base64, but a server may store the decoded binary. Exchange converts mail to its own format and the stored attachment is not necessarily 37% bigger than the file. One Microsoft Q&A moderator computes stored space as file size times 1.33 times recipients (opened: https://learn.microsoft.com/en-us/answers/questions/1625008/real-space-occupation-of-an-email-in-an-on-premise), but I found no product documentation that confirms the 1.33 for stored bytes. Gmail's API only exposes `sizeEstimate`: "Estimated size in bytes of the message." (read-in-code: `gmail/v1/gmail-api.json` in googleapis/google-api-go-client, commit 630c9a7, 2026-12-14). So: **wire bytes are exact; stored bytes lie somewhere between the raw file size and the wire size, and that is an estimate.**

## 2. What makes real signatures heavy

### 2.1 Images that were never resized

- In my test a 1200x1200 photo-like PNG is 2,136,458 bytes. Shown at 120 px it needs 2,549 bytes as JPEG. The pasted original is **838 times** bigger than needed. (measured, section 8a)
- A flat 600x200 logo PNG is 27,868 bytes; at 240x80 (2x for a 120 px wide slot) and 256 colours it is 3,754 bytes. (measured)
- Real embedded images in 37 real Outlook messages: 70 distinct images, median 3,365 bytes, 75th percentile 10,858, largest 92,459. Ten of the 70 were 20 KB or more, one was over 50 KB, none over 100 KB. Per message the embedded images totalled 10,745 bytes at the median, 30,416 at the 75th percentile and 217,505 at the maximum. (measured, section 8d; a convenience sample, see its caveats)
- Documented user cases: a 94 KB signature image in a thread about "To send your files or images, remove large inline images or attachments from this message thread" (opened: Microsoft Q&A 5953618, July 2026); the Outlook on the web "draft is larger than the maximum allowed length" error after pasting a signature with images (opened: Microsoft Q&A 5493918, July 2025).
- An IT writer describes a thread whose text was under 1 KB but whose chain reached over 5 MB because every reply carried another copy of the signature image. (search-summary: https://dalebasler.com/2024/11/stop-using-image-based-email-signatures/. Anecdote, not opened.)

### 2.2 Several small images, each with its own overhead

- Every embedded image is its own MIME part with its own headers. On 67 distinct real inline images the headers were 129 to 963 bytes, median **330 bytes**. (measured, section 8d)
- Four flat social icons at 64x64: 2,840 + 1,724 + 2,439 + 2,048 = 9,051 bytes of files, about 13.6 KB on the wire. At 32x32: 4,493 bytes of files. (measured, section 8a)
- For a 1.5 KB icon the overhead is about 57%, not 37% (section 8c table).

### 2.3 Animated GIFs and banners

- A 320x100 banner GIF with 24 frames that I generated is 171,232 bytes. Twelve frames: 86,910. Six frames: 43,915. First frame only as a 64-colour PNG: about 2 KB. (measured, section 8a)
- Outlook classic for Windows 2007 to 2016 shows only the first frame of an animated GIF anyway; Outlook 2019 with a Microsoft 365 account plays it three times and stops. (read-in-code: caniemail `image-gif.md`)

### 2.4 Word and Outlook HTML

There are two different things here and they must not be mixed up.

**(i) The signature file Outlook keeps on disk** (`%APPDATA%\Microsoft\Signatures\<name>.htm`) is full Word HTML. I measured 7 real ones from public GitHub repositories (all `Generator: Microsoft Word 15` except one without the tag):

| File | Total bytes | `<w:LatentStyles>` block | All conditional comments | Visible text |
|---|---|---|---|---|
| w1 | 47,407 | 33,419 | 38,017 | 112 |
| w2 | 45,589 | 33,419 | 35,752 | 1,117 |
| w3 | 72,582 | 51,368 | 54,482 | 150 |
| w4 | 44,861 | 33,996 | 37,695 | 190 |
| w5 | 43,761 | 33,419 | 35,439 | 181 |
| w6 | 49,184 | 33,419 | 36,804 | 167 |
| w7 | 45,373 | 33,996 | 36,650 | 158 |

So a Word-made signature file is **43.8 KB to 72.6 KB for 112 to 1,117 bytes of visible text**, and 75% to 84% of the file is conditional comments, almost all of it one XML block listing 376 `w:LsdException` style entries that no mail client displays. (measured)

**(ii) The HTML Outlook actually sends** is Word "filtered" HTML (`<meta name=Generator content="Microsoft Word 15 (filtered medium)">`). It has no `LatentStyles` block. On 37 distinct real Outlook-composed messages:

- everything before `<body>` (namespaces, font definitions, style definitions, shape defaults): 923 to 7,627 bytes, median **1,987 bytes**;
- the HTML part was 2.7 to 110 times the visible text, median **7 times**;
- HTML part size: median 14,173 bytes (the messages include replies and threads). (measured, section 8d)

Older Microsoft measurement of the same effect: a Microsoft Exchange team member measured a tiny formatted message with Word as editor at "None=11KB, Medium=8KB, High=6KB" total message size depending on Word's HTML filtering setting, and described "Word's tendency to generate a lot of HTML markup for even simple HTML mails". (opened: https://learn.microsoft.com/en-us/archive/blogs/kclemson/remove-extraneous-html-cruft-when-using-word-as-your-editor, 2003. Old, and the author calls the test "very unscientific".)

I found **no current published measurement** of "how many KB Outlook adds". The numbers above are mine.

### 2.5 Base64 data URIs, tracking markup, disclaimers

- Data URIs: 33.5% bigger than the file before the HTML part is encoded, 38.9% inside a quoted-printable HTML part, 82.7% if the client base64-encodes the HTML part (the image is then base64 twice). (measured, section 8c) And Gmail and Outlook classic 2007 to 2016 do not display them. (read-in-code, section 6.2)
- Tracking: each tracked link "can add hundreds of characters because of its tracking parameters". (search-summary: HubSpot knowledge base, https://knowledge.hubspot.com/marketing-email/review-and-decrease-the-size-of-marketing-emails)
- Disclaimers: one of the 7 real signature files carried a legal disclaimer; its visible text was 1,117 bytes against 112 to 190 bytes for the others. (measured) A disclaimer repeats in every reply of a thread unless a rule prevents it; Microsoft's own guidance is "To avoid multiple disclaimers in an email conversation, add an exception that looks for unique text in your disclaimer." (opened: disclaimers page above)

### 2.6 Published measurements of typical signature size

I found **none** that is independent and rigorous. The search engine's own conclusion: "I didn't find a rigorous, independent study that measures mailbox growth from email signature images." What exists is vendor copy ("a hosted-image signature adds only its HTML to each message, typically a few kilobytes", search-summary of scribe-mail.com) and anecdotes. Do not quote a "typical signature size" as a statistic. Use the meter's own measurement of the user's signature.

## 3. Knock-on effects that are documented

### 3.1 Mailbox quotas

Exchange Online, from the service description (opened: https://learn.microsoft.com/en-us/office365/servicedescriptions/exchange-online-service-description/exchange-online-limits, page metadata `updated_at: 2026-11-23`):

| Plan | User mailbox |
|---|---|
| Microsoft 365 Business Basic and Standard | 100 GB |
| Microsoft 365 Business Premium | 100 GB |
| Microsoft 365 Enterprise E3/E5 | 100 GB |
| Office 365 Enterprise E1 | 50 GB |
| Office 365 Enterprise E3/E5 | 100 GB |
| Office 365 Enterprise F3 | 2 GB |
| Exchange Online Plan 1 | 50 GB |
| Exchange Online Plan 2 | 100 GB |
| Exchange Online Kiosk | 2 GB |
| Shared mailbox without a licence | 50 GB |

- At the limit: "Prohibit Send/Receive: Exchange Online rejects any incoming mail when the mailbox size limit is reached". For a 50 GB mailbox the warning is at 49 GB and sending stops at 49.5 GB. (opened, same page)
- Message size: "The default maximum message size for Microsoft mailboxes is 35 MB for sending and 36 MB for receiving", and messages leaving Microsoft datacenters "are subject to an additional 33% translation encoding increase". (opened, same page)
- Note: I remember Business Basic and Standard at 50 GB in earlier years (inferred, from memory, not checked). The live page read today says 100 GB. Re-check before printing a number in the product.

Google Workspace (search-summary of https://workspace.google.com/pricing and https://knowledge.workspace.google.com/admin/getting-started/editions/business-editions; **not opened**, host blocked): Business Starter 30 GB pooled storage per user, Business Standard 2 TB, Business Plus 5 TB, shared across Gmail, Drive and Photos.

Scale check (measured arithmetic, section 8e): a common embedded signature (59.0 KB on the wire) sent 30 times a working day fills **0.78% of a 50 GB mailbox per year**. Only the unresized-photo case (2.85 MiB per email) is a real quota problem: about 19.2 GiB a year, 38% of a 50 GB mailbox. So the honest framing is: for most people this is tidiness and politeness to recipients; for people with a pasted photo or large logo, and for 2 GB frontline mailboxes, it is a real storage issue.

### 3.2 Gmail clipping and the Gmail signature limit

- Gmail hides the rest of a message behind "View entire message" when the HTML exceeds about 102 KB. Only the HTML counts, not image files. (search-summary: Zoho, HubSpot, ActiveCampaign, Upland and Litmus help pages. **I found no Google page that states the number.** Say "about 102 KB, as reported by email vendors".)
- A Word-made signature repeated in a long thread works toward that limit. One real Outlook thread in my sample had 100,211 bytes of HTML. (measured)
- A Gmail signature can hold up to 10,000 characters. (search-summary of Google help: https://support.google.com/mail/answer/8395 and https://support.google.com/a/answer/176652.) Vendors say the count is of the HTML code, not of the visible text. (search-summary: Exclaimer, WiseStamp)
- The 7 real Word signature files (43.8 KB to 72.6 KB) are four to seven times over that as source code. (measured sizes; the comparison is inferred)

### 3.3 Deliverability and spam filters

What reputable sources say, all search-summary:

- Email on Acid tested text-to-image ratio and found that with 500 characters or more of text the ratio did not affect deliverability. (https://www.emailonacid.com/blog/does_text_to_image_ratio_affect_deliverability/)
- Spam Resource (Al Iverson): big image-heavy emails generally do not cause deliverability problems. (https://www.spamresource.com/2022/07/do-image-only-emails-harm-deliverability.html)
- SpamAssassin has HTML image-ratio rules that may matter with smaller receivers. (Suped quoting an Email Geeks participant)
- Signature vendors claim that message weight is "a contributing factor spam filters weigh alongside sender reputation, not an automatic flag".

I found **no measurement** linking signature size to inbox placement. The product must make **no deliverability claim**.

### 3.4 Images shown as attachments, paperclip icons, repeated images in threads

- Whether an embedded picture shows as an attachment "usually depends on the receiving client and not the sending client". (search-summary: msoutlook.info)
- Apple Mail recipients and senders report signature images arriving as attachments. (search-summary: Apple community threads)
- Microsoft Q&A threads report Outlook for Mac adding signature icons as attachments and a logo arriving as `winmail.dat`. (search-summary of learn.microsoft.com Q&A 5747150 and 5731006)
- Repetition in threads: in my real sample one message carried 11 embedded images, and one message carried the **same image bytes four times** (3 duplicate copies, 16,503 wasted bytes). So at least one client does not de-duplicate identical inline images inside one message. (measured, 1 of 37 messages) How every client treats inline images when replying is **not established**; treat thread growth as a worst case, not a rule.
- Outlook re-compresses pictures in a signature on send, to 96 dpi according to one support site and 220 ppi according to another. (search-summary: Xink, Exclaimer, Slipstick. Conflicting. Not established.) This matters to us: an image we optimise may be re-encoded by Outlook classic, so the bytes Outlook sends may differ from the bytes we produced.

### 3.5 Slow loading on mobile

Litmus recommends keeping email HTML under about 80 KB and says the best way to cut email size is to compress images. (search-summary: https://www.litmus.com/blog/guide-to-email-file-size-and-load-times; the blog carries a notice that it is more than two years old.) I found no measurement specific to signatures.

## 4. Guidance on signature size from vendors and others

All of these are **opinions of companies that sell signature tools**, and none of the pages opened here. All search-summary.

| Source | Recommendation | URL |
|---|---|---|
| Exclaimer handbook | Signature about 600 px wide, 150 to 200 px high. Logos 300 to 400 px wide, under 50 KB, 72 DPI. | https://exclaimer.com/en/email-signature-handbook/using-the-right-email-signature-size/ and https://exclaimer.com/en/email-signature-handbook/logos-in-email-signatures/ |
| Exclaimer support | Uploaded images up to 300 KB. SVG not supported. | https://support.exclaimer.com/hc/en-gb/articles/4588222129181 |
| WiseStamp guide | Images under 100 KB per file. Export at twice the display size. | https://www.wisestamp.com/guides/what-is-the-correct-email-signature-image-size/ |
| WiseStamp support | Up to 350 KB, 200x200 px starting point. | https://support.wisestamp.com/en/articles/15318081-image-size-and-quality-best-practices-for-email-signatures |
| Xink | Under 300 KB and within 800 px; "most signature images can be reduced to under 100 KB"; logos under 20 KB when possible. | https://support.xink.io/support/solutions/articles/1000332447-optimize-email-signature-images-for-performance |
| CodeTwo | Use the image at its target size ("highly recommended"). No KB figure found. | https://www.codetwo.com/kb/image-scaling/ |
| Other guides | "below 50 KB per image"; "under 150 kb" in total; "under 10KB each and under 30KB total"; widths from 300 to 650 px. | mysignature.io, tabular.email, syncsignature.com |
| Microsoft Q&A moderators | "keep signature images under 10 KB and 96 dpi". Community advice, not a documented limit. | learn.microsoft.com Q&A threads |
| Litmus | HTML under about 80 KB; Gmail clips above 102 KB. About whole emails, not signatures. | https://www.litmus.com/blog/guide-to-email-file-size-and-load-times |
| Microsoft product documentation | I found **no** Microsoft documentation that recommends a signature size. `Set-MailboxMessageConfiguration -SignatureHtml` states no maximum length. | opened: https://learn.microsoft.com/en-us/powershell/module/exchangepowershell/set-mailboxmessageconfiguration |

The vendor figures range from 10 KB to 350 KB per image. That spread is the finding: there is no standard. Our budget in section (3) at the end is derived from measurements instead.

## 5. Energy and CO2

What sources say (all search-summary):

- Mike Berners-Lee's often-quoted figures (about 4 g CO2e for a standard email, 0.3 g for spam, 50 g with a large attachment) come from his 2010 book. His 2020 edition gives 0.03 g to 26 g. He has called the originals rough "back-of-the-envelope" estimates, and after the 2019 OVO Energy "one fewer thank-you email" campaign he said an email's footprint is trivial. (qz.com/1937309, carbonliteracy.com/the-carbon-cost-of-an-email, maketecheasier.com)
- Those figures divide the energy of the whole system (the laptop, the network, the data centres) across messages. They are not storage figures.
- Storage alone: drive-level power runs from about 0.23 W per TB (a vendor's 30 TB drive) to 1.2 W per TB (a small RAID server), which is roughly 2 to 10.5 kWh per TB per year before cooling, replication and backups. Other published defaults: 0.05 to 0.2 kWh per GB per year (a calculator's "own estimate, not a published figure"), 0.5 kWh per GB per year (a modelling default), 28 to 160 g CO2e per GB per year (one research institute's interval for cloud storage outside France). These differ by **more than a factor of 100**.
- I found no peer-reviewed measurement of the energy of storing a gigabyte of email.

Conclusion: **no reliable per-KB figure exists, so the product makes no CO2, energy or "green" claim.** Not even a hedged calculator: any number we showed would be an invention with a wide error bar.

## 6. Optimisation methods that run in the browser

### 6.1 Browser facts the methods rely on

- `canvas.toBlob(callback, type, quality)`: "Browsers are required to support `image/png`; many will support additional formats including `image/jpeg` and `image/webp`." `quality` is "between 0 and 1" for lossy formats. (opened: MDN source, https://raw.githubusercontent.com/mdn/content/main/files/en-us/web/api/htmlcanvaselement/toblob/index.md)
- Re-encoding through a canvas drops the source file's EXIF, including location data. I checked the outputs: the canvas PNG contained only `IHDR`, `IDAT`, `IEND`. **But Chromium's canvas JPEG is not bare: it carries a `JFIF` header and a 474-byte `ICC_PROFILE` segment (APP2)**, the same 474 bytes in every JPEG it wrote. That is 18.6% of the 2,549-byte 120 px JPEG and 8.8% of the 5,387-byte 240 px JPEG. A few lines of JavaScript that skip APP2 segments remove it (2,549 to 2,075 and 5,387 to 4,913 bytes). The pixels are sRGB, so the profile only restates the default (the last sentence is inferred; not tested in mail clients). (measured, Chromium 157; other browsers not checked)
- `createImageBitmap()` default `imageOrientation` is `from-image`: "Image oriented according to EXIF orientation metadata, if present (default)", so a phone photo comes out the right way up. Its `resizeQuality` default is `low`; draw with a 2D context and `imageSmoothingQuality = 'high'` instead, as I did. (opened: MDN source for `createImageBitmap`)
- **Canvas PNG output is badly compressed.** Re-saving my 600x200 logo through `canvas.toBlob('image/png')` made it **28% bigger** (27,868 to 35,725 bytes) and my photo PNG **44% bigger** (2,136,458 to 3,070,744). Never ship a canvas PNG as the result. (measured, Chromium 157)
- `createImageBitmap()` on an animated GIF gave the first frame in Chromium. (measured) `ImageDecoder` (for reading every frame) was not available on `about:blank` in my run; I did not test it on an HTTPS page. (gap)

### 6.2 Formats that are safe, from caniemail data

Read from the cloned repository `hteumeuleu/caniemail`, commit cb8109c (2026-09-16), files in `_features/`. (read-in-code)

| Format | Outlook classic for Windows | Gmail | Verdict |
|---|---|---|---|
| PNG | yes (2003 to 2019) | yes | safe |
| JPEG | yes | yes | safe |
| GIF | yes, but 2007 to 2016 show the first frame only; 2019 plays 3 times with a Microsoft 365 account | yes | safe as a still |
| WebP | **no** in 2007, 2010, 2013, 2016, 2019 | partial: "Converts file to jpg", no animation | **do not output** |
| AVIF | **no** (2019); also no in Windows Mail, GMX, Web.de, Mail.ru, Fastmail, ProtonMail iOS | partial: converted to JPG | **do not output** |
| SVG | no in 2007 to 2016; yes in 2019 | no; from 2026-09 "rendered but rasterized in PNG" | **do not output** |
| Base64 `data:` URI | no in 2007 to 2016, partial in 2019 | **no** on web, iOS and Android | **never in the final signature** |
| `srcset` | no | no | do not rely on it; use one 2x image with `width` and `height` attributes |

The caniemail test dates for WebP (2021) and AVIF (2023) are old and the data has no entry for Outlook classic newer than 2019. The conclusion "not safe for Outlook classic" is what the data says; newer builds are **not established**. Cost of staying with JPEG: in my test WebP at quality 0.8 was 2,954 bytes against 5,387 for JPEG at 240 px, a difference of 2.4 KB per image. Not worth a broken image.

### 6.3 Libraries (licence and size)

| Library | Licence | Size | Verdict |
|---|---|---|---|
| UPNG.js 2.1.0 (photopea) | MIT (opened: LICENSE in the repository; "Copyright (c) 2017 Photopea") | `UPNG.js` 31,508 bytes unminified, 9,115 gzipped. Needs pako: `pako_deflate.min.js` 27,503 bytes, 8,839 gzipped (pako 1.0.11; npm lists pako as "(MIT AND Zlib)"). (measured) | **Use this.** Encodes PNG and quantises to N colours: "Set it to zero for a lossless compression, or write the number of allowed colors". (opened: README) Fast: reducing colours took 1 to 16 ms for images up to 240 px and 488 ms for 1200x1200 at 256 colours; a full-colour re-encode took 4 to 178 ms up to 240 px and 713 ms at 1200x1200, in Node 22. (measured) |
| image-q 4.0.0 | MIT (npm) | `image-q.mjs` 103,439 bytes unminified (measured) | No gain: files the same size as UPNG's (2,275 against 2,297 bytes for the 240x80 logo at 64 colours) and 240 to 700 ms per small image. Only its Floyd-Steinberg dithering is better for photos, and photos should be JPEG. **Skip.** |
| libimagequant-wasm 0.5.0 (a WebAssembly build of pngquant's engine) | Wrapper MIT; README: "Upstream libimagequant is GPL-3.0-or-later or commercially licensed; its license terms also apply." (read-in-code: package README) | `index.mjs` 548,419 bytes (measured) | **Do not use**: GPL and half a megabyte. |
| pngquant, pngquant-bin, imagequant | "GPL v3 or later" (opened: pngquant COPYRIGHT on GitHub; npm metadata) | n/a | **Do not use.** |
| gifenc 1.0.3 | MIT (npm) | `gifenc.esm.js` 9,098 bytes, 3,911 gzipped (measured) | Only needed if we offer "keep N frames". Freezing needs no library. |
| omggif 1.0.10 | MIT (npm) | 31,826 bytes, 9,495 gzipped (measured) | GIF reader/writer, same remark. |
| @jsquash/oxipng 2.3.0, @jsquash/png | Apache-2.0 (npm) | 452,392 and 220,994 bytes unpacked (npm) | WebAssembly. Too heavy for the gain. |
| browser-image-compression 2.0.2, compressorjs 1.4.0, pica 10.0.3 | MIT (npm) | 862,967 / 165,695 / 1,250,208 bytes unpacked (npm) | Wrappers around canvas. Not needed. |

The project rule "no new heavy dependency" is met by UPNG.js plus pako's deflate half: about 18 KB gzipped, loaded only on the signature page. A CDN copy is unnecessary; vendor the two files.

### 6.4 The methods

Savings are from my experiments (section 8) unless marked.

**Images**

| # | Method | Expected saving | Risk to appearance | Safe for |
|---|---|---|---|---|
| I1 | **Resize to the displayed size times 2** with canvas (`imageSmoothingQuality = 'high'`). | The largest by far. Photo 1200 px to 240 px: 2,136,458 to 5,387 bytes as JPEG (99.75%). Logo 600x200 to 240x80: 27,868 to 3,754 bytes at 256 colours (86.5%). | None at the displayed size. Keep `width` and `height` attributes at the 1x size. | All clients. |
| I2 | **Photo-like PNG to JPEG** at quality 0.8. | 97% at the same pixel size (2,136,458 to 62,719 bytes) on my synthetic photo with film-like grain. Real photos will save less; expect a large saving, do not promise the figure. | Loses transparency: refuse or flatten onto the background colour and say so. Quality 0.8 looked the same as the original at 2x zoom; 0.6 was slightly softer. | All clients. |
| I3 | **Reduce PNG colours** (UPNG.js) for flat logos and icons: 256 by default, 64 offered. | Logo 600x200: 62.8% at 256 colours, 76% at 64. Logo 240x80: 3,754 bytes at 256, 2,297 at 64. | 256 and 64 looked identical at 3x zoom. **16 colours showed dark pixels at the transparent rounded corners.** Photos at 256 colours showed banding. Offer 256 and 64 only, show a before/after preview, never apply to photo-like images. | All clients. |
| I4 | **Re-encode PNG without changing pixels** (UPNG.js, 0 colours). | Logo: 23.9% (27,868 to 21,201). Photo: **worse**, +11.8%. | None. | All clients. Keep the smaller of the original and the result. |
| I5 | **Strip metadata** (EXIF, ICC). The source file's EXIF goes automatically with I1, I2. Also strip the 474-byte ICC segment that Chromium's canvas adds to every JPEG. | A small EXIF block (194 bytes) plus a 588-byte sRGB profile was 12.8% of a 6.3 KB JPEG. The canvas ICC segment is 474 bytes: 18.6% of a 120 px JPEG. Camera files can carry far more: one EXIF segment can be up to 65,535 bytes (JPEG segment length is 16 bits). | Colour can shift if the image had a wide-gamut profile; the canvas converts to sRGB when drawing, which is the right outcome for email. EXIF rotation is applied by `createImageBitmap` by default. Also removes location data, a privacy gain worth stating. | All clients. |
| I6 | **Trim transparent margins.** | Small in bytes: 2.9% on the logo (27,411 to 26,614), 24.9% when the logo sat on a 1200x1200 transparent artboard. | Changes the spacing around the image: add the same space back as cell padding. | All clients. The real gain is layout, not bytes. |
| I7 | **Freeze an animated GIF** to its first frame, saved as PNG. | 96.8% and more (171,232 bytes to about 2 KB). | The animation is gone. Must be the user's choice. Outlook classic 2007 to 2016 already shows only the first frame. | All clients. |
| I8 | **Keep every Nth frame** of a GIF. | 49% at half the frames, 74% at a quarter. | Choppier. Needs gifenc or omggif. | All clients. Lower priority. |
| I9 | **Replace embedded images by hosted links.** | Removes the image from every email: 55,026 bytes on the wire down to an 85-byte tag for a 40 KB image. Whole signature: 59.0 KB down to 4.6 KB in my example. | Many clients block remote images until the reader allows them, so the logo may not show at first. The image disappears if the host goes away. The host sees a request each time the image loads. | All clients that load remote images. This is a trade-off, not a free win; present both sides. |
| I10 | **Drop images that add nothing**: replace social icons with text links, remove a banner. | Each icon removed saves its file plus about 330 bytes of headers plus base64. Four 64 px icons: about 13.6 KB per email. | Plainer look. User's choice. | All clients. |
| I11 | **Remove duplicate images** (same bytes attached twice, or the same icon referenced under two names). | Seen once in 37 real messages: 16,503 bytes. | None if the bytes are identical (compare SHA-256). | All clients. |

**HTML**

| # | Method | Expected saving | Risk | Safe for |
|---|---|---|---|---|
| H1 | **Remove Office XML blocks**: every `<!--[if gte mso 9]><xml> ... </xml><![endif]-->` (`o:DocumentProperties`, `o:OfficeDocumentSettings`, `w:WordDocument`, `w:LatentStyles`, `o:shapedefaults`, `o:shapelayout`), and `<!--[if !mso]><style>v\:* {behavior:url(#default#VML);} ...</style><![endif]-->`. | The bulk of a Word signature file: with H2 to H5, **78% to 88%** of 7 real files (for example 47,407 to 7,930 bytes). | None found: all 7 files and my fixture rendered pixel-identical in Chromium. These blocks are settings for Word as an editor, not display content. **Not tested in Outlook classic itself** (gap). | Every client, Outlook classic included (inferred for Outlook). |
| H2 | **Remove head leftovers**: `<meta name=ProgId>`, `<meta name=Generator>`, `<meta name=Originator>`, `<link rel=File-List>`, `<link rel=Edit-Time-Data>`, `<link rel=themeData>`, `<link rel=colorSchemeMapping>`. | Tens to hundreds of bytes. | None: they point at local files that never travel with the email. | Every client. |
| H3 | **Remove Word's font descriptors and page rules** in `<style>`: `@font-face` blocks that have no `src` (only `panose-1`, `mso-font-charset` and similar), `@page WordSection1`, `div.WordSection1 {page:WordSection1}`. | 565 to 917 bytes in each of the 7 real signature files; 109 to 889 bytes (median 347) in the 37 real sent bodies. (measured) | None in browsers: a `@font-face` without `src` loads nothing. | Every client. |
| H4 | **Remove `<o:p>` markers.** Empty `<o:p></o:p>`: delete. `<o:p>&nbsp;</o:p>` inside an otherwise empty paragraph: replace by `&nbsp;` so the blank line keeps its height. | 11 or 17 bytes each; 2,168 of them in 37 real messages. | None found. | Every client. |
| H5 | **Remove editor-only `mso-` declarations** (list below). | 1,205 declarations in 37 real messages. | None found in Chromium. | Every client (inferred for Outlook classic). |
| H6 | **Minify whitespace**: collapse runs of spaces and line breaks to one space; drop whitespace-only text between block or table elements. | A few percent. | **Real risk if done carelessly**: my first version also removed a single space between two inline `<span>`s and glued two words together in a real signature. Only remove whitespace at block edges. | Every client. |
| H7 | **Tidy units**: `0cm` to `0`, `11.0pt` to `11pt`, `.0001pt` to `0`. | Small. | None. | Every client. |
| H8 | **Remove `lang` attributes** on runs. | About 12 bytes each. | **Real risk**: on a real message with `lang=ZH-CN`, removing it changed the font used for Chinese text (11,671 pixels differed). Only remove it from plain Latin-script text, or leave it alone. | Latin-script text only. |
| H9 | **Replace VML pictures by the plain `<img>`**: drop `<!--[if gte vml 1]> <v:shapetype> <v:shape> <v:imagedata> <![endif]-->` and unwrap `<![if !vml]> <img ...> <![endif]>`. | 274 to 744 bytes per picture, and 856 to 1,538 bytes for the first picture, which also carries the `v:shapetype` formula block (measured on the 10 VML blocks in the real files). VML is common in signature files (7 blocks in 7 files) and rare in sent bodies (3 blocks in 37). | Outlook classic then draws the `<img>` instead of the VML shape. Sizes are written in px on the `<img>` and in pt on the shape, so the picture may scale differently on high-DPI Windows. **Untested in Outlook.** | Safe outside Outlook classic. For Outlook classic: optional, needs a real test. |
| H10 | **Inline the stylesheet and drop classes** (`p.MsoNormal {margin:0cm; ...}` becomes `style="margin:0;..."` on each paragraph, then the `<style>` block and `class=MsoNormal` go). | For a short signature: extra 1 to 4 KB on top of H1 to H8 (real files: 84% to 93% total). **For long HTML it makes things bigger**: on 13 of 37 real Outlook message bodies the result was larger than the original (worst case +29.8%), because the same declarations are repeated on every paragraph. | Needed when the destination strips `<style>` (pasting into a signature box). Must inline `margin:0` or every paragraph gains a default margin. 28 of 37 real bodies stayed pixel-identical; the rest shifted by sub-pixel anti-aliasing or more. | Compute both variants and keep the smaller that the destination accepts. |
| H11 | **Strip every remaining `mso-` declaration, conditional comment and `xmlns:` attribute.** | Small after H1 to H5. | Changes Outlook classic rendering: `mso-line-height-rule`, `mso-table-lspace`, `mso-padding-alt`, `mso-hide`, `mso-list`, `mso-spacerun` are read by Word's engine. | Only for signatures that will not be used in Outlook classic. |
| H12 | **Remove duplicate inline styles**: merge neighbouring `<span>`s with identical `style`, unwrap `<span>`s with no attributes, drop declarations that repeat the parent's value. | Not measured separately. | Merging text runs changed anti-aliasing by a few dozen pixels in 2 of 7 real files (invisible to the eye). Dropping "inherited" values is risky in email because clients reset styles on `<td>` and `<a>`. Do the span merge only. | Every client. |
| H13 | **Shorten or move the disclaimer.** | The disclaimer was about 1 KB of text in the one real file that had one. | Legal content: only the user or their company can decide. Offer "link to the full text" as an option and never do it automatically. | n/a |
| H14 | **Remove tracking pixels**: `<img>` with `width` and `height` of 1 (or 0), or hidden by style, from another host. | Around 100 to 300 bytes each (inferred, not measured). | Open tracking stops working. The user's own company or CRM may rely on it. Off by default; list what was found and let the user decide. | Every client. |
| H15 | **Unwrap tracking redirects** in links (the real address sits in a query parameter such as `url=`, `u=`, `redirect=`). | "hundreds of characters" per link (search-summary: HubSpot). | Click tracking stops. Security rewriting (for example Microsoft Safe Links, Proofpoint) must **not** be unwrapped silently: it is a protection the recipient's company added. Also a privacy gain for readers. Off by default; show the before and after address. | Every client. |

**`mso-` properties: which are safe to remove**

Editor metadata, removed in H5 (read only by Word as an editor: language for spell-check, style gallery, theme links, table-editing flags):
`mso-fareast-language`, `mso-ansi-language`, `mso-bidi-language`, `mso-no-proof`, every `mso-style-*`, `mso-ascii-theme-font`, `mso-hansi-theme-font`, `mso-bidi-theme-font`, `mso-fareast-theme-font`, `mso-themecolor`, `mso-themeshade`, `mso-themetint`, every `mso-yfti-*`, `mso-pagination`, `mso-ligatures`, `mso-font-charset`, `mso-font-pitch`, `mso-font-signature`, `mso-font-alt`, `mso-font-kerning`, `mso-generic-font-family`, `mso-outline-level`, `mso-layout-grid-align`, `mso-header-margin`, `mso-footer-margin`, `mso-paper-source`, `mso-default-props`, `mso-bookmark`, `panose-1`, `tab-stops`.

Keep for Outlook classic (they change what Word's engine draws): `mso-line-height-rule`, `mso-line-height-alt`, `mso-table-lspace`, `mso-table-rspace`, `mso-padding-alt`, `mso-margin-top-alt`, `mso-margin-bottom-alt`, `mso-para-margin*`, `mso-hide`, `mso-list`, `mso-spacerun`, `mso-tab-count`, `mso-element*`, `mso-border-*-alt`, `mso-cellspacing`, `mso-table-layout-alt`, `mso-text-raise`, `mso-highlight`, `mso-shading`, `mso-height-rule`, `mso-width-*`, `mso-wrap-style`, `mso-position-*`, `mso-special-character`, `mso-ansi-font-size`, `mso-bidi-font-size`, `mso-fareast-font-family`, `mso-bidi-font-family` (the last four matter when the text is not Latin).

This split is my classification from knowing what the properties do (inferred). It held in Chromium, where all `mso-` properties are ignored anyway, so Chromium cannot prove the Outlook half. **It needs one test in Outlook classic before the product says "safe for Outlook".**

## 7. How to measure honestly

What can be measured exactly, in the browser:

1. **HTML bytes**: `new TextEncoder().encode(html).length`. UTF-8 bytes, not `html.length` (which counts UTF-16 units; a non-ASCII character is 2 to 4 bytes).
2. **Plain-text bytes**: the same for the text alternative.
3. **Bytes of each image**: `file.size` for an uploaded file or `arrayBuffer.byteLength`. For a `data:` URI: decode it; bytes = `floor(base64Length * 3 / 4)` minus the `=` padding count.
4. **Wire bytes of an embedded image**: `b64wire(n) = 4 * ceil(n / 3) + 2 * ceil(4 * ceil(n / 3) / 76)`. This matched the real base64 bodies of 67 real inline images exactly (ratio 1.0000). (measured)

What is an estimate and must be labelled so:

5. **MIME headers per embedded image**: use 330 bytes, the median of 67 real Outlook inline images (range 129 to 963). (measured)
6. **How the HTML part is encoded**: quoted-printable grew my test files by 7.5% to 10.8%, and 33 real Outlook HTML parts by 4.0% to 24.3% (median 7.4%). Base64 would add about 37%. The client chooses, we cannot know. Either implement quoted-printable exactly (each `=` becomes `=3D`, non-ASCII bytes become `=XX`, soft line break `=\r\n` at 76 characters) or use `htmlBytes * 1.075` and say "about".
7. **Emails per day, working days, recipients**: user inputs. Do not present a default as a statistic.
8. **Stored bytes**: unknown (section 1.3). Show the wire figure and say "mailbox providers count roughly this much; the exact stored size depends on the provider".
9. **Replies**: whether a reply re-carries earlier inline images depends on the client. Show thread growth as "worst case".
10. **Outlook re-compression** of images on send (section 3.4): the bytes Outlook classic sends may differ from our file.
11. **What the tool cannot see**: when a user pastes a signature copied from Outlook into a web page, the HTML refers to local image paths and the image bytes do not come with it (inferred from how the Windows clipboard works; **not tested here**). The tool must then ask for the image files, or accept an `.eml` file, where every byte is present.

The formulas are in section (5) at the end.

## 8. Experiments

All run on 2026-12-15. Chromium 157.0.8103.78 through Playwright 1.63, Node 22.23.5, Pillow 12.3.0, UPNG.js 2.1.0.

### 8a. Images

Source images, generated here (no third-party artwork):

- `photo-1200.png`: 1200x1200, 24-bit, a synthetic portrait-like scene (soft colour fields, blurred light discs, a shaded head and shoulders) with Gaussian grain of sigma 2.5 to imitate camera noise. **2,136,458 bytes.** It is photo-like, not a photo; real photos will differ.
- `logo-600x200.png`: 600x200, RGBA, transparent background, flat colours with anti-aliased edges, the text "Example Co". **27,868 bytes**, 1,996 distinct colours.

Results, bytes. "canvas" = Chromium `drawImage` with `imageSmoothingQuality='high'` then `toBlob`. JPEG of the logo is flattened onto white.

| Output | Photo 1200x1200 | Photo 240x240 | Photo 120x120 | Logo 600x200 | Logo 240x80 | Logo 120x40 |
|---|---|---|---|---|---|---|
| Source file | 2,136,458 | | | 27,868 | | |
| canvas PNG | 3,070,744 | 98,179 | 27,114 | 35,725 | 10,062 | 4,010 |
| UPNG, all colours | 2,388,767 | 62,909 | 18,465 | 21,201 | 7,184 | 2,907 |
| UPNG, 256 colours | 633,251 | 20,934 | 7,953 | 10,376 | **3,754** | 1,579 |
| UPNG, 64 colours | 332,055 | 10,558 | 3,893 | 6,692 | 2,297 | 1,168 |
| UPNG, 32 colours | 225,112 | 7,455 | 2,556 | 5,284 | 1,820 | 893 |
| UPNG, 16 colours | 133,819 | 4,794 | 1,876 | 4,219 | 1,399 | 678 |
| image-q 256 + UPNG | | 23,575 | 8,342 | 9,148 | 3,775 | 2,199 |
| image-q 64 + UPNG | | 9,991 | 3,607 | 5,983 | 2,275 | 1,105 |
| canvas JPEG q 0.6 | 27,981 | 3,598 | 1,897 | 9,401 | 3,080 | 1,627 |
| canvas JPEG q 0.8 | 62,719 | **5,387** | **2,549** | 12,593 | 3,982 | 1,976 |
| canvas JPEG q 0.9 | 139,171 | 7,896 | 3,398 | 16,488 | 5,116 | 2,412 |
| canvas WebP q 0.8 (reference only) | 20,402 | 2,954 | 1,594 | 16,112 | 5,178 | 2,254 |

Savings against the source file:

- Photo to 240 px JPEG q 0.8: **99.75%**. To 120 px: **99.88%**. JPEG q 0.8 at the original 1200 px: 97.06%.
- Logo to 240x80 at 256 colours: **86.5%**. At 64 colours: 91.8%. To 120x40 at 256 colours: 94.3%.

What I saw when I looked at the outputs at 2x to 3x zoom (contact sheets `research/size-exp/sheet-logo240.png` and `sheet-photo240.png`):

- Logo: 256 and 64 colours are indistinguishable from the original. 16 colours puts dark pixels in the transparent rounded corners. JPEG shows ringing around the text and the thin line, and loses transparency.
- Photo: JPEG q 0.8 matches the original; q 0.6 is slightly softer. PNG at 256 colours shows banding in the smooth background and is 4 times the JPEG. PNG with dithering (image-q) looks fine but is 32,034 bytes, 6 times the JPEG.

Rules that follow: photo-like images go to JPEG; flat images go to PNG with 256 colours (64 on request); decide "photo-like" by counting distinct colours after resizing (the photo had 31,033 at 240 px, the logo 1,124) and by checking for transparency; always compare with the original and keep the smaller.

Extra measurements (Pillow):

- Transparent margins: logo cropped from 600x200 to its 526x126 content: 27,411 to 26,614 bytes (2.9%). Same logo on a 1200x1200 transparent artboard: 35,448 to 26,614 (24.9%).
- Metadata: 240x240 JPEG 5,494 bytes plain; 6,298 with a 194-byte EXIF block and a 588-byte sRGB profile.
- Every canvas JPEG in the table above includes Chromium's 474-byte ICC segment. Without it: 240 px photo 4,913 bytes, 120 px photo 2,075 bytes.
- Animated GIF 320x100, 24 frames: 171,232 bytes; 12 frames 86,910; 6 frames 43,915; first frame as GIF 5,549; first frame as 64-colour PNG 1,982 (Pillow) or 2,360 (Chromium `createImageBitmap` then UPNG).
- Icons: listed in 2.2.

### 8b. Word and Outlook HTML clean-up

Reference clean-up: `scripts/size-cleaner.js` (plain JavaScript, `DOMParser`, 8 KB of source, no dependency). Two levels:

- **Level A** = H1 to H8 of section 6.4: only what no client uses for display.
- **Level B** = level A plus H9, H10, H11 and the span unwrap of H12: everything only Word reads.

Check: original and cleaned HTML were each rendered in Chromium (JavaScript off, network blocked, every image replaced by a placeholder), then compared by visible text and by screenshot.

Files: `fixture` is a message I wrote by hand in the style Outlook sends (Word 15 filtered medium: namespaces, font and style definitions, shape defaults, `MsoNormal` paragraphs, `<o:p>`, a logo and two icons as VML with `<img>` fallback, a disclaimer). w1 to w7 are real Word-generated signature files from public GitHub repositories.

| File | Before | Level A | Saving | Same text / same pixels | Level B | Saving | Same text / same pixels |
|---|---|---|---|---|---|---|---|
| fixture (hand-written) | 7,625 | 5,702 | 25.2% | yes / yes | 4,163 | 45.4% | yes / yes |
| w1 | 47,407 | 7,930 | 83.3% | yes / yes | 4,500 | 90.5% | yes / yes |
| w2 | 45,589 | 6,950 | 84.8% | yes / yes | 6,362 | 86.0% | yes / 178 pixels differ |
| w3 | 72,582 | 8,961 | 87.7% | yes / yes | 5,172 | 92.9% | yes / yes |
| w4 | 44,861 | 5,475 | 87.8% | yes / yes | 3,309 | 92.6% | yes / yes |
| w5 | 43,761 | 5,233 | 88.0% | yes / yes | 4,059 | 90.7% | yes / yes |
| w6 | 49,184 | 10,824 | 78.0% | yes / yes | 7,993 | 83.7% | yes / yes |
| w7 | 45,373 | 5,919 | 87.0% | yes / yes | 5,579 | 87.7% | yes / 46 pixels differ |

The two level B differences are sub-pixel anti-aliasing after text runs were merged; I looked at both crops and could not see a difference.

The same clean-up on the HTML bodies of 37 real Outlook-composed messages (whole messages, many with quoted threads, not signatures alone):

- Level A: saving 5.6% to 54%, median **18.3%** (median 2,628 bytes); text identical in 37 of 37; pixel-identical in 36 of 37 (one message differs by 74 pixels, cause not traced).
- Level B: median 6.9%; **13 of 37 got bigger**; pixel-identical in 28 of 37.

Two bugs the test caught in my own first version, both now rules in 6.4: removing a space between inline elements (H6) and removing `lang` from Chinese text (H8). Any clean-up we ship needs this same before/after render check in its test suite.

Limits of this experiment: Chromium is not Outlook. It ignores conditional comments, VML and `mso-` properties, so "pixel-identical in Chromium" proves the clean-up is safe for browsers-based clients, not for Outlook classic.

### 8c. Base64 overhead of a 40 KB image, exactly as MIME carries it

Built with Python's `email` package, CRLF line ends.

| Item | 40,000-byte image | 40,960-byte image (40 KiB) |
|---|---|---|
| Base64 characters | 53,336 (+33.34%) | 54,616 (+33.34%) |
| Lines of 76 characters | 702 | 719 |
| With CRLF after each line | **54,740 (+36.85%)** | 56,054 (+36.85%) |
| Part headers and blank line (my Outlook-style headers) | 232 | 232 |
| Boundary line | 54 | 54 |
| **Whole MIME part** | **55,026 (+37.56%)** | 56,340 (+37.55%) |
| The `<img src="cid:...">` tag that refers to it | 87 | 87 |
| Same image as a `data:` URI tag, raw | 53,411 (+33.53%) | 54,691 |
| ... inside a quoted-printable HTML part | 55,559 (+38.90%) | 56,890 |
| ... inside a base64-encoded HTML part | 73,092 (+82.73%) | 74,844 |
| Linked `<img src="https://example.com/sig/logo.png" ...>` instead | **85** | 85 |

The ratio tends to (4/3) x (78/76) = 1.3684. With about 300 bytes of headers the overhead by image size is: 500 bytes +97%; 1,500 bytes +57%; 5,000 bytes +43%; 12,000 bytes +39%; 25,000 bytes +38%; 100,000 bytes +37.2%.

### 8d. Real files measured (not asked for, but they replace guesses)

- **7 real Word signature files**, found with GitHub code search for `LsdException` in `signature.htm` files and under `Signatures/` paths. Repositories: jseerden/IntuneEmailSignatureManagement, Ahaaryodnon/GC_Outlook, Luc3as/Intune-email-signature, ahmedsayed622/email-worker-service, erichugy/project.email-sender (2 files), jondc-dev/viktor. Results in 2.4 and 8b.
- **37 distinct real Outlook-composed messages**, found with GitHub code search for `.eml` files containing `"filtered medium"`, `"WordSection1"` and `"cid:image001"`; 85 files downloaded, 37 distinct after removing duplicates. Results in 1.1, 2.1, 2.2, 2.4, 3.4, 7.

Caveats, to be repeated wherever these numbers are used: both are convenience samples from public repositories (test fixtures and phishing-research corpora among them), **not a random sample of business email**. The message sample was selected for containing an embedded image, so it says nothing about how many emails have one. An embedded image in an Outlook message is not always a signature image (it can be a pasted screenshot). I recorded byte counts only and reproduced no content.

### 8e. Worked examples for the meter

Per email, on the wire (HTML as quoted-printable, each embedded image as one MIME part with 330 bytes of headers):

| Scenario | Files | On the wire |
|---|---|---|
| A. Unresized 1200 px PNG photo + 600x200 logo + 4 icons, Word-style HTML | 2,181,002 | **2,984,295 (2.85 MiB)** |
| B. 600x200 logo + 4 icons at 64 px, Word-style HTML | 44,544 | **60,389 (59.0 KiB)** |
| C. Logo 240x80 at 256 colours + 4 icons at 32 px, clean HTML, still embedded | 12,410 | **17,426 (17.0 KiB)** |
| D. As C plus a 240 px JPEG photo | 17,797 | 25,130 (24.5 KiB) |
| E. Same look, images linked, clean HTML | 4,363 | **4,691 (4.6 KiB)** |

Sender's Sent folder, per year:

| Scenario | 10 emails a day x 230 days | 30 emails a day x 230 days |
|---|---|---|
| A | 6.39 GiB | 19.18 GiB |
| B | 132.5 MiB | 397.4 MiB |
| C | 38.2 MiB | 114.7 MiB |
| D | 55.1 MiB | 165.4 MiB |
| E | 10.3 MiB | 30.9 MiB |

- B to C at 30 a day: saves 282.7 MiB a year in the sender's mailbox; counting one recipient copy as well, 565.4 MiB.
- B to E at 30 a day: 366.5 MiB a year in the sender's mailbox; with one recipient copy, 733.0 MiB.
- One year of B at 30 a day is 0.78% of a 50 GB mailbox and 1.29% of a 30 GB allowance. One year of A is 38.4% and 63.9%.
- Worst-case thread (every message adds one scenario B signature and re-carries the earlier ones): 5 messages, 764 KiB in total; 10 messages, 2.74 MiB; 20 messages, 10.45 MiB.

## 9. Gaps

1. The Exchange Team blog post on the removal of single-instance storage, Microsoft KB 2779191, every Google help page, and every vendor guidance page were **not opened** (hosts blocked). They are search-summary only.
2. **Gmail**: no public information on de-duplication. And I did not capture a Gmail message to prove that an uploaded signature image is linked, not attached.
3. **Exchange Online**: no statement found on de-duplication or on how stored size relates to wire size.
4. **Outlook classic was not available.** The "safe for Outlook" half of the HTML clean-up (H1 to H5, H9) and the `mso-` classification are reasoning, not a test. Nor was any real client (Gmail, Apple Mail, Outlook) used to send and re-measure a message.
5. Whether and how Outlook re-compresses signature pictures on send (96 dpi or 220 ppi) is conflicting in the sources and untested.
6. How each client treats inline images when replying (re-attach, de-duplicate, drop) is not established beyond one real message with a quadruplicated image.
7. What a browser receives when a user pastes a signature copied from Outlook, Apple Mail or Gmail (which image references, whether image bytes are available) was not tested.
8. The photo in experiment (a) is synthetic. The JPEG savings on real photographs were not measured.
9. Canvas resizing and JPEG encoding were measured in Chromium only. Firefox and Safari encoders give different byte counts; `ImageDecoder` was not tested.
10. caniemail's WebP and AVIF rows for Outlook classic stop at Outlook 2019 and were last tested in 2021 and 2023.
11. No independent published statistic on typical signature size exists that I could find.
12. Google Workspace and personal Gmail storage allowances were not read at the source.

## 10. Files

Everything is under `/tmp/claude-0/-home-user-My-Coding-Projects/70f133a4-117f-556d-9972-d1c5365e2e92/scratchpad/sig/`.

- `scripts/size-cleaner.js`: the reference HTML clean-up (levels A and B).
- `scripts/size-exp-a-gen.py`, `size-exp-a-browser.js`, `size-exp-a-extra.py`, `size-exp-a-gif.js`: experiment (a).
- `scripts/size-exp-b-clean.js`: experiment (b) harness (clean, render, compare).
- `scripts/size-exp-c-base64.py`: experiment (c).
- `scripts/size-wordsig-breakdown.py`, `size-eml-measure.py`, `size-eml-dedupe.py`: measurements of the real files.
- `scripts/size-meter-examples.py`: the worked examples; output in `research/size-exp/meter-examples.txt`.
- `research/size-exp/img/`: the two source images. `research/size-exp/out/`: every output image and `results.json`.
- `research/size-exp/html/fixture-outlook-sent.html`: the hand-written Outlook-style fixture. `research/size-exp/html-out/` and `html-out-sent/`: cleaned files, screenshots, `results.json`.
- `dl/size-wordsig/`, `dl/size-outlook-eml/`, `dl/size-outlook-eml2/`, `dl/size-outlook-html/`: downloaded real files (untrusted third-party data; contain other people's content; do not publish or copy into the repository).
- `dl/size-pages/`, `dl/size-docs/`: the Microsoft Learn pages, MDN sources and library readmes I read.

---

# Conclusions

## (1) Claims we can make, with the exact evidence

| Claim (wording we could use) | Evidence |
|---|---|
| "Embedded images travel inside every email you send. Base64 encoding makes them about 37% bigger than the file." | Measured: 40,000-byte image becomes 55,026 bytes as a MIME part (+37.56%). Real Outlook images: median 1.38 times. Microsoft: "approximately 33%", "could be greater than 33%" (opened). |
| "This signature adds N bytes to each email." (N computed) | The formula in (5); the base64 part matched 67 real images exactly. Say "about" because of headers and HTML encoding. |
| "Each copy counts against the mailbox's storage allowance: yours in Sent, and each recipient's." | Exchange Online quotas are per mailbox (opened). Exchange keeps a copy per mailbox since 2010 (opened Q&A; primary source search-summary). Google: messages and attachments count toward storage (search-summary). |
| "Resizing a picture to the size it is shown at is the biggest saving." | Measured: 2,136,458 to 5,387 bytes (99.75%); 27,868 to 3,754 bytes (86.5%). State these as "in our test". |
| "A signature saved by Outlook or Word is mostly hidden Office settings." | Measured on 7 real files: 43.8 to 72.6 KB, of which 75% to 84% is conditional-comment XML; visible text 112 to 1,117 bytes. Clean-up removed 78% to 88% with pixel-identical rendering in Chromium. |
| "Linked images add almost nothing to the email, but may be hidden until the reader allows images." | Measured: 85-byte tag instead of 55,026 bytes. Remote-image blocking: search-summary (Google help on external images; vendor pages). |
| "WebP, AVIF, SVG and base64 images are not safe in email signatures; we output PNG and JPEG." | caniemail data (read-in-code): WebP and AVIF "n" for Outlook Windows; SVG and data URIs "n" in Gmail and in Outlook 2007 to 2016. |
| "An animated GIF costs many times a still image." | Measured: 171,232 bytes for 24 frames against about 2 KB for the first frame. |
| "Estimated mailbox storage per year at your sending rate." | Arithmetic on the per-email figure and the user's own inputs. Must be labelled "estimate" and must name the assumptions. |
| "Everything is processed in your browser." | True by design if we build it so (canvas, UPNG.js, DOMParser; no upload). This is a design promise, not a research finding. |

## (2) Claims we must not make

1. **Any CO2, energy, "green" or "saves the planet" claim.** No reliable per-KB figure exists; published storage-energy figures differ by more than 100 times.
2. **"Reduces cloud storage" as a blanket statement.** It is false for linked images (Gmail's normal mode): nothing about the image is stored in the mailbox. Say it only for embedded images, after detecting or asking.
3. **"Saves X GB on Microsoft's or Google's servers."** Physical storage, replication, compression and de-duplication are not public. We can speak of quota (logical bytes) only.
4. **"Exchange Online / Gmail store one copy" or "store N copies"** of an attachment. Unknown for both. (Only: Exchange dropped single-instance storage in 2010; every Exchange Online mailbox database has at least three copies.)
5. **"Improves deliverability" or "avoids spam filters".** No measurement supports it.
6. **"Typical signatures are X KB"** as a statistic. No independent study; our 37-message sample is not representative.
7. **"Safe for Outlook" for the clean-up**, until someone tests it in Outlook classic.
8. **"Lossless"** for colour reduction or JPEG. Only I4 (re-encode) and the HTML metadata removal leave the picture unchanged.
9. **"Reduces memory usage"**: wrong word. It is storage and transfer size.
10. **"Gmail clips at exactly 102 KB"** as a Google statement. It is a vendor-reported figure.
11. **A fixed percentage saving** ("shrinks signatures by 90%"). The saving depends entirely on what the user starts with; show their own before and after.
12. **"Recipients' mailboxes save N"** as a fact. We can show it as an estimate with the number of recipients as an input, and it is not the user's own quota.

## (3) Recommended size budget, with the reasoning

This is our own recommendation, derived from the measurements above. Vendor figures (10 KB to 350 KB per image) are too scattered to adopt.

| Item | Target (green) | Warn (amber) | Heavy (red) | Reasoning |
|---|---|---|---|---|
| HTML of the signature, UTF-8 bytes | up to 5,000 | 5,000 to 10,000 | over 10,000 | Cleaned real Word signatures were 3.3 to 10.8 KB; my fixture's whole message 4.2 KB. 10,000 characters is Gmail's reported signature limit, so red means "will not fit in Gmail". |
| Logo | up to 10 KB, at most 2x its displayed size | 10 to 30 KB | over 30 KB | A flat 240x80 logo is 3.8 KB at 256 colours; 10 KB leaves room for complex marks. 27.9 KB was the unresized logo in the test. |
| Photo (headshot) | up to 10 KB | 10 to 30 KB | over 30 KB | 240x240 JPEG at quality 0.8 is 5.4 KB; quality 0.9 is 7.9 KB. |
| Each icon | up to 1.5 KB | 1.5 to 3 KB | over 3 KB | 32 px flat icons were 0.8 to 1.5 KB; 64 px were 1.7 to 2.8 KB. |
| Banner | up to 30 KB, never animated by default | 30 to 80 KB | over 80 KB | Not measured beyond the GIF test; a still 320x100 banner was 2 to 6.5 KB. Looser because banners are optional and visibly large. |
| **All embedded images together, file bytes** | **up to 30 KB** | **30 to 100 KB** | **over 100 KB** | 30 KB was the 75th percentile of real Outlook messages with embedded images; the optimised 5-image example is 12.4 KB; 100 KB on its own is about 137 KB per email on the wire. |
| **Added to each email, on the wire** | **up to 45 KB** | 45 to 140 KB | over 140 KB | The line above times 1.37, plus headers and HTML. |
| Number of embedded images | up to 6 | 7 to 10 | over 10 | Each costs about 330 bytes of headers before any pixel; real maximum seen was 11. |
| Pixel size | stored at most 2x the displayed size; displayed width of the whole signature at most 600 px | | | 2x is enough for sharp screens (vendors agree: "export at twice the display size"); 600 px is the common vendor figure for width. Both are conventions, not measurements. |
| Linked images | same per-file targets | | | They do not affect mailbox storage; the targets then protect loading time only. Say so. |

Show the budget as the user's own number against these bands, never as a pass/fail on "storage saved".

## (4) Optimisation options ranked by saving and safety

Ranked for the product's default order. "Auto" means safe to apply by default with a preview; "ask" means only on the user's choice.

| Rank | Option | Typical saving in our tests | Safety | Default |
|---|---|---|---|---|
| 1 | Resize images to 2x displayed size (I1) | 86% to 99.9% of the image | Safe at the displayed size | Auto |
| 2 | Photo-like PNG to JPEG, quality 0.8 (I2) | 97% at the same pixel size | Safe for opaque images; refuse or ask when transparent | Auto for opaque, ask for transparent |
| 3 | Remove Office XML and head leftovers from Word HTML (H1 to H5, H7) | 78% to 88% of a Word signature file; 18% (median) of a sent Outlook body | Pixel-identical in Chromium on 8 of 8 signature files; Outlook untested | Auto |
| 4 | PNG to 256 colours for flat images (I3) | 63% to 86% with resizing | Visually identical in the test; preview needed | Auto with preview; 64 colours on request |
| 5 | Re-encode PNG, keep the smaller (I4), strip metadata (I5) | 0% to 24%; metadata 0.2 to 65 KB | No visible change | Auto |
| 6 | Freeze animated GIF to a still (I7) | 97% and more | Removes the animation | Ask |
| 7 | Remove duplicate images (I11) | Whatever is duplicated | Safe when bytes are identical | Auto |
| 8 | Minify whitespace at block edges, unwrap empty spans (H6, H12) | A few percent | Safe with the block-edge rule; needs the render check | Auto |
| 9 | Inline styles and drop the `<style>` block (H10) | 1 to 4 KB on a short signature; can be negative on long HTML | Keep only if smaller and the destination needs it | Auto with a size comparison |
| 10 | Link images instead of embedding (I9) | Removes every image byte from the email (59.0 KB to 4.6 KB in the example) | Trade-off: remote images may be blocked; needs hosting | Ask, with both sides explained |
| 11 | Replace VML by plain `<img>`, strip remaining `mso-` (H9, H11) | 0.3 to 1.5 KB per picture | May change Outlook classic rendering | Ask ("I do not use Outlook classic") |
| 12 | Drop icons or a banner, use text links (I10) | About 3.4 KB per 64 px icon on the wire | Changes the design | Ask |
| 13 | Keep every Nth GIF frame (I8) | 49% to 74% | Choppier; needs a GIF library | Later |
| 14 | Trim transparent margins (I6) | 3% to 25% | Changes spacing | Ask |
| 15 | Remove tracking pixels, unwrap tracking redirects (H14, H15) | Hundreds of bytes per link | Breaks tracking the user may rely on; never unwrap security rewriting | Ask, list what was found |
| 16 | Shorten or link the disclaimer (H13) | About 1 KB in the one real case | Legal decision | Ask, never automatic |
| never | WebP, AVIF, SVG, base64 `data:` URIs, 16-colour PNG, canvas PNG as final output | | Broken or degraded in major clients | Not offered |

Rule for every option: produce the candidate, compare with the original, keep the smaller, show before and after bytes and a before and after picture.

## (5) Formulas for the size meter

Inputs the tool measures:

- `H` = UTF-8 bytes of the signature HTML = `new TextEncoder().encode(html).length`
- `T` = UTF-8 bytes of the plain-text version of the signature
- `n_i` = bytes of embedded image `i` (file size), for `i = 1..k`
- for a linked image nothing is added beyond its `<img>` tag, which is already inside `H`

Constants (each one an estimate to be labelled):

- `P = 330` bytes of MIME headers per embedded image (median of 67 real Outlook inline images, range 129 to 963)
- `q = 1.075` growth of HTML and text under quoted-printable (median 1.074 on 33 real Outlook HTML parts, range 1.040 to 1.243). Or compute quoted-printable exactly.

Exact base64 size of `n` bytes as MIME carries it:

```
b64wire(n) = 4 * ceil(n / 3) + 2 * ceil( 4 * ceil(n / 3) / 76 )
```

Per image and per email:

```
imageWire(n)      = b64wire(n) + P
embeddedPerEmail  = round(q * H) + round(q * T) + sum over i of imageWire(n_i)
linkedPerEmail    = round(q * H) + round(q * T)
fileBytes         = H + T + sum of n_i                (the "size of the signature" headline)
```

Over time, with user inputs `N` = emails sent per working day, `D` = working days per year (suggest 230, editable), `R` = average number of recipients per email who keep it (suggest 1, editable):

```
emailsPerYear        = N * D
yourMailboxPerYear   = perEmail * emailsPerYear                 (your Sent folder)
othersMailboxes      = perEmail * emailsPerYear * R             (recipients' mailboxes, not your quota)
saving               = (perEmail_before - perEmail_after) * emailsPerYear * (1 + R)
shareOfQuota         = yourMailboxPerYear / quotaBytes          (quota chosen by the user: 2, 15, 30, 50, 100 GB)
```

Worst-case thread, if every reply re-carries the embedded images of the messages before it, with `S` = sum of `imageWire(n_i)` for one signature and `m` = messages in the thread:

```
lastMessage  = S * m
wholeThread  = S * m * (m + 1) / 2
```

For a `data:` URI found in pasted HTML (decode it to get `n`; it is already counted inside `H`, so do not add it twice):

```
n = floor(L * 3 / 4) - padding        where L = number of base64 characters, padding = count of trailing '='
```

Display rules:

1. Units: show bytes exactly and KB as bytes / 1024 with one decimal; say which.
2. Headline: "Signature: X KB of files. Adds about Y KB to each email." Y is `embeddedPerEmail` or `linkedPerEmail`.
3. Always show which images are embedded and which are linked, because only embedded ones count.
4. Label as estimates: `P`, `q`, the yearly figures, recipient copies, thread growth.
5. State once, near the yearly figure: "Mailbox providers count roughly this much against a storage allowance. How many bytes they physically store is not public."
6. If no image is embedded, do not show a storage saving for image optimisation. Show "smaller download for readers" instead.
