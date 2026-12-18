# Paid and team email signature products: prices, free/paid line, complaints, size tools

Research date: 2026-12-15. Angle: paid and team products. Written for the person who will build the Link To Card signature generator.

## 0. Read this first: what could and could not be opened

This session's network allowlist does not include any signature vendor, nor Trustpilot, G2, Capterra, the Chrome Web Store or the Google Workspace Marketplace. Both `curl` (proxy 403) and WebFetch (`ENOTFOUND`) were refused for wisestamp.com, mysignature.io, newoldstamp.com, syncsignature.com, signaturehound.com and exclaimer.com, and the environment's allowed-host list confirms none of the others is allowed either. I did not try to change network settings.

So the evidence in this file has only three grades:

| Label | Meaning here |
| --- | --- |
| **opened** | I loaded the page and read it. Only `trustmrr.com` (startup pages and their `.md` versions) and `learn.microsoft.com`. |
| **read-in-code** | Read in the Link To Card repository (`README.md`, `src/billing/plans.ts`). Nothing was edited. |
| **search-summary** | Came back from the web search tool as a summary with a result URL. I did NOT open the URL. Prices and quotes with this label can be stale, paraphrased or wrong. Where two sources disagree I show both. |
| **inferred** | My own arithmetic or reasoning from the above. |

Nothing in this file is "measured": I could not run any competitor's generator, so no competitor output was byte-counted by me. No account was created anywhere and no personal data was sent anywhere.

Consequence for the builder: **every vendor price below must be re-checked on the vendor's own pricing page before it is printed on a Link To Card page** (comparison table, "vs" page, blog post). Treat this file as a map, not as citable fact, except for the rows marked opened.

---

## 1. Payment-verified revenue (trustmrr.com, opened)

Source pattern: `https://trustmrr.com/startup/<slug>` and `https://trustmrr.com/startup/<slug>.md`. TrustMRR states revenue is "calculated from the startup's real payment records, retrieved directly from the payment provider through an API key". Profile text (description, pricing model) is founder-written, not verified. All read 2026-12-15.

How found: downloaded `https://trustmrr.com/startup-sitemap.xml` (14,257 slugs) and filtered slugs containing sign / sig / stamp / mail. Email signature tools found: 6. Slugs checked and discarded as not email signature tools: `signature-app` (PDF signing iOS app), `handwritten-signature-generator`, `osig` (OG images), `sigship-by-zoof04` (security CLI), `signique`, `signo`, `sigryn`, `signwith`, `signquick`, `signstamp`, `thesigil-id`, `sign-pdf-electronic-signature`, `flo-sign`, `sahi-esign`. Not on TrustMRR (no slug): WiseStamp, MySignature, Newoldstamp, Signature Hound, BulkSignature, Scribe, Gimmio, Bybrand, Signitic.

| Product | Site | Payment provider | All-time | Last 30 days | Last 12 months | MRR / active subs | Founder-stated pricing (unverified text) | Notes |
| --- | --- | --- | ---: | ---: | ---: | --- | --- | --- |
| SyncSignature | syncsignature.com | Paddle | $44,922 | $4,367 | $34,193 | MRR $2,839; 136 active subscriptions | "Free plan available, Solo: $6/mo, Teams: $15/mo for up to 5 users, then $2 per user per month, custom pricing for agencies." | Founded 2023-11-22, India, team 2-5, "Estimated user count: 40,000", domain rating 50. Marketing channels: content marketing, blog, SEO. |
| esigna | esigna.app | Dodo Payments | $929 | $416 | $929 | MRR $0; 0 subscriptions (one-time sales) | "Free: $0, Signature plan: $9 once (launch price until October 31, then $19)" | 1 person, Belize, Next.js + Supabase + Clerk. Value proposition: "A professional email signature, made in minutes." Problem solved: "Easily create a professional email signature without design skills or sign-up." |
| Sigmint | sigmint.app | Creem | $48.00 | $0.00 | $48.00 | none | "Free (full signature, small "Made with Sigmint" line). Pro: $12 one-time, lifetime — premium templates, custom brand colors, no footer. 14-day money-b[ack]" (text cut off on the page) | Founded 2026-07-31, France, 1 person. 30-day visitors 46; 30-day Google Search impressions 9,034. Description: "Free email signature generator that actually renders in Outlook, Gmail and Apple Mail. No signup, no watermark — everything is generated in your browser. 22 templates, one-time $12 Pro, no subscription." |
| HTMLEsignature | htmlesignature.com | Polar | $35.69 | $0.00 | $35.69 | none | "Free: 10 credits, Starter Pack: $9.99/100 credits, Pro Pack: $29.99/400 credits" | "Email Signature Generator with AI". Founded 2025-12-30. 204 visitors in 30 days. |
| MailSign | mailsign.online | Dodo Payments | $3.57 | $0.00 | $3.57 | none | "Free forever plan available" | "Mailsign is a trackable email signature generator." France. |
| EmailSign | emailsign.app | Stripe | $0 | $0 | $0 | "No active subscriptions" | none given | "Email marketing signature app". Founded 2026-02-28, Belgium. |

SyncSignature monthly verified revenue, 2026 (opened): Jan $1,315; Feb $474; Mar $3,149; Apr $4,030; May $1,741; Jun $5,997; Jul $4,761; Aug $2,158; Sep $2,528; Oct $2,173; Nov $4,678; Dec to the 15th $695. Largest single day in the last 30: 2026-11-18, $2,592.

esigna monthly verified revenue (opened): 2026-07 $5.95; 2026-10 $390; 2026-11 $401; 2026-12 to the 15th $132. Daily amounts in the last 30 days cluster at $9.00, $9.02, $9.37, $12.48, $18.98, $19.00, $19.00, $27.40, $28.03, $28.31, $36.99, $37.33, $37.96, $46.99, $76.04 (15 days with sales out of 30; the rest $0.00). These fit sales at $9 and $19 plus tax or multiples (inferred).

What this tells the builder (inferred):
- The only payment-verified money in this niche on TrustMRR is (a) a team product with subscriptions (SyncSignature, about $2.8k MRR after 3 years, lumpy months that look like annual or lifetime purchases) and (b) a one-payment product (esigna, about $400 a month at $9 to $19 a sale, so roughly 20 to 45 sales a month).
- Sigmint has almost exactly the positioning the owner described ("actually renders in Outlook", no signup, no watermark, one-time price) and made $48 in 4.5 months with 46 visitors a month. **The offer alone does not sell; traffic does.** esigna's domain rating is 34, Sigmint's is not shown, SyncSignature's is 50.
- SyncSignature: $2,839 MRR / 136 subscriptions = about $20.9 per subscription per month (inferred), i.e. the paying base is small teams, not solo users at $6.
- Gap: TrustMRR landing-page screenshots are hosted on a CloudFront domain that is not allowed, so the pricing sections on those screenshots were not read.

---

## 2. Vendor by vendor

Evidence for everything in this section is **search-summary** unless a line says otherwise. Result URLs are given so the builder can open them from a machine that is allowed to.

### 2.1 Single-user and small-team generators

**WiseStamp** (wisestamp.com/pricing, support.wisestamp.com)
- Prices: Pro+ $9/month billed annually (about $108/year), described as for individuals and micro-teams, up to 10 members at $2 each. Business tiers are a base fee plus $1 per employee per month: Basic $19, Grow $49, Platform $189; Enterprise custom. One source says every tier is billed annually. Older listings (Capterra, Software Advice): Basic $19, Grow $49, Advanced $179.
- Free tier: sources disagree. G2 (Nov 2026 page) says no permanent free plan, 14-day trial. WiseStamp's own support article title "WiseStamp plans and upgrades" is summarised as: legacy plans "(such as Free, Pro, Legacy Basic, Plus, Legacy Enterprise, and Legacy Teams) are no longer available for purchase". A few review sites still describe a $0 personal-webmail tier with WiseStamp branding. Trial signatures reportedly carry a WiseStamp mark.
- Paid line: branding removal starts at Pro+. Google Workspace and Microsoft 365 sync from Basic. Server-side deployment only on Platform and Enterprise (one comparison site).
- Limits mentioned: a reviewer cites a 150 KB banner file limit; a WiseStamp support article allows up to 350 KB per image; a WiseStamp guide says keep images under 100 KB; WiseStamp's "signature too long" article gives 10,000 characters for Gmail and 8,000 for Outlook (another WiseStamp page: 8,192 for new Outlook/365, 10,000 classic).
- Focus: was single-user, now pushing teams. Billing: annual subscription.
- URLs: https://www.wisestamp.com/pricing/ , https://support.wisestamp.com/en/articles/12561425-wisestamp-plans-and-upgrades , https://www.g2.com/products/wisestamp/pricing , https://support.wisestamp.com/en/articles/12561481-how-to-fix-the-signature-too-long-error

**MySignature** (mysignature.io/pricing)
- Prices (most recent aggregator reading): Professional Core $6/month, Professional Connect $7/month, Teams Standard $2.40/user/month with a 5-user minimum; Professional and Teams billed annually (one source: teams yearly or quarterly). $1.50/user at 50 seats (one source). Older listings: Pro $12/month, Pro Plus $18/month flat; "$4/user/month billed monthly".
- A Trustpilot reviewer mentions a USD $79 renewal charge (fits an annual single-user plan; inferred).
- Free tier: one basic signature per email address; described by one reviewer as "extremely limiting".
- Paid line: "No branding from MySignature", signature analytics, banner gallery, Gmail open tracking on the higher tier.
- A Trustpilot complaint says "A former single-use purchase option was removed" (summary wording).
- Chrome extension "Email Signature & Email Tracker. MySignature": 4.7/5 on the Chrome Web Store (count not readable).
- URLs: https://mysignature.io/pricing , https://support.mysignature.io/en/collections/3781966-mysignature-pricing-model , https://www.trustpilot.com/review/mysignature.io

**Newoldstamp** (newoldstamp.com/pricing)
- Prices: about $1.80 per signature per month billed annually, minimum 5 signatures; "Team plan $109 a year, billed annually, for five signatures" (5 x $1.80 x 12 = $108, consistent; inferred). Custom pricing from 200 signatures. One aggregator: page shows annual billing only. Older listings: Starter $6/month incl. 5 signatures, Branding $8, Marketing $11.
- Free tier: a "free signature generator"/free editor "with a bit of limited functions" (support article title "How to use Newoldstamp for free"); 7-day trial with all features, but one review says trial signatures cannot be used until upgrade.
- Paid: central management, Google Workspace and Microsoft 365 integrations, banner campaigns with scheduling and targeting, analytics (impressions, link and CTA clicks).
- Focus: teams and marketing. Priced per signature, not per user. Billing: annual.
- URLs: https://newoldstamp.com/pricing/ , https://support.newoldstamp.com/en/articles/5890242-how-to-use-newoldstamp-for-free , https://www.capterra.com/p/150779/Email-signatures/pricing/

**SyncSignature** (syncsignature.com/pricing)
- Prices: Solo $6/month (opened on TrustMRR as founder text; TrustRadius says $60/year single user). Teams: three different readings: "$15/mo for up to 5 users, then $2 per user per month" (TrustMRR founder text, opened); "$10/month or $2.00/user billed annually for 5 users" (aggregator); "$2.50 per user per month (billed yearly)" (TrustRadius). A lifetime-deal page exists at https://syncsignature.com/lifetime-deal/ (price not established).
- Free tier: "one professional signature template, unlimited signature edits, profile picture maker, social media icons, copy/paste install"; "forever free, no credit card required". Solo adds "no SyncSignature branding", so free output is branded (inferred).
- Focus: both. Revenue: see section 1.

**Signature Hound** (signaturehound.com)
- History matters here: free from January 2021; the page https://signaturehound.com/subscriptions says "starting Monday, June 17, 2024, Signature Hound will no longer be a free service", citing growth that "strained resources, leading to occasional reliability issues and server congestion"; existing users were offered a lifetime 50% discount before that date.
- Current prices: conflicting. A community-maintained docs repository (github.com/devalok-design/signaturehound-ai-docs, said to be verified 2026-06-02) lists "Basic: $2.99/mo or $28/yr (20% off) · Plus: $5.99/mo or $57/yr (20% off) · Pro: $21.99/mo or $211/yr (20% off)", plus a Free plan for one signature design described as "editable for 0 days" next to a 30-day trial. Older aggregators: Basic $4 or $5, Pro $8 or $10, Studio $50. The search index still shows https://signaturehound.com/pricing with the title "Now completely free", which contradicts the above and is probably a stale 2021 page (inferred, low confidence).
- Their own help page https://signaturehound.com/missing-images starts by asking whether you have a plan, "since Signature Hound is no longer a free service" (summary wording). In other words hosted images stop being a given when the plan lapses.
- White-label (no branding) only on Pro, few templates (one review site).
- Focus: single user and designers sharing a design. Billing: monthly or yearly.

**Gimmio (formerly ZippySig)** (gimm.io)
- Prices: per signature. Business about $4/month or $28/year per signature ($2.33/month effective); Agency $10/month or $70/year for 10 signatures; bundles up to 1,000 signatures; one source reports "$7 once for a single signature, with no subscription". 7-day trial. Whether a permanent free tier exists is unclear.
- Focus: individuals, designers, agencies. Billing: monthly, yearly, possibly one-off.

**Bybrand** (bybrand.io/pricing)
- Prices: Base plan $8/month including up to 10 signatures; additional signatures $0.80/month each; "automation" $0.50/month per employee. 14-day trial, no card. No free plan.
- Has a "Signature test" page (https://www.bybrand.io/manager/signature-test): quick preview plus "Test by email", unlimited test sends. It tests rendering, not size.
- Focus: small teams and agencies; integrations (Zoho, Freshdesk and similar). Billing: monthly.

**esigna** (esigna.app): see section 1. Search adds: no sign-up, about 29 templates, dark mode preview, HTML export, "adds no badge or link of its own", "every paid plan is one payment, never a subscription". Page title: "Free Email Signature Generator, Pay Once, No Subscription".

**Sigmint** (sigmint.app): see section 1.

Other one-payment entrants seen only as search results (search-summary, none opened): StackBloom Signature "$29 lifetime access" (https://www.stackbloom.io/signature/pricing); "$9 lifetime for 28 templates"; "$9.99 one-time, no subscription"; "$19 one-time for one personal signature"; one page offering an optional Pro "$9 once, not monthly — with 15 premium templates, hosted photo uploads, and a per-client export pack" (attribution among copysignature.com / signforge.net / signaturefox.com not established). Observed one-payment price points: **$7, $9, $9.99, $12, $19, $29**.

### 2.2 Team and central-deployment products

**Exclaimer** (exclaimer.com/pricing): Starter $0.90, Standard $1.45, Pro $1.75 per user per month, billed annually, 10-user minimum, 14-day trial; Enterprise custom. Starter is limited to one template; Standard adds banner management and campaign scheduling; Pro adds advanced scheduling. Server-side and client-side deployment for Microsoft 365 and Google Workspace. 50 users on Starter = about $540/year (inferred from a pricing-page simulator figure). Trustpilot 4.5 from 242 reviews; Capterra 4.5 from 595.

**CodeTwo Email Signatures 365** (codetwo.com/email-signatures/pricing): about $1.36/user/month on monthly billing at the smallest tier, about $1.22/user/month annual at 10 to 25 licences, $0.81/user/month at 500 licences; 10-user minimum; yearly plan 10% discount. Microsoft 365 only. Free trial, no free plan. G2 about 1,740 to 1,800 reviews, 4.8; Capterra 4.9 (534).

**Opensense**: Signature $1, Pipeline $3, Complete $5 per user per month, with a "$350/mo. minimum + service plan" on the official page and $500/month cited elsewhere. No free trial (G2).

**Signitic**: free up to 20 users (one source says 19) with Signitic branding; Standard EUR 1 per user per month; "all plans are billed per active user per month, with an annual commitment" except Free. Also publishes a free "Signature Scanner" (section 5).

**Scribe** (scribe-mail.com/pricing): Free for 1 to 2 users, one template, "Made with Scribe" watermark; Business "From $2.00 per user per month billed annually, or $2.50 billed monthly, for 3 to 99 users", example "a 30-user team pays $68.00 per month"; Enterprise for 100+. 14-day trial, no card. Only users with an assigned signature are billed; aliases are free. Older listings show a flat $20/month Business plan.

**Xink**: 10-licence minimum; $11/month for 10 users ($1.10/user), $52 for 50, $93 for 100, $123 for 150, $142 for 200; above 300 custom quote; monthly or annual. No free plan. Enforces 300 KB and 800 px maximum width per uploaded image (section 5).

**BulkSignature** (Google Workspace focus): about $1/user/month or $0.80 billed annually, minimum 10 users; Capterra lists $1.10. 14-day trial, no free plan. Pricing page is a calculator.

**Letsignit**: about $1 to $2 per user per month on annual billing; pricing page titled "Two plans designed to fit your organization"; older TrustRadius note of a $60/month minimum; Enterprise custom. Has the **weight gauge** (section 5).

**Rocketseed**: Signature $1 per sender per month, Campaign $2.50; minimum monthly spend $50 to $75 depending on source; Capterra 2026: $1.25 per user per month. All mail is routed through Rocketseed (one source).

**Templafy**: no public price at any tier; quote only, by users and solution.

**Crossware**: about $1 per user per month; $0.57 per user at 500 users; 30-day trial; quote-led.

Newer or smaller names that surfaced in search results (none opened, not researched further): Signatoro, SigHQ, autosignature.com, SigStudio (presents itself as the successor of Email Signature Rescue), mailsigcraft.com, atomsignatures.ca, SignatureFox, SignForge, copysignature.com, emailsignaturegenerator.ai, adtosign.com, kapa99.com, Patronum, gSignature, SignatureSatori, mail-signatures.io, Signite, SignUseWise, Revo "Free Signature Manager for Gmail", Mailbutler (from $5/user/month, broader email tool), HubSpot's free generator.

### 2.3 Where the free/paid line sits (pattern across vendors, inferred from the above)

| Feature | Typical position |
| --- | --- |
| One basic signature, copy and paste HTML | Free almost everywhere that has a free tier (MySignature, SyncSignature, Newoldstamp editor, Scribe up to 2 users, Signitic up to about 20 users, Sigmint, esigna) |
| Removal of vendor branding / watermark | First paid step: WiseStamp Pro+ ($9/mo), SyncSignature Solo ($6/mo), Sigmint Pro ($12 once), Scribe Business, Signitic Standard, Signature Hound Pro (white label) |
| More templates, custom colours | Paid (Sigmint Pro, esigna paid, WiseStamp) |
| Hosted images | Bundled with the account; at Signature Hound explicitly tied to an active plan |
| Banners and campaigns, scheduling | Mid tier (Exclaimer Standard, Newoldstamp Marketing, Rocketseed Campaign $2.50) |
| Click or open analytics | Mid to top tier (MySignature higher tier, Newoldstamp, Opensense Pipeline $3) |
| Team management, departments | Team plans with 5 or 10 seat minimums |
| Central deployment to Google Workspace / Microsoft 365 | Team plans; server-side only at the top (WiseStamp Platform $189 base; Exclaimer, CodeTwo core feature) |
| Size measurement or optimisation | Not a priced feature anywhere I found. Letsignit includes a gauge in its paid editor. |

Billing models seen: annual-only subscriptions with seat minimums (the enterprise set), monthly/annual per signature (Newoldstamp, Gimmio, Bybrand), monthly/annual per user (the rest), one payment (esigna, Sigmint, StackBloom and similar), credits (HTMLEsignature).

---

## 3. Complaints

All quotes below are **search-summary**: text as returned by the search tool, attributed to the review page URL shown. I could not open the review pages, so wording may be slightly altered and I cannot give star ratings or dates per quote. The four Microsoft Q&A threads are **opened** and their quotes are verbatim from the page.

### 3.1 Billing, auto-renewal, cancellation, refunds

- WiseStamp, Trustpilot (https://www.trustpilot.com/review/wisestamp.com , pages 2 to 6): "WiseStamp only allows you, per their fine print, to cancel a subscription 14 days after it renews." / "I canceled ONE YEAR ago and you charged me and I canceled." / "there's no cancelation button in the dashboard" / "won't refund my money- over $100 both times" / "continue to deny the mistake and refuse a refund". One reviewer: cancelled in 2023 and still billed about $72 a year. Trustpilot's own summary: "frustrating issues with unexpected subscription renewals and difficult cancellation processes". WiseStamp replies exist ("we'll be happy to make it right and refund any charges").
- WiseStamp, Capterra (https://www.capterra.com/p/153237/WiseStamp/reviews/): unclear annual renewal and refund terms; a charge continuing after a cancellation request.
- WiseStamp, Google Workspace Marketplace (https://workspace.google.com/marketplace/app/email_signature_management_for_google_wo/842844122024): a 2024 review says the app is "designed to confuse people into paying for unnecessary subscription accounts"; another says it "periodically disappears and then prompts for a paid plan on reinstall" (summary wording).
- MySignature, Trustpilot (https://www.trustpilot.com/review/mysignature.io): cancelled "within minutes" of a USD $79 renewal and was refused a refund until posting publicly; another refused a prorated refund a week after signing up; another "received no renewal notice". Company reply: refund denied because it was "a recurring payment on an active subscription".
- Newoldstamp, Trustpilot (https://www.trustpilot.com/review/newoldstamp.com): 1-star review titled "Refusing to refund"; auto-renewed for a year the customer no longer wanted. G2's cons summary also lists billing and refund problems. Company does not reply to negative reviews there.
- Exclaimer (Capterra, G2): "around 8% yearly increase"; licence downsizing "only during the upcoming annual renewal".
- Signature Hound: free to paid on 2024-06-17. SyncSignature Trustpilot reviewer (https://www.trustpilot.com/review/syncsignature.com): "I used to use Signature Hound, but then they started charging every month." LowEndTalk thread title: "Email signature hosting options after Signature Hound killing free service" (https://lowendtalk.com/discussion/194958/).
- Newoldstamp, Capterra: monthly per-user cost called "very ticky tack".

### 3.2 Signature disappears, does not insert, sync trouble

- WiseStamp, Chrome Web Store (https://chromewebstore.google.com/detail/wisestamp-email-signature/pbcgnkmbeodkmiijjfnliicelkjfcldg/reviews , rating 3.9; a stats site says 1,620 ratings): "the signature is simply gone"; "no longer automatically inserts the signature"; "every time Chrome is updated, this app stops working"; "the button doesn't show on my gmail or outlook any more"; "only one of my six signatures will work on Gmail".
- WiseStamp, G2: signatures "sometimes glitch or unexpectedly disappear from employees' accounts". Capterra: signatures "becoming unassigned"; "paid version stopped working with no changes"; trial signatures reappearing in Gmail after removal.
- MySignature, Chrome Web Store / G2: existing Gmail signatures made outside the app became inaccessible after enabling the extension; extension would not connect while a personal Gmail was logged in; a separate MySignature account needed per email address.
- Newoldstamp, G2: has to "resync with Google Suite fairly often" (summary wording).
- Letsignit, G2/Capterra: wants "a more instantaneous update"; Outlook licence enrolment not automatic.
- Rocketseed, Capterra (https://www.capterra.com/p/171493/Rocketseed/reviews/): "once a month, the system has an error that wont allow the signature to populate and we have to contact rocketseed to fix".
- Workspace Marketplace: "three weeks (and counting) to activate a single seat"; difficulty uninstalling BulkSignature's Gmail app after switching.
- CodeTwo, Capterra: "unable to remotely disable native outlook signatures for smooth roll out".

### 3.3 Support slow or unhelpful

- WiseStamp: Capterra summary says the most common complaints concern customer support, slow or no responses; Chrome Web Store: "absolutely no customer service".
- MySignature Trustpilot: expensive, poor customer service. Newoldstamp Trustpilot: slow customer service. Exclaimer Trustpilot: 1-star "no way to contact them". Gimmio Trustpilot (https://ca.trustpilot.com/review/gimm.io , 2 reviews, 2.9): support's answer was essentially "Yes that's just how it is". CodeTwo Capterra: slower replies and time-zone delays on complex cases.

### 3.4 Breaks or looks different in Outlook and other clients

- WiseStamp, Capterra: "large gaps between lines" in Outlook Web App; problems on Outlook while Gmail worked.
- Gimmio: Trustpilot: signatures broke when pasted into Outlook and Gmail rejected the design as too complex. SpotSaaS reviewers: copying into Outlook changed the line spacing; font sizes shifted (px versus pt).
- Letsignit, Capterra: "a little glitchy on Outlook sometimes". Signitic, Capterra: performance limitations with the Outlook integration; formatting issues, limited support for mobile Gmail.
- MySignature: formatting issues in specific third-party clients; AppSumo reviewer: copied HTML differed by browser.
- Signature Hound's own plans page title carries a banner "Outlook & iOS issues".
- G2 review quoted second-hand on a competitor's page (sigstudio.app, July 2026): logos can look blurry or distorted in Outlook.

### 3.5 Images: not shown, shown as attachments, blurry, blocked

Opened (learn.microsoft.com Microsoft Q&A, verbatim):
- https://learn.microsoft.com/en-us/answers/questions/5747150/ (2026-01-29, New Outlook for Mac 16.105.2): "after updating the Outlook to version 16.105.2 on Mac, many users' email signature icons in the Outlook app are suddenly being added as an attachments". Answerer could not reproduce; "Reset Account" reported as working.
- https://learn.microsoft.com/en-us/answers/questions/1192510/ (2023-03-23, Outlook 2021): "my e-mail signature ... (an HTML signature with image + hyperlink on image) will show the attachment icon on sent e-mails even if these e-mails have no attachments." Never resolved: "The issue persists irrespective of which image I have as my signature."
- https://learn.microsoft.com/en-us/answers/questions/5548389/ (2025-09-08, New Outlook for Windows): "one or more of the images are not loaded. It's different images each time". "All images have been scaled down to a low file size (<100kb), saved as a JPEG, and inserted as an inline image". A commenter quotes Exclaimer support: "we can suggest using "hosted/linked" images instead within your signatures. Hosted or linked images aren't embedded in actual emails or signatures". Another commenter (2026-02-09): "I think new outlook re-renders images in signatures to reduce the file size".
- https://learn.microsoft.com/en-us/answers/questions/5493918/ (2025-07-26, Outlook on the web): see 3.6.

Search-summary:
- MySignature support article "Why are images added as attachments in Outlook" (https://support.mysignature.io/en/articles/6853526-why-are-images-added-as-attachments-in-outlook); CodeTwo KB "How to fix common image-related problems in signatures" lists images as attachments on Outlook for Mac and iOS; Xink has "Fix Blurry Images in Classic Outlook Email Signatures" (Outlook for Windows recompresses images on send; fix: export at 220 PPI or disable compression); Signature Hound "Issues with images not displaying" page.
- LowEndTalk: "several issues lately with serving images from Signature Hound's servers"; the poster was shrinking images to get the whole signature under about 100 KB to embed instead of relying on remote hosting, and was uneasy about the privacy and availability of vendor-served images.
- Opensense, Capterra: one complaint about broken images.
- Blurry logo guidance repeated in many guides: export at 2x display width.

### 3.6 Too long, too large, Gmail's 10,000 characters

- Opened, https://learn.microsoft.com/en-us/answers/questions/5493918/new-signature-is-not-working-due-to-images : pasting a new company signature into Outlook on the web gives **"This draft is larger than the maximum allowed length and it can't be sent or saved correctly. To fix this, try moving embedded images to attachments"**. User: "Of course, there are no embedded images in the draft emails - but there are images with the signature." Moderator: "copying it from an email may introduce hidden metadata or base64-encoded image content that bloats the draft size" and "inspect the signature for base64 image strings. If found, consider replacing them with externally hosted image links." No numeric limit is given.
- Nearly every vendor maintains a help article on Gmail's "signature too long" error, which is itself evidence of volume: WiseStamp, Exclaimer ("10,000 character limit for client side in Google Workspace"), MySignature (https://mysignature.io/gmail-signature-too-long), Newoldstamp, Scribe, Xink ("Gmail Signature Too Long Error (10000 Character Limit)"), Letsignit ("Google clients: best practices to stay within 10k characters"), Bybrand ("How to shorten a Gmail signature"), Email Signature Rescue, Indy. Count: 10 separate vendor articles surfaced.
- HubSpot Community threads (https://community.hubspot.com/t5/Email-Marketing-Tool/Signature-too-long-with-Gmail-using-Hubspot-free-signature-tool/m-p/185214 and td-p/717392): generator output "can not save it to Gmail ("too long signature" issue)"; removing icons did not help; a user noted a difference between the generator, a character counter and Gmail itself; **one commenter suggested HubSpot should minify the HTML itself, since users otherwise have to run it through an outside tool.**
- WiseStamp help: if a signature does not reach Gmail, it may be over the 10,000-character limit. One guide: a base64-embedded image alone "can add 15,000 to 25,000 characters". Tracking links push the count over ("removing the tracking link reduces the length of your signature's HTML code").
- WiseStamp Capterra reviewer: 150 KB banner limit as a con.

### 3.7 Forced branding

- WiseStamp: Capterra reviewer says free users are pushed to include a WiseStamp promotional graphic; G2 reviewer names logo removal on the trial as a drawback. Described as a mandatory "Made with WiseStamp" (or "Sent with WiseStamp") mark by review sites.
- Free tiers with a vendor line: Scribe ("Made with Scribe"), Signitic, SyncSignature (implied), Sigmint ("Made with Sigmint" line, per its own TrustMRR text, opened).

### 3.8 Mobile, dark mode, privacy, price for teams

- Mobile: WiseStamp Capterra "not mobile friendly or iPad friendly"; Newoldstamp G2 mobile setup troublesome; Signitic limited mobile Gmail; HubSpot Community signature breaks on mobile.
- Dark mode: I found **no review** naming dark mode. It appears only in guides and vendor blogs (logo vanishes on dark background, white box around JPEG logos).
- Privacy: MySignature extension called "too invasive" (Chrome Web Store); LowEndTalk poster uneasy about vendor-served images.
- Price for teams: Exclaimer yearly increases; CodeTwo "expensive" (9 G2 reviews per G2's summary); Rocketseed and Crossware costly for small businesses; MySignature expensive for larger teams; minimum seats (10 at Exclaimer, CodeTwo, Xink, BulkSignature; 5 at MySignature Teams, Newoldstamp) and minimum spend ($350 to $500/month at Opensense, $50 to $75 at Rocketseed) shut out one-person and three-person firms.

### 3.9 Rough counts

Count = distinct complaint items (a review, a forum thread, or a vendor help article that exists because of the problem) that I saw in search summaries or opened pages. This is a tally of what surfaced, not a sample of all reviews. Most products are rated 4.3 to 4.9 overall; complaints are the minority everywhere.

| Rank | Theme | Items | Products touched | Where it shows |
| ---: | --- | ---: | ---: | --- |
| 1 | Billing, auto-renewal, cancellation, refunds, free-to-paid switch | about 18 | 7 | Trustpilot above all (WiseStamp, MySignature, Newoldstamp) |
| 2 | Too long / too large / Gmail 10,000 characters | about 15 | 11 or more | Vendor help centres (10 articles), HubSpot Community, Microsoft Q&A; rarely in star reviews |
| 3 | Signature disappears, not inserted, sync or deployment delay | about 14 | 7 | Chrome Web Store (WiseStamp), G2, Capterra, Workspace Marketplace |
| 4 | Images not shown / as attachments / blurry | about 11 | 6 plus Outlook itself | Microsoft Q&A (4 opened threads), vendor KBs; about 3 in reviews |
| 5 | Breaks or shifts in Outlook (spacing, fonts) | about 9 | 6 | Capterra, Trustpilot (Gimmio), SpotSaaS |
| 6 | Support slow or unhelpful | about 9 | 7 | Capterra, Trustpilot, Chrome Web Store |
| 7 | Price, price rises, seat minimums | about 6 | 6 | G2, Capterra |
| 8 | Forced branding on free or trial | about 6 | 5 | Capterra, G2, pricing pages |
| 9 | Limited templates or design control | about 5 | 5 | G2, Capterra |
| 10 | Mobile rendering | about 5 | 4 | Capterra, G2, HubSpot Community |
| 11 | Privacy / invasive extension / vendor-served images | 2 | 2 | Chrome Web Store, LowEndTalk |
| 12 | Dark mode | 0 in reviews | 0 | Guides only |

Reading (inferred): the loudest anger is about money mechanics, not about signatures. The most widespread technical problem is size and length, and it is handled today by help articles telling people to fix it by hand.

---

## 4. Size limits and facts that anchor a size meter

- **Opened**, https://learn.microsoft.com/en-us/office365/servicedescriptions/exchange-online-service-description/exchange-online-limits (page updated 2026-11-23): "Messages that are routed outside of the Microsoft datacenters are subject to an additional 33% translation encoding increase"; "OWA accounts for the possibility that your message may be subject to the 33% encoding increase and restricts the size of message you can send to 25% less than the configured setting." Default maximum message size "35 MB for sending and 36 MB for receiving". User mailbox storage: 50 GB or 100 GB by plan (2 GB on Kiosk). The page has no signature-specific limit.
  - Use: an embedded (CID or base64) image costs about 4/3 of its file size on the wire and in the stored MIME message. Letsignit states the same effect as "around 34%" (search-summary).
- Search-summary, not opened: Gmail signature limit 10,000 characters counting all HTML, and Google's help page says the image also counts toward the limit (https://support.google.com/mail/answer/8395); Outlook 8,000 or 8,192 characters depending on source (third-party figures only; I found no Microsoft page stating a signature character limit); Gmail clips a message body at about 102 KB of HTML.
- Vendor size advice is inconsistent (all search-summary): whole signature under 15 KB (Newoldstamp), 25 to 50 KB (Newoldstamp another page), 45 KB (a Letsignit blog), 100 KB / ideally 50 KB (Sequenzy), 200 KB (Letsignit gauge); per image under 50 KB (Exclaimer), 100 KB (WiseStamp, Mail-Signatures), 300 KB cap (Xink), 350 KB (WiseStamp support), 500 KB upload cap (Letsignit). **There is no agreed standard, which is an opening: publish one clear, sourced budget and measure against it.**

---

## 5. Does any existing product measure, warn about or optimise signature size?

Yes, a few measure or warn. **I found none that takes an existing signature and returns a smaller one.** None of the pages below was opened; descriptions are search-summary and must be checked by hand before any "nobody else does this" claim is published.

| Product | What it does (as described in search summaries) | Measures bytes? | Warns? | Optimises an existing signature? |
| --- | --- | --- | --- | --- |
| **Letsignit "weight gauge"** (https://letsignit.com/blog/gauge-weight-signature-email , https://help.letsignit.com/en/articles/301894-how-can-you-control-the-weight-of-your-signatures) | "A dynamic counter is integrated into the signature and campaign designers"; "instant display of the total weight in KB"; updates as elements or the image insertion mode change; green when within "Signature only: maximum 200 Kb · Campaign only: maximum 300 Kb"; blog also mentions 500 KB for the whole. Notes embedded images add "around 34%". Blog title: "Measure every kilobyte produced by your signatures so you can optimize them". | Yes, estimated KB, live | Yes, colour against thresholds | No. Only for signatures built in its own paid designer. Advice only (compress, resize). |
| **emailsignaturegenerator.ai "Email Signature Checker — Free Health Check & Audit"** (https://emailsignaturegenerator.ai/health-check) | Paste signature HTML; audits WCAG AA contrast, Gmail dark-mode safety, Outlook rendering lint, tracker pixel detection, responsive width, accessibility (alt text, table roles), HTML validity and total size; runs in the browser, HTML "not uploaded or stored". One summary says it warns above 10 KB and fails above 25 KB; a second search could not confirm those numbers. | Yes (HTML size) | Yes | No |
| **Signitic "Signature Scanner"** (https://www.signitic.com/signitic-signature-scanner/en) | Paste signature HTML; score out of 100 across 7 dimensions: weight, mobile, dark mode, logo, fonts, UTM, legal details; "100% local", no data sent. No KB threshold visible in results. | Yes ("HTML weight") | Score | No |
| **toukirahmed.com "Email Signature Checker — size, images, links, tracking..."** (https://toukirahmed.com/tools/email-signature-checker) | Reports a signature's weight in KB, images, links, tracking; aimed at cold email. No thresholds seen. | Yes | Unknown | No |
| **kapa99 "Email Signature Image Checker — Size, File Size & Dark Mode"** (https://kapa99.com/tools/email-signature-image-checker/) | Per image: pixel size, file size, format support in Gmail and Outlook (says WebP is not supported in Outlook for Windows), dark-mode risk; previews on light and dark. | Image bytes only | Yes | No |
| **signatureforemail.com** editor and mobile tester (https://signatureforemail.com/site/visual-editor , /free-tool/mobile-email-signature-tester) | Validates pasted HTML, "flagging broken images, unsupported elements, and oversized content"; mobile tester flags fixed widths over 400 px and fonts under 8 px. | Partly | Yes | Editor, not an optimiser |
| **HtmlDrag** (https://htmldrag.com/tools/email-signature-editor , /tools/email-dark-mode) | Paste an existing HTML signature and edit it visually; "Email Compatibility Fixer" checks Outlook layout shifts, Gmail clipping, dark-mode readability; runs locally. | Gmail clipping check | Yes | Closest thing to "work on an existing signature", but it is an editor and compatibility fixer, not a size reducer |
| **Sequenzy** (https://www.sequenzy.com/tools/email-signature-size-guide , /tools/email-size-checker) | Signature size guide with "a custom size checker" for dimensions; separate email size checker reporting HTML size, image count and Gmail clipping risk (102 KB). | Email HTML, not signature-specific | Yes | No |
| General email size calculators: Selzy, Mailmeteor, lemlist, Tomba, The Mind X, Chamaileon "Email HTML size checker" | Paste an email, get KB. lemlist's cannot process images. | Whole email | Some | No |
| **Xink** (https://support.xink.io/support/solutions/articles/1000332447-...) | Enforces a cap on upload: 300 KB and 800 px width per image; tells users to compress before upload; says it does not alter image quality itself. | Cap only | Rejects | No |
| **WiseStamp** | Surfaces a "signature too long" error and a help article (10,000 Gmail / 8,000 Outlook characters); per-image limits. | Characters | Yes | No, manual advice |
| **Bybrand "Signature test"**, **Exclaimer "Signatures Tester"** | Rendering and rule tests, send-to-inbox. | No | No | No |
| LevoTools "Signature Size Checker", signatureresizer.com | Check the KB of a handwritten signature image for form uploads. Different product; shares the keyword. | Image | n/a | n/a |

What I did not find anywhere (searches listed below):
1. A tool that accepts an existing signature (pasted from Gmail or Outlook, or as HTML), fetches or decodes its images, and reports the **true total** in bytes: HTML bytes, each image's bytes, base64 overhead, and Gmail character count in one view.
2. A tool that then **produces the smaller version**: recompress and resize images to display size (2x for sharpness), convert base64 images to hosted links or the reverse, strip Word/Outlook markup bloat and tracking parameters, minify the HTML, and show before and after.
3. A tool that turns bytes per signature into **storage terms**: bytes per email x emails per day x seats x retention, against a 50 GB or 100 GB mailbox. Letsignit's marketing turns size into CO2 ("an unoptimized email signature adds an average of 1.2g of CO2 per email", source given as Woola), not into storage.
4. A search result for "convert base64 embedded images in email signature to hosted links" returned only manual guides and one-image-at-a-time image-to-URL hosts.

Searches run for this section (all 2026-12-15): `"email signature size checker" OR "email signature size calculator" OR "signature size checker" tool bytes KB`; `"reduce email signature size" OR "optimize email signature" OR "compress email signature" tool online free`; `"outlook signature too large" OR "signature too large" Outlook Gmail "10,000 characters" OR "8 KB" fix`; `Outlook "signature is too large" ... roaming signatures limit KB` (learn.microsoft.com only); `"signature image size" OR "email signature kb" recommended file size`; `"email signature size calculator" OR "signature size calculator" OR "signature weight calculator"`; `"email signature" "size checker" OR "weight checker" OR "size calculator" OR "size meter" generator shows "KB"`; `email signature "character count" OR "character counter" tool Gmail 10,000 limit`; `"email signature" checker OR audit OR linter OR validator OR tester ... paste HTML`; `email signature generator "paste your existing signature" OR "import your existing signature" ... optimize OR "clean up" OR minify`; `tool convert base64 embedded images in email signature to hosted links ... optimizer compress rehost`; `"email signature" storage cost carbon footprint "per email" KB`; plus targeted follow-ups on Letsignit's gauge, Xink image optimisation, Sequenzy, emailsignaturegenerator.ai, toukirahmed.com, kapa99, Signitic's scanner and Bybrand's signature test.

Honest wording the site could use if a hand check confirms the above: "We could not find another tool that both measures an existing signature in bytes and gives back a smaller one." Not: "the only", "the first".

---

## 6. Gaps (not established)

- No vendor pricing page, review page, extension store page or marketplace page was opened; all are outside the network allowlist. Hosts that would need allowing for a proper pass: www.wisestamp.com, support.wisestamp.com, mysignature.io, newoldstamp.com, syncsignature.com, signaturehound.com, gimm.io, www.bybrand.io, esigna.app, sigmint.app, exclaimer.com, www.codetwo.com, www.opensense.com, www.signitic.com, www.scribe-mail.com, xink.io, bulksignature.com, letsignit.com, help.letsignit.com, www.rocketseed.com, www.templafy.com, www.crossware365.com, www.trustpilot.com, www.g2.com, www.capterra.com, chromewebstore.google.com, workspace.google.com, emailsignaturegenerator.ai, toukirahmed.com, kapa99.com, signatureforemail.com, htmldrag.com, www.sequenzy.com, support.google.com.
- No competitor generator was run, so no competitor signature was measured in bytes. Section 5's "none optimises an existing signature" rests on search results only.
- Signature Hound's current price and whether its free plan still exists: sources contradict each other.
- WiseStamp: whether any free tier is still offered to new users.
- MySignature, SyncSignature Teams, Gimmio, Letsignit, Rocketseed, BulkSignature: current exact prices conflict between sources.
- emailsignaturegenerator.ai thresholds (10 KB warn, 25 KB fail): seen in one summary, not confirmed in a second.
- Quotes from reviews are as returned by the search tool; none was read on the review page, none has a verified date or star rating, and reddit.com could not be searched.
- Complaint counts are tallies of what surfaced in about 75 searches, not a sample; per-review counting was impossible.
- Outlook's signature character limit (8,000 or 8,192): third-party figures only; no Microsoft page found that states it.
- TrustMRR landing-page screenshots (which may show pricing sections) are on a CloudFront host that is not allowed.
- Search demand for "email signature size checker" and related terms was not looked up (SEO tools need a login).

---

## 7. Price table

All prices USD unless marked. "ev." = evidence: O opened (TrustMRR founder text, unverified by TrustMRR), S search-summary. Confidence is mine. Re-check every row at the vendor before publishing.

| Product | Free tier | Lowest paid price | Unit and minimum | Billing | Team/central deploy | ev. | Conf. |
| --- | --- | --- | --- | --- | --- | --- | --- |
| WiseStamp | None for new users per most sources (legacy Free retired); 14-day trial | Pro+ $9/mo (about $108/yr); Basic $19 + $1/employee; Grow $49; Platform $189 | Pro+ up to 10 members at $2 each | Annual | Workspace/M365 sync from Basic; server-side on Platform | S | moderate |
| MySignature | 1 basic signature per address | Professional Core $6/mo; Connect $7/mo; Teams $2.40/user/mo | Teams min 5 users | Annual (teams also quarterly) | Yes on Teams | S | low-moderate (older $12/$18 listings conflict) |
| Newoldstamp | Limited free editor; 7-day trial | about $1.80/signature/mo = Team $109/yr for 5 | Per signature, min 5 | Annual only | Yes | S | moderate |
| SyncSignature | 1 template, unlimited edits, branded | Solo $6/mo (or $60/yr); Teams $15/mo for up to 5 then $2/user (other readings $10/mo for 5; $2.50/user) | Per user | Monthly/annual; lifetime deal page exists | Yes | O+S | Solo high, Teams low |
| Signature Hound | 1 design, "editable for 0 days" + 30-day trial (one source) | Basic $2.99/mo or $28/yr; Plus $5.99 or $57; Pro $21.99 or $211 | Per design | Monthly/annual | Sharing a design; no directory deploy found | S | low (official pages conflict) |
| Gimmio (ZippySig) | Unclear; 7-day trial | about $4/mo or $28/yr per signature; Agency $10/mo or $70/yr for 10; possibly $7 once | Per signature | Monthly/annual/one-off | Agency bundles | S | low |
| Bybrand | None; 14-day trial | $8/mo incl. 10 signatures; +$0.80/signature; +$0.50/employee automation | Per account + signatures | Monthly | Google Workspace and helpdesk integrations | S | moderate |
| esigna | Free, no sign-up, no badge | $9 once (launch), $19 after 2026-10-31 | Per purchase | One payment | No | O+S | moderate-high |
| Sigmint | Full signature with "Made with Sigmint" line | $12 once, lifetime | Per purchase | One payment | No | O | high for stated price |
| HTMLEsignature | 10 credits | $9.99/100 credits; $29.99/400 | Credits | Packs | No | O | high for stated price |
| StackBloom Signature | ? | $29 lifetime | Per account | One payment | ? | S | low |
| Scribe | 1 to 2 users, 1 template, watermark | from $2.00/user/mo annual, $2.50 monthly (30 users = $68/mo) | 3 to 99 users | Monthly/annual | Yes | S | moderate |
| Signitic | Up to 20 users (19 in one source), branded | EUR 1/user/mo | Per active user | Annual commitment | Yes | S | moderate |
| Exclaimer | None; 14-day trial | Starter $0.90; Standard $1.45; Pro $1.75 per user/mo | Min 10 users | Annual | Yes, server and client side | S | moderate-high (several sources agree) |
| CodeTwo | None; trial | $1.36/user/mo monthly; about $1.22 annual at 10 to 25; $0.81 at 500 | Min 10 users | Monthly/annual (10% off) | Yes, M365 only | S | moderate |
| Xink | None; 14-day trial (one source) | $11/mo for 10 users ($1.10/user) | Min 10 licences | Monthly/annual | Yes | S | moderate |
| BulkSignature | None; 14-day trial | about $1/user/mo; $0.80 annual | Min 10 users | Monthly/annual (20% off) | Yes, Google Workspace | S | low-moderate |
| Letsignit | None found | about $1 to $2/user/mo | Possible $60/mo minimum (old) | Annual | Yes | S | low |
| Opensense | None, no trial | $1 / $3 / $5 per user/mo | $350/mo minimum ($500 in places) | Annual | Yes | S | moderate |
| Rocketseed | None; trial | $1 to $1.25/sender/mo; Campaign $2.50 | $50 to $75/mo minimum | Annual | Yes, mail routed through vendor | S | low-moderate |
| Crossware | None; 30-day trial | about $1/user/mo; $0.57 at 500 | Quote | Monthly/annual | Yes | S | low |
| Templafy | None | Not published | Quote | Contract | Yes | S | moderate that no price is public |
| Link To Card today (for comparison) | Free: 100 images/mo, corner mark, 7-day cache | Starter $9/mo (2,000 images); Pro $29/mo (10,000); top-up $8 once for 1,000 images, no subscription needed, valid 365 days | Per account | Monthly; one-time top-up | No team accounts | read-in-code (`src/billing/plans.ts`) | high |

---

## 8. Complaint themes, ranked (short form)

1. Billing: silent annual renewals, no cancel button, refund refusals, free products turning paid.
2. "Too long / too large": Gmail's 10,000 characters, Outlook on the web "draft is larger than the maximum allowed length", base64 bloat. Handled by help articles, not by tools.
3. Signatures vanish or fail to insert (extensions, directory sync).
4. Images: attachments, missing, blurry, dependent on the vendor's servers staying up and the plan staying paid.
5. Outlook changes spacing and fonts.
6. Support does not answer.
7. Price rises and seat minimums that exclude very small firms.
8. Vendor branding on free and trial output.
9. Few templates / limited design control.
10. Mobile.
11. Privacy of extensions and vendor-served images.
12. Dark mode: guides talk about it, reviewers do not.

---

## 9. What a small seller can honestly offer that these do not

Each line is tied to a complaint or gap above. "Honestly" means it can be delivered with what Link To Card has or with client-side code, and can be stated without a claim that needs proof we do not have.

1. **A true size read-out, for any signature, free, in the browser.** HTML bytes (UTF-8), character count against Gmail's 10,000, each image's bytes, base64 overhead (x 4/3, Microsoft's "33% translation encoding increase"), total per sent email. Three free tools do part of this for pasted HTML (emailsignaturegenerator.ai, Signitic scanner, toukirahmed.com) and Letsignit does it inside a paid editor; none was seen doing the full sum including images. State units plainly and say what is estimated.
2. **An optimiser for existing signatures, with before and after in bytes.** Paste or upload, get back a smaller signature: images resized to display size at 2x and recompressed, base64 swapped for hosted links (or the reverse when the user wants no remote images), Word/Outlook markup and tracking parameters stripped, HTML minified. A HubSpot Community user asked for exactly the minify step; the LowEndTalk poster was doing the image step by hand; Microsoft's moderator told a user to hunt for base64 strings in Notepad++. I found no tool that does it.
3. **Storage arithmetic that is honest about its inputs.** "This signature adds N KB to every email you send. At E emails a day that is X MB a year per mailbox, Y GB for S people." The user supplies E and S; we do not invent averages. Caveats to print: hosted images do not count toward the message, only embedded ones do; mail systems may deduplicate or recompress, so the figure is the upper bound of what the signature contributes; storage is a small share of an email's footprint (one source: 0.5%), so do not make climate claims.
4. **No account needed to build, measure, optimise and copy.** esigna and Sigmint lead with this. Processing in the browser also answers the privacy complaint (the three free checkers all advertise "runs locally").
5. **No branding line in the free output.** Branding removal is the first thing everyone charges for; copy-and-paste HTML costs Link To Card nothing to serve, so giving it clean is affordable and is a real difference from WiseStamp, Scribe, Signitic, SyncSignature and Sigmint free tiers.
6. **One payment, no renewal.** Billing is the top complaint theme. Link To Card already sells a one-time $8 top-up that needs no subscription (read-in-code). A signature customer never has to meet a renewal date. If a subscription is ever attached to signatures, say the renewal date and amount on the page, give a cancel button in the dashboard, and email before renewal: the three things WiseStamp, MySignature and Newoldstamp reviewers say were missing.
7. **Output that works with images embedded or hosted, user's choice, with the size cost of each shown.** Vendors push hosted (their servers, their plan); Outlook threads show both modes failing in different ways. Showing the trade-off with numbers is something only a size-first tool does.
8. **Hosted images that do not die with a plan, or a clear statement of when they do.** Signature Hound's paywall broke the assumption that a pasted signature keeps working. Whatever Link To Card promises here must be written down exactly (see 10.2), because a signature image is referenced by every email already sent.
9. **A published, sourced size budget.** Vendors recommend anything from 15 KB to 200 KB. Publish one budget with the reasons (Gmail 10,000 characters, 102 KB clipping, 33% encoding) and grade against it.

What a small seller should NOT claim: central deployment to Google Workspace or Microsoft 365, server-side stamping, "works in every email client", analytics accuracy, or "the only/first" anything.

---

## 10. Which paid features are cheap for Link To Card

What exists (read-in-code, README "What it does" and "Stack"): accounts by email link; plans Free / Starter $9 / Pro $29 and a one-time $8 top-up through Paddle or Whop; R2 storage of rendered images and PDFs served under hosted URLs; Satori + resvg + jSquash (PNG, JPEG, WebP encoding in the Worker); signed image URLs; "Personalized email images" (signed card URLs an email platform fills in, daily cap per site, two email starter templates); bulk documents from a CSV through a Queue with ZIP downloads in parts; a template editor with live preview; custom fonts on paid plans; a free-tool hub. Deliberately not built: team accounts, a visual editor, automatic overage billing, any processor other than Paddle and Whop; no headless browser may be added.

| Competitor paid feature | Cost for Link To Card | Why |
| --- | --- | --- |
| Signature generator with templates, live preview, copy HTML | Cheap | Static page, client-side. Table-based HTML strings. |
| Size meter | Cheap, zero server cost | `new Blob([html]).size`, image `fetch`/File sizes, arithmetic. All in the browser. |
| Optimiser: resize and recompress images | Cheap | Browser canvas for PNG/JPEG; no upload needed for the free path. Avoid WebP output: one source says Outlook for Windows does not render WebP in signatures (search-summary; test before relying on it). |
| Optimiser: minify HTML, strip Word markup, strip tracking params | Cheap | String processing in the browser. |
| Removal of branding | Free to give | Nothing is hosted for copy-paste HTML. |
| Hosted images (logo, photo, icons, banner) | Cheap to run, needs one design decision | R2 is already there. See 10.2. |
| Bulk signatures for a team from a CSV | Cheap | The bulk engine already reads a CSV in the dashboard and returns ZIPs; a signature row is an HTML string, far lighter than a PDF row (no Browser Run time). Output: one `.html` per person plus an install guide. This covers "team" for small firms without building team accounts or directory sync. |
| Banner image that can be swapped centrally ("campaigns") | Moderate | A stable hosted URL whose image the owner replaces changes every already-installed signature. Needs cache-control thought and a plain warning that mail clients and Gmail's image proxy cache images. |
| Whole-signature or contact-card image rendered server-side | Cheap | Existing Satori pipeline and email starter templates. Useful as a banner or a "digital card" block; do not make the whole signature one image (accessibility, blocked images). |
| Click analytics | Moderate | Needs a redirect endpoint and a counter; adds a tracking link that lengthens the HTML (a known cause of the Gmail limit) and raises privacy and deliverability questions. Not needed for launch. |
| Open tracking | Avoid | Gmail proxies images, counts are unreliable, and reviewers call trackers invasive. The free checkers even detect tracker pixels as a fault. |
| Central deployment to Google Workspace / Microsoft 365, server-side stamping | Expensive, out of scope | Needs OAuth app verification, admin consent flows, directory sync, mail-flow connectors and support load (inferred; this is the whole business of Exclaimer and CodeTwo at about $1 per user). |
| Team accounts, roles, departments | Not cheap | README lists team accounts as deliberately not built. CSV bulk is the substitute. |
| Browser extension that inserts the signature | Avoid | The single largest source of "signature disappeared" reviews (WiseStamp, MySignature). Copy and paste plus clear install steps has no such failure mode. |

### 10.1 A paid line that fits the evidence (suggestion, inferred)

- Free, no account: build, measure, optimise, copy; images embedded or the user's own URLs; no branding.
- Paid, one payment through the existing top-up or image units: Link To Card hosts the images (stable R2 URLs), bulk signatures from a CSV, swappable banner. Observed one-payment price points in this market are $7 to $29, with the only verified seller (esigna) at $9 then $19; Link To Card's existing $8 top-up sits at the low end of that range.
- No seat minimum. Firms of 1 to 9 people are below every enterprise vendor's 10-seat floor.

### 10.2 One thing to decide before building hosted images

Read-in-code: plan `cacheDays` is 7 (Free), 30 (Starter), 90 (Pro): "How long a rendered image is kept and served without counting again." That model suits share cards, not signatures. A signature image must stay reachable for as long as old emails are read, or every past email shows a broken image, which is the Signature Hound failure. Hosted signature images need their own retention rule (kept while the account exists, or for a stated number of years after the last payment), their own counting rule (count once at upload, not per view), and that rule must be written on the page. Until that is decided, the honest free default is embedded images or the user's own URLs, with the size cost shown.

