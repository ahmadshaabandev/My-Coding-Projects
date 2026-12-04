# AI image tools on staging: report

28 November 2026. Build request v3, "AI image tools on Cloudflare". Everything below runs on **staging only**. Production is untouched: `AI_ENABLED` is `"false"` there, its build has no AI page, and Paddle, the webhook and `CHECKOUT_ENABLED` were not touched.

## Bottom line

- **All three tools work on staging with the real model**:
  - Fix my preview / OG image generator (also inside the six link preview checkers).
  - Bulk covers and newsletter headers (CSV, RSS or API, brand presets, queue, ZIP, email, signed URLs).
  - Scan-safe QR on an AI background.
- **Engine: Cloudflare Workers AI, FLUX.2 [klein] 4B.**
  - It won a side-by-side test of four Flux models on quality, size control, reference-image support and cost.
  - A provider layer lets another engine (fal.ai, 2dai.io) be added later without touching the tools. Nothing of 2dai.io was built.
- **Measured cost per output** (Cloudflare analytics, including the safety check on every image):

| Output | Cost |
|---|---|
| Cover (1200×630) | $0.00156 |
| Header (1200×400) | $0.00144 |
| QR (2048×2048) | $0.00169 |

  At 1 credit per output that is a gross margin of about 80% at the $8 top-up price, 65% on Starter and 42–50% on Pro. A retry doubles the cost, and on Pro a retried image loses money.
- **The strongest case against these tools:**
  - **Search demand is small.** US searches a month: "og image generator" 210; "ai qr code generator" 480; "qr code art" 1,600. Blog-cover and newsletter-header phrases are not in the keyword database.
  - **Paddle's approval of AI image generation is not certain.** Its policy restricts "content generation" (deepfakes, likenesses, realistic faces). Its blog says image generation gets extra review. Third-party guides claim a ban.
  - These tools are a paid add-on for people already here, not a traffic engine.

## Staging links

- https://linktocard-staging.names-on-base.workers.dev/tools/og-image-generator
- https://linktocard-staging.names-on-base.workers.dev/tools/bulk-blog-covers
- https://linktocard-staging.names-on-base.workers.dev/tools/ai-qr-code-art
- https://linktocard-staging.names-on-base.workers.dev/docs/ai-images
- The "Generate a cover" button appears in the six link preview checkers when a page's og:image is missing, broken or too small.
- The dashboard has a new "AI images" tab: presets, batches, recent images.

Staging Worker version: `0cfd9b1e`.
- The three tool pages carry `noindex` and are not in the sitemap. One build setting, `SITE_AI_INDEX`, will flip both when you approve.
- `/docs/ai-images` is indexable. Tell me if it should be noindex too.

## Samples (all real staging outputs, in `reports/ai-samples/`)

**Tool 1, covers:**
- `cover-1.png` … `cover-5.png`
- `preview.png` (free, marked) and `cover-from-preview.png` (the paid cover reuses the previewed background, so you get what you saw)
- After the polish: `v2/cover-left-circuits.png`, `v2/cover-left-prisms.png`, `v2/cover-center-watercolor.png`
- Contact sheets: `contact-covers.png`, `v2/contact-v2.png`

**Tool 2, bulk:**
- `bulk-1.png` … `bulk-5.png`: one preset, one 5-row CSV batch through the queue, 5 of 5 done, 5 credits.
- `signed-cover.png`: first view charged 1 credit, second view 0 credits from the cache.
- After the polish: `v2/header-auto-night-notes.png`
- Contact sheet: `contact-bulk.png`

**Tool 3, QR:**
- `qr-1.png` … `qr-5.png` (2048×2048) with `qr-1.svg` … `qr-5.svg`, and `qr-preview.png`
- After the polish: `v2/qr-papercut-clouds.png`, plus three codes that open linktocard.com pages (`v3/`), now shown on the QR page
- Contact sheet: `contact-qr.png`

The three tool pages now show 10 of these real outputs in their "Examples" sections. Each caption gives the exact settings used, and the pages say the titles are invented.

**What my own eyes found:**
- No stray text, faces, people or logos in any output.
- The first set had three faults, all fixed (see "Model limits found" for the first two):
  - On left-aligned covers, a flat dark panel with a hard edge.
  - Document-like backgrounds from the "paper stack" motif.
  - A daytime cloud for a "night sky" title.
- The second set shows soft fades and correct motifs. Since the polish, all 8 images were accepted on the first try.

## QR scan test

A software test with zxing-cpp, an independent decoder, not the one the server uses. It covered every QR at full size, 50%, 25% and 12.5%, as JPEG quality 60, and blurred 2 px at 25%. SVG layers were rendered by a browser.

- **First set:** 38 of 41 cases decoded to the exact URL. None decoded to wrong text. The 3 misses were extreme cases:
  - the 600 px free preview shrunk to 75 px;
  - the same preview blurred at 150 px;
  - the 165-character URL blurred at 512 px.
- **After the polish:** 6 of 6 for the new QR, and 9 of 9 for the three linktocard.com codes (2048, 600 and 300 px). The 600 px JPEGs on the page also decode.
- **Server-side:** every QR is decoded before it is shown or charged, at full size and at one third.
- **Not tested: real phone cameras.** The go-live checklist asks for two phones.
- **Refused before any model call:**
  - `https://malware.testcategory.com/` and `https://phishing.testcategory.com/login` (`blocked_domain`, found by Cloudflare's security resolver).
  - `https://bit.ly/3abcdef` (`shortener`).

## Cost per output and margin

Source: Cloudflare GraphQL analytics (`aiInferenceAdaptiveGroups`), 46 model calls on staging, $0.011 per 1,000 neurons. Workers, R2, D1, Queues and Paddle's fees are not included.

**Per call:**

| Item | Neurons | $ |
|---|---|---|
| FLUX.2 [klein] 4B, any size up to 1 megapixel | 104.2 | 0.00115 |
| Safety check, Mistral Small 3.1, header image | 26.5 | 0.00029 |
| Safety check, cover image | 38.0 | 0.00042 |
| Safety check, QR background | 49.8 | 0.00055 |

**Per output, with the margin at 1 credit:**

| Output | Cost (clean) | Cost (one retry) | Top-up ($0.008/credit) | Starter ($0.0045) | Pro ($0.0029) |
|---|---|---|---|---|---|
| Cover | $0.00156 | $0.00313 | 80% | 65% | 46% |
| Header | $0.00144 | $0.00288 | 82% | 68% | 50% |
| QR | $0.00169 | $0.00339 | 79% | 62% | 42% |

- On Pro, a retried cover loses 8% and a retried QR 17%.
- **Free previews cost the same as a full image.** Cloudflare bills a one-megapixel minimum, so a "low-res" generation saves nothing. The preview is a full background, shrunk and marked, and the paid cover reuses it.
- **Free daily allowance:** Workers AI includes 10,000 neurons a day on the account, about 70 covers. It is shared with everything else on the Cloudflare account.
- **Bulk discount proposal (not built):** the per-credit price already falls with the plan: $0.008 top-up, $0.0045 Starter, $0.0029 Pro. A larger top-up pack would need a new Paddle product, which I did not create. Pro is already close to the margin floor, so I would not discount below Pro's rate.

## Spend cap and alert

- **Daily caps** of estimated neurons, in D1:
  - Free previews pause at 20,000 neurons (about $0.22).
  - All AI stops at 200,000 (about $2.20).
  - Both reset at 00:00 UTC, and env variables override them.
- Above a cap the answer is 503 `ai_busy`, and nothing is charged.
- An email goes to `SUPPORT_EMAIL` at 80% and 100% of each cap.
- **Estimates:** checked before every model call (generation, check and retry), reserved atomically so parallel requests cannot pass the cap, and corrected after the call.
  - The check's estimate is now the measured 50 neurons; it was 100, which would have stopped the day at about half the intended spend.
  - The estimate per cover (154 neurons) is now close to the billed 142.
- **Per account:** at most 500 AI images a day.
- **Cloudflare itself has no hard spending cap for Workers AI.** Your account-level billing settings are the only outer limit.

## Content safety as built

- **No user text reaches the image model.** Prompts are built only from our own words: 8 styles, 19 motifs, 2 layouts and checked hex colours. Tests send marker strings through every field (title, description, site name, CSV, feed, URL, file names) and prove none reaches a prompt.
- **Every output is checked by a second model** (Mistral Small 3.1, Apache-2.0) for readable text, documents or forms, faces, people, brand logos and nudity.
  - Every flag must be answered "false". The review fixed a hole where an incomplete answer passed.
  - One retry, then 422 `unclean_output`, never charged.
- **Workers AI's own filter** (error 3030) is honoured, never charged.
- **Logo uploads:** PNG or JPEG only, checked by content and size, checked by the same model, plus a "these are mine" confirmation. SVG is refused.
- **Reference images** (up to 3) are built but switched off: in the trial they barely steered the style.
- **QR:**
  - Static URLs only.
  - Refused: shorteners, IP addresses and user:password@ links.
  - Domains are checked with Cloudflare's malware and phishing resolver.
  - Google Web Risk is ready but switched off until you give a key. Google Safe Browsing is licensed for non-commercial use only, so I did not use it.
  - Refusals and abuse reports are logged and kept 365 days.
  - A public "Report a QR code" form is on the page.
- **Turnstile:** on every free preview (staging uses Cloudflare's always-pass test keys). There are also per-visitor limits: 3 free previews a day across the tools, 1 per page.
- **Terms and Privacy:** both have new AI sections, dated 28 November 2026. They appear only in builds with the AI feature, so production's legal text and dates do not change.
  - Terms: content rules, rights to uploads, removal, abuse reports, the limits of the QR check, the model named.
  - Privacy: what goes to Cloudflare Workers AI (our prompt words, never your page text), what is stored in R2 and for how long, and the URL check.

**Retention:**
- Free previews and their backgrounds: deleted after 24 hours.
- Covers and QR codes: kept until the user deletes them or the account is deleted, because a cover used in meta tags must not disappear.
- Uploads: kept 24 hours unless saved in a preset.

## Model limits found

- **FLUX.1 [schnell]** has no size control: it always returns 1024×1024, and it costs more than klein-4B as measured ($0.0019).
- **klein-4B:**
  - Steps are fixed at 4.
  - It is billed per started megapixel.
  - Reference images must be under 512×512, at most 4.
  - About 10 s per image.
- **klein-9B costs $0.015 and FLUX.2 [dev] $0.061 per image.** Both are above what a credit is worth on any plan.
- **Words in the prompt get drawn.** Given a page title, the model wrote a garbled copy of it into the picture, which is why no user text reaches the prompt.
- **"Empty half" prompts drew hard-edged panels.** Fixed by asking for a soft fade.
- **The "paper stack" motif looked like documents** and caused all 5 refusals of the first run. Removed.
- **Workers AI flagged a prompt naming two sportswear brands** (error 3030). Not billed.
- **Gemma 3 vision is not allowed on this account.** The Llama vision models need a licence acceptance I did not give on your behalf. I used Mistral instead.
- **Cloudflare's analytics lag several minutes** behind the calls.

**Latency** (wall clock on staging):

| Step | Time |
|---|---|
| Cover | 9–12 s |
| Free preview | about 9 s |
| Paid cover from a preview | 1 s |
| QR | 9–21 s (14 s mean) |
| Refused URL | under 0.5 s |
| Bulk batch of 5 | 54 s |

**Worker CPU:**
- A paid 2048 px QR uses 2.6–3.4 s of the 10 s limit, and a queue run of 5 headers 3.9 s.
- Five 1200×630 covers in one queue run could reach about 8.8 s. That is extrapolated, not measured.

## Review and fixes

An independent review found five defects, fixed each with a test that failed before the fix:

| Severity | Defect |
|---|---|
| High | Deleting a signed cover let the same URL make new images for free. |
| High | The safety check passed images when its answer was incomplete. |
| Medium | The spending caps and the per-account cap did not hold under parallel requests. |
| Medium | A signed cover could be served while another view's charge was still running. |
| Low | A sentence in the privacy policy was wrong. |

**I fixed three more:**
- Deleting a preset a batch had used answered 404.
- A refused signed cover called the model again on every view; it is now remembered for 24 hours.
- A mock variable tripped the "Paddle only" guard test.

**Tests:** 2,685 Workers-runtime tests and 823 Node tests pass, and typecheck passes. The Node suite also passes with the staging, production and AI feature lists.

## Go-live checklist

`linktocard/GO-LIVE-AI.md`.

**Before you start:**
- Your approval of the three tools by name.
- Paddle's written confirmation, both that the account is approved and that AI image generation as built is allowed.
- Real Turnstile keys.
- The budgets.
- Optionally, a Web Risk key.

**Switch on:**
1. The database migration.
2. The binding, already in place.
3. `AI_ENABLED` and the site feature together, with the tests that pin production updated on purpose.
4. Indexing, only when you approve it.
5. Web Risk.

It also has checks after each step, a fast off switch, rollback, and what stays out.

**Before production it also needs** two phones scanning a printed and an on-screen QR code, and checkout live first (GO-LIVE-PAID.md).

## Decisions for you

1. **The Free plan's 100 monthly images do not pay for AI images.** Each costs real money and Free accounts are free to create. AI images need Starter, Pro or top-up credits. Keep or change?
2. **Uploads are checked by the model and count against the shared daily budget,** with no per-account cap. A Free account could use up the day's budget in about 17 minutes. Recommendation: require a credit balance to upload, or count upload checks towards the 500-a-day account cap.
3. **The 500-a-day account cap** could let one account use about 40% of the $2.20 daily budget. Recommendation: 100 a day until you see real use.
4. **Retries on Pro lose money.** Keep the one retry (refusals were 0 of 8 after the polish) and watch it, or drop it on Pro?
5. **When AI is switched off,** stored covers keep working under `/i/ai/`, but signed cover URLs answer 503, even for covers already made. Should stored signed covers keep serving? It is a small change.
6. **AI batches are never deleted** (there is no delete route), so their records stay until the account is deleted.
7. **Should `/docs/ai-images` be noindex** too while the tool pages are?

**Still open from earlier:**
- Labels and name badges (three options in the keyword file).
- The mark on images paid for with a top-up on Free.
- The croppable mark on Free charts.
- "Upgrade" wording while checkout is closed.
- The "Free only" filter.
- The rare double charge of a chart during a plan change.

## Sources

- Measured on staging and in Cloudflare's analytics on 28 November 2026: `reports/ai-samples/cost.md`, `cost.json`, `qr-scan-results.md`, `covers.json`, `bulk.json`, `qr.json`.
- Cloudflare docs, opened on 28 November 2026:
  - [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
  - [FLUX.2 klein 4B launch notes](https://developers.cloudflare.com/changelog/post/2026-01-15-flux-2-klein-4b-workers-ai/)
  - [Turnstile testing keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/)
  - [1.1.1.1 for Families IP addresses](https://developers.cloudflare.com/1.1.1.1/ip-addresses/)
- Google (search summaries, pages not opened): [Safe Browsing permitted use](https://developers.google.com/safe-browsing/reference/Appropriate.Usage), [Web Risk pricing](https://cloud.google.com/web-risk/pricing).
- Paddle (search summaries): [acceptable use help page](https://www.paddle.com/help/start/intro-to-paddle/what-am-i-not-allowed-to-sell-on-paddle), [Paddle blog](https://www.paddle.com/blog/how-paddle-helps-you-buy-and-sell-safely-online). Third-party: [Freemius guide](https://freemius.com/blog/payment-platform-restrictions-ai-apps/).
- Keyword volumes: seodata.dev keyword pages (Google Ads data, US), opened on 28 November 2026.
