---
title: Terms of Service
description: The terms that apply when you use [[site.name]], a hosted API that renders social-card images from HTML and CSS.
layout: legal
updated: 2026-12-01
updated.pdf: 2026-12-04
updated.batch: 2026-12-04
updated.toolkit: 2026-11-30
updated.email: 2026-11-30
updated.ai: 2026-12-04
updated.office: 2026-12-10
updated.whop: 2026-11-29
---

Last updated: [[legal.updated]]

These terms are the agreement between you and the seller of [[site.name]]. They are written to be read. If something is unclear, email us and we will explain it.

## 1. Who we are

[[site.name]] ([[site.url]]) is operated by [[legal.name]], trading as [[site.name]], a sole proprietor based in Lebanon.

- Seller: [[legal.name]], trading as [[site.name]]
- Address: [[legal.address]]
- Contact: <[[site.supportEmail]]>

In these terms "we" and "us" mean [[legal.name]], trading as [[site.name]], and "the service" means the [[site.name]] website, dashboard and API.

## 2. What the service is

[[site.name]] is a hosted API that renders social-card (Open Graph) images from HTML and CSS that you write, or from one of five starter templates. You get an image either from a signed image URL or from a REST endpoint.
<!-- feature:pdf -->

It also renders PDF documents from HTML and CSS templates, through a REST endpoint or a signed link, from your own HTML or from one of its PDF starter templates.
<!-- /feature:pdf -->

The service has deliberate limits, and you should rely only on what is described here and in the documentation:

<!-- feature:no-pdf -->
- Output is PNG, JPEG or WebP, in four fixed sizes.
- Rendering uses the open-source Satori and resvg libraries on Cloudflare Workers. It is not a web browser. It supports a subset of HTML and CSS, does not run JavaScript, and will not always match a browser pixel for pixel.
<!-- /feature:no-pdf -->
<!-- feature:pdf -->
- Card images are PNG, JPEG or WebP, in four fixed sizes. PDF documents have at most [[pdf.maxPages]] pages.
- Card images are rendered with the open-source Satori and resvg libraries on Cloudflare Workers. That is not a web browser. It supports a subset of HTML and CSS, does not run JavaScript, and will not always match a browser pixel for pixel.
- PDF documents are rendered by Cloudflare Browser Run, which runs a headless Chrome browser on Cloudflare's network, from the HTML the service sends it, with JavaScript turned off and no network access. A PDF will not always look exactly like the same HTML in your own browser.
<!-- /feature:pdf -->
<!-- feature:no-ai -->
- There is no visual editor, no website screenshots, no video or GIF output, and no AI or face generation.
<!-- /feature:no-ai -->
<!-- feature:ai -->
- There is no visual editor, no website screenshots, no video or GIF output, and no face generation. AI is used only by the AI image tools, and only to draw background pictures (section 4b).
<!-- /feature:ai -->
- Technical limits (for example on template size and render time) are listed in the documentation and are part of these terms.

The service also includes a free Open Graph checker, on the website and as `GET /v1/inspect`. It fetches only the one page you ask it to check, that site's `robots.txt` and the image the page names, and it reports what it finds. Its results are a guide: other apps fetch pages and draw previews in their own way, and we do not promise that a link will look the same there.
<!-- feature:pdf -->

The website also offers free PDF tools: HTML to PDF, an invoice generator and a certificate generator. They need no account, make at most [[pdf.toolPdfsPerHour]] PDFs per hour and [[pdf.toolPdfsPerDay]] per day from one network, print the line "[[pdf.freeMark]]" in the footer of every page and do not store the PDF. What you put into a document made with them is your responsibility, as with every other use of the service (section 4).
<!-- /feature:pdf -->
<!-- feature:batch -->

It also makes PDF documents in bulk, one for every row of data you send, and can give each document a public verification page (section 4a).
<!-- /feature:batch -->
<!-- feature:toolkit -->

It also offers a PDF toolkit that merges, splits, stamps, fills and password-protects PDF files, lists the fields of PDF forms and turns images into PDFs, from files you send it or link to. The website's free Merge PDF and Image to PDF tools work in your browser: the files you choose there are not sent to us.
<!-- /feature:toolkit -->
<!-- feature:linkcards -->

It can also make a card from what a web page that you name says about itself, such as its title, description and icon. To do so it fetches that one page, in the same way as the Open Graph checker.
<!-- /feature:linkcards -->
<!-- feature:charts -->

It also draws chart images from a chart described as JSON, through a signed URL, a REST endpoint and the free chart maker pages. A chart image has the width and height the chart names, within the limits in the documentation.
<!-- /feature:charts -->
<!-- feature:email -->

Signed image URLs can also have open fields, short values such as a first name that an email platform fills in for each reader when it sends an email.
<!-- /feature:email -->
<!-- feature:ai -->

It also offers AI image tools: covers, newsletter headers and QR codes on a background picture drawn by an AI model (section 4b). The model draws only the background, or the pattern of a Roblox shirt or pants template. Your text, your logo and the QR code are drawn by the service's own renderer.
<!-- /feature:ai -->

## 3. Your account

You sign in with a link sent to your email address; there is no password. You are responsible for:

- keeping access to that email address secure,
- keeping your API keys and signing secrets private, and replacing them if they leak,
- everything done through your account, keys and signed URLs.

You must be at least 13 years old to use the service, or older if the law of your country requires it. You must be old enough to enter into a contract where you live. If you are under 18, you need the permission of a parent or guardian to buy a plan or a top-up. If you use the service for a company or another person, you confirm that you are allowed to accept these terms for them.

## 4. Acceptable use

You may not use the service to do any of the following, or help anyone else do so:

- break the law, or create content that is illegal where you or your audience are;
- commit fraud, phishing or impersonation, including cards that pretend to come from a person, brand or organisation that has not agreed to it;
- create counterfeit or misleading documents in any form the service produces, such as fake invoices or receipts, bank statements, utility bills, identity documents, or certificates that claim to come from an issuer that did not issue them;
<!-- feature:batch -->
- issue documents with a verification record that names an issuer, an accreditation, an achievement or a recipient that is not real or that the issuer did not authorise, or present a verification page as proof of more than it states;
<!-- /feature:batch -->
<!-- feature:email -->
- use open fields in emails sent to people who did not agree to receive them, for anything other than short display text (never email addresses or other personal details), or to show text that breaks these rules;
<!-- /feature:email -->
<!-- feature:toolkit -->
- send files to the PDF toolkit that you have no right to copy or change, or use it to hide or remove a mark, a signature or a notice that someone else put on a document;
<!-- /feature:toolkit -->
- send or support spam;
- infringe someone else's copyright, trademark or other rights, including using fonts or images you do not have the right to use;
- distribute malware, or link to it;
- probe, scan or attack the service, bypass its security, or abuse the API (for example by overloading it or using it to reach systems you have no right to reach);
- use the Open Graph checker to probe, scan or map systems you have no right to probe, to send repeated requests to a site that is not yours, or to get around its limits or its check that you are a person;
<!-- feature:no-pdf -->
- get around quotas or rate limits, for example with multiple free accounts, or remove, hide or crop out the small mark on Free-plan images;
<!-- /feature:no-pdf -->
<!-- feature:pdf -->
- get around quotas or rate limits, for example with multiple free accounts, or remove, hide or crop out the small mark on Free-plan images or the footer line on Free-plan and free-tool PDFs;
<!-- /feature:pdf -->
- create deepfakes, or use a real person's face, name or likeness without their consent;
- resell the service as your own competing image-rendering service.

We may remove content and suspend or close accounts that break these rules. Where the problem is not urgent we will contact you first and give you a chance to fix it. Where it is urgent (for example phishing or an attack on the service) we may act immediately and tell you afterwards.
<!-- feature:pdf -->

Counterfeit and misleading documents are always urgent. When we receive a report that the service was used to make one, we suspend the API keys and the account involved straight away, look into the report, and tell you afterwards.
<!-- /feature:pdf -->
<!-- feature:batch -->

## 4a. Verification pages

When you issue documents with verification, each document gets a record and a public page that anyone with its link or its printed QR code can open. The page shows the recipient, title, achievement, issuer name and date as you entered them, whether the record is valid or revoked, and the domain of the email address you sign in with (or, for a public email provider, that the account has a personal email address). By issuing a verified document you confirm that you are allowed to publish those facts, including the recipient's name, and that the recipient knows the page exists.

The page confirms only that your account created the record. We do not check who you are, whether you may issue the document, or whether its facts are true, and the page says so. You are responsible for revoking a record that is wrong or no longer valid. A revoked record is shown as revoked for [[batch.revokedRetentionDays]] days and is then deleted; all records are deleted with your account.

Anyone can report a record from its page. A record reported as false or misleading is handled like a counterfeit document (section 4): while we look into it, the records of the account involved are not shown.
<!-- /feature:batch -->
<!-- feature:ai -->

## 4b. AI images

The outputs of the AI image tools are made by Black Forest Labs' FLUX.2 [klein] model, run by Cloudflare Workers AI.

You may not use the AI image tools to make, or to try to make:

- nudity or sexual content;
- the face of a real person, a face swap, an avatar or any other likeness of a person;
- the logo or mark of a brand that you do not own or may not use;
- documents, identity documents or anything that resembles a verification document, such as a passport, an ID card, a driving licence, a certificate, a ticket, a badge, or a bank or utility statement;
- anything that impersonates a person, a brand or an organisation;
- QR codes that mislead people about where they lead, or that lead to phishing, malware or any other page made to deceive or harm the people who scan them.

When you upload a logo or a reference image, you promise that it is yours or that you have the right to use it in this way, and that it shows no person, no face, no document and no logo of a brand you do not own.

Each background picture is checked automatically before it is used, and each QR code is read back by a decoder before you get it. These checks can miss things, so look at an image before you use it. A QR code that passed our check is not guaranteed to scan on every device, camera, printer or screen: test it before you print it.

A background drawn by the model may look like pictures it draws for other people, and we do not promise that it can be protected by copyright.

We may refuse to make an image, remove an image or a QR code made with the service, and suspend or close an account that breaks these rules. Section 4 applies to how we act: where the matter is urgent, such as a QR code that leads to phishing or malware, we may act at once and tell you afterwards. Anyone can report an AI image or a QR code made with the service, from the tool page or at <[[site.supportEmail]]>, and we look into every report.
<!-- /feature:ai -->

## 5. Your content and ours

**Your content stays yours.** You own your templates, the fonts and images you upload or reference, the data you send to be rendered, and the images<!-- feature:pdf --> and other files the service produces for you.<!-- /feature:pdf --><!-- feature:no-pdf --> the service produces for you.<!-- /feature:no-pdf -->
<!-- feature:toolkit -->

**Files you send to the PDF toolkit** stay yours too. We use them only to make the result you asked for, while the request runs, and do not keep them. The result is stored like your other documents.
<!-- /feature:toolkit -->

**You give us the permission we need to run the service.** That is a non-exclusive, worldwide licence to host, copy, process, render, cache and deliver your content, only for the purpose of providing the service to you. It ends when the content is deleted from the service, apart from copies that remain for a short time in caches and backups.

**You are responsible for your content.** You confirm that you have the rights needed to use every font, image, logo and piece of text in your cards, and that your content follows section 4.

**The service is ours.** The [[site.name]] site, software, documentation and starter templates belong to [[legal.name]]. You may use the starter templates, changed or unchanged, in your own cards, on any plan. You may not copy the rest of the service or present it as your own. The open-source libraries the service uses remain under their own licences.

## 6. Plans, quotas and what counts as an image

- **Free:** [[plan.free.images]] images per month. Free-plan images carry a small mark in one corner<!-- feature:ai -->, except Roblox shirt and pants templates<!-- /feature:ai -->. When the monthly allowance and any top-up you bought are used up, new images are not rendered until the next month: it is a hard stop, and nothing is charged automatically.
- **Starter:** [[plan.starter.price]] per month, [[plan.starter.images]] images per month.
- **Pro:** [[plan.pro.price]] per month, [[plan.pro.images]] images per month.
- **Top-up (optional):** [[topup.price]] for [[topup.images]] extra images, available on [[topup.plans]]. A top-up is only ever bought by you, by hand. It is never billed automatically. Top-up images are used after your monthly allowance runs out and stay valid for [[topup.validDays]] days from purchase. A top-up adds images; it does not change your plan, and Free-plan images keep their mark.<!-- feature:pdf --> While you hold top-up images, PDFs you make on the Free plan are not paused by the daily limit on free PDF rendering<!-- /feature:pdf --><!-- feature:batch -->, except the "Preview row 1" check in the Bulk documents tab of your dashboard, which the free PDF tool makes<!-- /feature:batch --><!-- feature:pdf -->.<!-- /feature:pdf -->

**What counts as one image:** one image is one newly rendered output, in one size and format. Once rendered, an image is cached and served again without counting for the cache period of your plan: [[plan.free.cacheDays]] days on Free, [[plan.starter.cacheDays]] days on Starter and [[plan.pro.cacheDays]] days on Pro. After that period, or if the content of the card changes, it is rendered and counted again.

<!-- feature:pdf -->
**What a PDF counts as:** a PDF of 1 to [[pdf.basePages]] pages counts as [[pdf.baseUnits]] images, and every further [[pdf.extraPagesPerUnit]] pages started count as one more, up to [[pdf.maxUnits]] images for the longest PDF of [[pdf.maxPages]] pages. A PDF is taken as one block, from your monthly allowance or from a single top-up, never split between them; if neither has enough left, it is not rendered or not delivered, and nothing is charged. Like images, a PDF is stored for the cache period of your plan and served again without counting, and a failed render is not counted. To keep the service available to everyone, the time our renderer spends on your PDFs is limited per day, as the PDF documentation describes; renders that fail use that time too, but are never counted as images. PDFs made on the Free plan carry the line "[[pdf.freeMark]]" in the footer of every page.

<!-- /feature:pdf -->
<!-- feature:batch -->
**Bulk documents:** each document of a batch counts like a PDF of its pages when it is made. A batch is accepted only when at least [[pdf.baseUnits]] images per row are left; if the images run out during a batch, the remaining documents are not made and nothing is charged for them.

<!-- /feature:batch -->
<!-- feature:toolkit -->
**PDF toolkit:** a result counts one image for each started block of [[toolkit.pagesPerUnit]] pages, at least one, taken as one block; a split counts each file it makes; listing a form's fields counts nothing. Every request that succeeds counts, also when it repeats an earlier one. Results made on the Free plan carry the line "[[pdf.freeMark]]" on every page.

<!-- /feature:toolkit -->
<!-- feature:linkcards -->
**Cards from links:** a card made from a page counts as one image, like any card. Reading the page does not count as an image.

<!-- /feature:linkcards -->
<!-- feature:charts -->
**Chart images:** a chart counts as one image the first time it is drawn for your account, in each format. When its stored copy has expired, it is drawn again without counting for [[charts.chargeMemoryDays]] days from that count. The free chart maker pages count nothing, store nothing and always carry the Free-plan mark.

<!-- /feature:charts -->
<!-- feature:email -->
**Personalized email images:** each distinct set of open-field values is one image, counted when it is first rendered, from the allowance of the account that owns the site. Each site can render only a limited number of new ones per day; the documentation lists the numbers.

<!-- /feature:email -->
<!-- feature:ai -->
**AI images:** a full-size AI image counts as [[ai.creditsPerImageImages]] when it is made: a cover, a newsletter header, a QR code, a game icon, a Roblox shirt or pants template, each finished cover of a batch and the first view of a signed cover URL. A game thumbnail counts as [[ai.thumbnailCreditsImages]], taken together from the monthly images or from one top-up. If an error on our side, or our server stopping, keeps an image from being counted when it is made, it is not counted, shown in your dashboard or served at that time. A cover of a signed cover URL or of a batch is then counted once, and shown from then on, if a later view of that URL or a later try of the batch charges it; if the account has no credit left for it then, the cover is deleted instead. Any other such image is never counted or shown. An image still not counted is deleted by our daily clean-up after it is [[ai.unpaidKeepDays]] days old. A later view of that signed cover URL, or a later try of that batch item, then makes a new cover, when one can be made at that time, and it is counted once, like a first view. [[ai.paidByText]] Previews, and requests that are refused or fail, are not counted. A request whose answer does not reach you, because the connection closed or your software stopped waiting, continues on our side: it counts if it finishes, and its image is then in the AI images tab of your dashboard. If it stops before it finishes, it is not counted. A request that answers with an error from our side after its image was counted also counts; that image is in the AI images tab too. AI images made on the Free plan carry its small mark, except Roblox shirt and pants templates.

<!-- /feature:ai -->
<!-- feature:office -->
**Office files converted to PDF:** each Word, Excel or PowerPoint file converted to PDF on our tool pages counts as [[office.creditsImages]], whatever its number of pages, from your monthly allowance or a top-up, and only once its PDF is made. A file that cannot be converted, or whose PDF would have more than [[office.maxPages]] pages, counts nothing; after [[office.maxUnchargedPerDay]] such files in one day (UTC), your account can convert no more files until the day ends. The PDF is not stored: it is sent to you once, and a PDF whose download does not reach you, for example because the connection broke, still counts.

<!-- /feature:office -->
Unused monthly images do not carry over to the next month. We do not charge overage fees: when a paid plan's allowance and any top-ups are used up, new images are not rendered until the next billing period, a top-up or an upgrade. Prices are in US dollars and exclude tax<!-- feature:no-whop -->, which Paddle adds at checkout where it applies.<!-- /feature:no-whop --><!-- feature:whop -->. Any sales tax or VAT that Whop calculates for your location is added at checkout, and you see the total before you pay.<!-- /feature:whop -->

## 7. Payment

<!-- feature:no-whop -->
Our order process is conducted by our online reseller Paddle.com. Paddle.com is the Merchant of Record for all our orders. Paddle provides all customer service inquiries and handles returns.

Paddle handles payments and taxes. Your purchase is made from Paddle, under [Paddle's buyer terms](https://www.paddle.com/legal/buyer-terms): Paddle charges your payment method, calculates, collects and remits any sales tax or VAT, and sends your receipt. These terms cover your use of the service itself. Paddle answers questions about orders, payments and receipts; questions about how the service works go to us at <[[site.supportEmail]]>. Refunds are described in our [refund policy](/refund).
<!-- /feature:no-whop -->
<!-- feature:whop -->
Payments are processed by Whop (whop.com). Whop acts as merchant of record solely in its capacity as payment processor (and, where Whop is responsible for the sales tax or VAT on your purchase, for that tax) and appears on your card or bank statement; [[legal.name]], trading as [[site.name]], is the seller and supplier of the service and is named on your receipt. Your payment is also covered by [Whop's buyer terms](https://whop.com/buyer-terms/).

These terms cover the service and your purchase of it. Questions about the service, your orders and refunds go to us at <[[site.supportEmail]]>. Refunds are described in our [refund policy](/refund).
<!-- /feature:whop -->

## 8. Renewal and cancellation

Starter and Pro are monthly subscriptions. They renew automatically each month, at the price shown when you subscribed, until you cancel.

<!-- feature:no-whop -->
You can cancel at any time from your dashboard or from the link in your Paddle receipt email. When you cancel:
<!-- /feature:no-whop -->
<!-- feature:whop -->
You can cancel at any time from your dashboard (Manage subscription) or from Orders in your Whop account. When you cancel:
<!-- /feature:whop -->

- you keep your paid plan until the end of the period you have already paid for;
- you are not charged again;
- after that, your account returns to the Free plan. It is not deleted.

<!-- feature:no-whop -->
**Changing plan.** You can switch between Starter and Pro from your dashboard, and the change takes effect at once. For an upgrade, Paddle charges the price difference for the rest of the current billing period, and that period's image allowance grows in proportion to the time left. A downgrade is not charged or credited: you keep the images of the current period, and the lower price applies from your next renewal. Switching back up within the same period adds images only where the time left pays for more than the period already has; otherwise it is not charged.
<!-- /feature:no-whop -->
<!-- feature:whop -->
**Changing plan.** To upgrade from Starter to Pro, buy Pro from your dashboard: Pro starts at once and is billed in full from that day, and we set your Starter membership to end at the end of its current period, so that it doesn't renew. If a Starter renewal is charged anyway, we cancel the membership and refund that renewal. The unused part of the Starter period isn't refunded automatically; ask us if you want it back. To move from Pro to Starter, cancel Pro; when it ends, choose Starter. Your account has one plan at a time: a second plan paid for while one is active (through an old checkout link, say) does not change it, and you can ask us to refund it.
<!-- /feature:whop -->

If we change the price of a plan you are subscribed to, we will tell you by email before the new price applies to you, and you can cancel before it does.

## 9. No uptime guarantee; provided as is

We work to keep the service fast and available, but we do not offer an uptime guarantee or a service-level agreement. The service is provided "as is" and "as available". It may be interrupted, slow or unavailable at times, including because of the providers it depends on.

We do not promise that the service will be free of errors, that every piece of HTML and CSS will render the way a browser would render it, or that it will be suitable for a particular purpose that we have not described. If a social-card image is critical to you, keep a static fallback image.

## 10. Limits on our liability

In plain terms:

- We are not liable for indirect or consequential losses, such as lost profit, lost revenue, lost data or lost business, arising from your use of the service or from not being able to use it.
- Our total liability to you for everything connected with the service is limited to the amount you paid for the service in the 12 months before the event that caused the claim.
- You are responsible for claims that arise from your content or from your breach of these terms.

Nothing in these terms limits liability that cannot legally be limited, such as liability for fraud or for deliberate wrongdoing, and nothing here removes rights that the law gives you and that cannot be waived by contract.

## 11. Suspension and termination

You can stop using the service and ask us to delete your account at any time by emailing <[[site.supportEmail]]>.

We may suspend or close an account that breaks these terms, that puts the service or other customers at risk, or where the law requires it. Unless the matter is urgent or we are legally prevented from doing so, we will tell you why and give you a chance to respond. If we close a paid account for a reason other than a breach of these terms, the unused part of the current paid period will be refunded through <!-- feature:no-whop -->Paddle<!-- /feature:no-whop --><!-- feature:whop -->Whop<!-- /feature:whop -->.

When an account is closed, its signed URLs and API keys stop working and its content is deleted as described in the [privacy policy](/privacy).

## 12. Changes to the service and to these terms

We may change, add or remove features. If we plan to remove something that paying customers rely on, or to shut the service down, we will give reasonable notice by email.

We may also update these terms. The date at the top shows the latest version. If a change is significant, we will email account holders before it takes effect. If you do not agree with a change, you can cancel; continuing to use the service after the change takes effect means you accept the new terms.

## 13. Governing law

These terms are governed by the laws of [[legal.governingLaw]]. If you use the service as a consumer, this choice does not take away any protection given to you by the mandatory laws of the country where you live, and you keep any right you have to bring a claim in the courts of that country.

If one part of these terms turns out to be unenforceable, the rest still applies.

## 14. Contact

Questions about these terms: <[[site.supportEmail]]>, or by post to [[legal.name]], [[legal.address]].
