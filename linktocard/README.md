# Link To Card

Turn every link into a beautiful share card: an API and a signed-URL service that renders
Open Graph images (PNG, JPEG, WebP) from HTML/CSS templates or five starter templates.
It runs on Cloudflare Workers with Satori and resvg; card images never touch a browser.
PDF documents from HTML templates are built too, printed by Cloudflare Browser Run; they are on in
production since deploy 2 of the tool rollout, 2026-11-30 (see "PDF documents" below). Build v3 adds
bulk documents with certificate verification, a PDF toolkit, cards from links, personalized
email images, connectors for Zapier, Make and n8n, and free funnel pages: built, tested and on
staging since 2026-11-26, each behind its own switch (see "Build v3 tools" below). On 2026-11-27
Ahmad approved only the free pages for production. On 2026-11-30 Ahmad approved all 12 staging tools for
production, in three deploys; deploy 1 (cards from links, chart images and the Zapier, Make and n8n
docs page) is live there since 2026-11-30 (Worker version `a94fefcc-4dd2-4277-9b65-0ac75675277f`), and deploy 2 (HTML to PDF,
the invoice and certificate generators, the PDF toolkit API, bulk documents and email images, with the
free-use caps Ahmad approved on 2026-11-30) is live there since the same day (Worker version
`269d8f7f-bf0f-4d7c-9376-6b996659b5ea`). Deploy 3 (the AI image tools: the OG image generator, bulk blog covers and AI
QR code art, with the home page as a hub of the tools) is live there since 2026-12-01 (Worker version
`5584884f-60cf-4910-99d3-51617b908a95`): approved by Ahmad on 2026-11-30, and for production on 2026-12-01 after their
phone QR scan passed (GO-LIVE.md section 12 step 1 (b)); Whop's rules on AI images were confirmed by Ahmad in writing
on 2026-11-30 (step 1 (a)).

## Status, stated plainly

- **Live in production since 2026-12-18: the free email signature tool** (Worker version
  `c6ad2286-6bd4-45fd-99ce-5bb5d278c6cc`, created 2026-12-18 at 16:17:40 UTC by `npm run deploy:production` from a clean
  git worktree at commit `22d05f6`, on staging first as `ec1b8747-edeb-4e34-afb2-47b789946203`; the version before it,
  `af044845`, is from before the tool, so a rollback to it would take the icons and flags offline, and from now on they
  must stay online; branch `signature-1216`, finished 2026-12-16; changelog, 2026-12-18 "The email signature tool live
  in production", "The email signature tool in production" and 2026-12-16 "The email signature tool"; GO-LIVE.md
  section 22; `docs/proposals/2026-12-email-signature-tool.md`). One page, `/tools/email-signature-generator`, behind
  the site feature `signature`: build a signature, measure it, and shrink one the visitor already has, all in the
  visitor's browser. On 2026-12-18 at 12:54 UTC, after looking at it on staging, the owner wrote: "Everything looks ok,
  deploy it". `deploy:staging` builds it, and `deploy:production` too since that day's release commit; the lead
  deployed it the same day and GO-LIVE.md section 22 ("Done on 2026-12-18") records the versions and the checks (the
  pages and scripts byte-identical to the build, the icon and flag pins, the Content-Security-Policy unchanged, a
  Chromium run, `check:deploy --checkout open --office on` OK; the container reported no changes and the cron is still
  `17 * * * *`). Not done before production: the owner's test of Google Drive and Dropbox share links and the owner's
  tests in Gmail, Outlook, Apple Mail and on an iPhone, so no manual check of GO-LIVE.md section 22 has passed and the
  four `SIGNATURE` lists are unchanged; the Terms and Privacy drafts W-X1 and W-X2 are NOT APPROVED and not on the
  site; LinkedIn's clear space is not confirmed. Since round 2
  (`reports/email-signature-tool/spec-round2.md`) one Worker route serves its icons and logos, `GET /i/s3/...` (since
  round 4's polish 3; `/i/s1/` and `/i/s2/` were retired before production, `reports/email-signature-tool/spec-round4.md`
  1.5), behind the variable `SIGNATURE_ICONS_ENABLED` (`"true"` locally, on staging and, since the release of
  2026-12-18, in production, where it must then stay `"true"` for ever); no binding, secret, migration, cron or
  Content-Security-Policy change. Later on 2026-12-18 (changelog, "The featured tool and the "Made with Link To Card"
  line") the owner asked for the tool as the home page's featured tool ("Make the signature the featured tool") and
  approved a default-on "Made with Link To Card" line at the end of every signature ("Ok add it as you said"); both are
  in the release and live in production with it.
- **Live in production from 2026-12-12: the Roblox pants tile** (version `af044845-434d-428d-bdf9-8329beab335d` at
  100% until the signature release of 2026-12-18, deployed 2026-12-12 with `npm run deploy:production` from a clean
  checkout of commit `338537e`, on staging first as `2ea282f9-87fe-4a42-8aac-19f01aa992b8`; way back:
  `wrangler rollback` to `bfb62c43`): a "Roblox pants" tile next to "Roblox shirt", opening the same template page at
  its pants (changelog, 2026-12-12 "Home page tiles"). `check:deploy --checkout open --office on`: 40 OK; Office stays
  ON; the cron is still `17 * * * *`.
- **Live in production from 2026-12-12: the home tiles change** (version `bfb62c43-51db-4453-83e9-1f9bab6eeef6` at
  100%, deployed 2026-12-12 with `npm run deploy:production` from a clean checkout of commit `b2d1c09`, on staging first
  as `25e6e0cf-534c-4bfc-ac71-55ff4506f042`; way back: `wrangler rollback` to `d3843dde`, which has the Office class):
  "Roblox shirt" on phones, Word, Excel and PowerPoint to PDF as three tiles, and "Roblox shirt" / "Roblox pants" in the
  dashboard (changelog, 2026-12-12 "Home page tiles"). `check:deploy --checkout open --office on`: 40 OK; Office stays
  ON; the cron is still `17 * * * *`.
- **Live in production since 2026-12-12: round 2 and Office to PDF** (Worker `linktocard-production`, version
  `d3843dde-8888-4c31-b0d6-ec2fec058ea2` at 100%, deployed 2026-12-12 at 10:14 UTC with `npm run deploy:production` from
  a clean checkout of commit `a259a52` (tree identical to `b3b9858`, branch `ship-1212`, on staging first as
  `3eff4424-1033-4134-a641-8c360886987e`); the owner: "Approved for production, Office ON"): the Roblox clothing maker,
  the free blank templates, and Word, Excel and PowerPoint to PDF on the container `linktocard-officeconverter-production`.
  That deploy created the class `OfficeConverter`, so no rollback reaches `ebe42ca6` or any older version: `ebe42ca6`
  is the last production version without the container. The way back is `OFFICE_ENABLED = "false"` and a redeploy that
  keeps the class (GO-LIVE section 21). Checked live the same day on a Pro account: one shirt, one `.docx` and one
  `.xlsx`, 1 credit each, charged once (0 to 3 used), and one fake `.docx` refused (422) and not charged;
  `check:deploy --checkout open --office on` passed (40 OK) and the cron is still `17 * * * *`.
- **Live in production from 2026-12-10 to 2026-12-12: game images, round 1** (Worker `linktocard-production`, version
  `ebe42ca6-854b-4990-ac98-7e4bca58edf0` at 100%, deployed 2026-12-10 at 19:16 UTC with `npm run deploy:production` from
  a clean checkout of commit `bc10ce3`, which staging ran first; way back: version `38a8ce5e`; changelog, 2026-12-10
  "Game images, round 1"): the Roblox game icon and thumbnail maker and Fortnite island thumbnails.
- **Staging, 2026-12-10 to 2026-12-12: round 2 and Office to PDF** (staging versions `c223760d` from `a27bde2`,
  `7c6ed9c8` from `0b444f6`, `0f89635d` from `4f7ded1`, then `3eff4424` from `b3b9858`, the commit production runs).
  The owner approved the wording of both on 2026-12-10 and the sentences of the round 2 fixes on 2026-12-12, with
  sentence #3 in the owner's words (changelog, the notes "Owner decisions of 2026-12-10").
- **Live in production since 2026-12-05: the next change** (Worker `linktocard-production`, version
  `38a8ce5e-bea8-4490-89e2-30afd05b9f6d` at 100%, deployed 2026-12-05 at 17:46 UTC with `npm run deploy:production` from
  a clean checkout of commit `29741cd`, which staging ran first (staging Worker version
  `e3f52fb7-52c6-4b68-af02-65de4d2c5abf`); checks in GO-LIVE.md section 20's state line; branch `next-change`, from
  `e32ed0f`; changelog, 2026-12-05 "The next change built"): on the cover and QR tool pages one running paid request per tool (the live hold) and a request reference that
  pays for one image at most; on the bulk page a request reference per batch start, one start per account, the same
  covers answered with the unfinished batch, a logo recognised by its bytes, and the page's re-sends and look, which
  close the known gap of the bullet below; the image frame that never waits on a stuck download, with a JPEG display
  copy of each paid cover and QR code on our pages; the header's session check in `<head>`; the printed "(1 credit)"
  labels; the daily limit's title said once; the sentence for a reply a page cannot read; P6. It changes the server
  (`src/ai/runs.ts`, new; `src/ai/service.ts`, `src/ai/batches.ts`, `src/ai/storage.ts` and the display copy's
  renderers; `ai_running` in `GET /api/me`; `running` and `preview_url` in `GET /api/ai/assets`; the session
  `POST /api/ai/batches` and `GET /api/ai/batches?request_ref=`; `GET /i/ai/{id}-display.jpg`); no migration, secret,
  variable or binding, and the cron stays `17 * * * *`. Its runbook is GO-LIVE.md section 20. The way back is
  `ce64ab9d-ad4b-4ad5-b705-1c2b9e29e0a2`.
- **Live in production since 2026-12-05: the `header-topup` release** (the signed-in header, the dashboard's top-up
  rows, and the cover and QR tools' lookup of a paid request whose answer was lost, with the fixes of each review since;
  changelog from 2026-12-04 "Signed-in header and the top-up on the plan card" to 2026-12-05 "live in production").
  Worker `linktocard-production`, version `ce64ab9d-ad4b-4ad5-b705-1c2b9e29e0a2` at 100%, deployed 2026-12-05 at 09:44
  UTC with `npm run deploy:production` from a clean checkout of commit `e32ed0fa65926c3b1ed79816118698bb2bc1189a` on
  `claude/link-to-card-mvp-a5yy3s`, which staging ran first (staging Worker version
  `69d8a499-1291-46a8-bf5a-17a8adc63393`). The way back is `9a11e570-5523-4449-95c7-7d22e4c23c80` (GO-LIVE.md section 19,
  step 4). Since `7c09065` it changes the server too: `GET /auth/session`, `created_at` and `purchases` in
  `GET /api/me`, `request_ref` on the two session paid routes, and `RL_AI_LIST` on `GET /api/ai/assets` with its one
  new binding; no migration, secret or variable, and the cron stays `17 * * * *`. Ahmad's OK, in the owner's message of
  2026-12-05: "Ahmad approves deploying e32ed0fa65926c3b1ed79816118698bb2bc1189a to production, following GO-LIVE
  section 19." Not tested on real Safari, iOS or Firefox (Gate C waived: not done, not passed). Known gap, accepted by
  the owner and first in the next server change: the bulk page's lost start (GO-LIVE.md section 19, "Known open item"),
  which the next change (bullet above) closes once it is deployed.
- **Live in production since 2026-12-04: one release of four changes, integrated on 2026-12-04** (from production's
  code, `1d56d0b`; no migration). Worker `linktocard-production`, version `9a11e570-5523-4449-95c7-7d22e4c23c80` at
  100%, deployed 2026-12-04 at 10:33 UTC with `npm run deploy:production` from commit `7c09065` on
  `claude/link-to-card-mvp-a5yy3s`, which staging ran first (staging Worker version
  `1b827ff0-9c01-4f69-8d96-efcff84225f5`); the next commit there, `daf042b`, changes only tests, comments and docs
  (changelog, 2026-12-04 "live in production"); the commits after it (the `header-topup` release, bullet above) change
  server code too, and went out on 2026-12-05 from `e32ed0f`, which holds this release too; since then this version is
  that release's way back. The way back of this release is `a1d5479d-152a-4ebb-a910-f9864a3e1cad` (GO-LIVE.md section 18). It holds: PDF renders at once, at most 3 per Free account (top-up holders
  included) and 10 on Starter and Pro (GO-LIVE.md section 14); unpaid AI images deleted after 7 days, with the charge
  guard and drafts 20 and 21 (section 15); the approved wording of 2026-12-01 (evening): the Bulk preview clause in the
  Terms Top-up line, the privacy "Records of PDF renders" row and the print-size wording (section 16); and the PDF
  browser time per account and UTC day, the hourly PDF cost alarm with the top accounts and the approved Terms sentence
  (section 17); with Ahmad's two approvals of 2026-12-04, the `/pricing` and `/docs/limits` top-up sentence with the
  "Preview row 1" exception and the cost alarm email at most once every 6 hours (the hourly check and the top 5 kept).
  Ahmad's words of 2026-12-01: "5. Unpaid AI images: approved. Delete them after 7 days, with the
  charge-code guard so a deleted image can never be charged, plus drafts 20 and 21 as written." and "Run the full suite
  and review as usual, deploy to staging, then send me the results before production." The four shipped in ONE staging
  deploy and ONE production deploy, both from the same commit, in the order of GO-LIVE.md section 18; none of them went
  out alone. Ahmad's OK of 2026-12-04 came after they had seen the staging results. The new legal text is dated the
  ship day, 2026-12-04 (section 18, "The legal dates"), and the live `/terms` and `/privacy` say "Last updated: 4
  December 2026".
- **Deploy 3 of the tool rollout is live in production since 2026-12-01** (Ahmad's words of 2026-11-30: "Deploy 3:
  numbers approved (Workers AI, 1 credit per image, Free plan images don't pay, 3 previews per IP per day, $2.20 daily
  global cap, 100 per account per day). Lower the staging AI cap. Drafts 8 and 9 approved. AI pages may be indexed. I
  allow migration 0009_ai.sql to be applied once, at deploy 3 only. Do not deploy 3 until I confirm Whop's rules on AI
  images and do the phone QR scan."; and of 2026-12-01: "Deploy 3 is approved for production, built from the recorded
  commit, with the hub homepage and the legal changes, and the AI pages' date set to the deploy day. Set the migration
  variable and apply 0009_ai.sql once. Rollback target is 269d8f7f."). Whop's rules: confirmed in writing on 2026-11-30
  (GO-LIVE.md section 12, step 1 (a)); the phone QR scan: passed on 2026-12-01, every code on an iPhone and an Android
  phone, printed and on screen (step 1 (b)). Worker `linktocard-production`, version
  `5584884f-60cf-4910-99d3-51617b908a95` at 100%, created 2026-12-01 at 11:31:50 UTC, deployed with
  `npm run deploy:production` from branch commit `e71cec5`; migration `0009_ai.sql` was applied to production's D1 once,
  at 11:31 UTC right before it (13 commands; D1 time-travel bookmark before it
  `00000034-00000000-00005134-9088580a311f05c67cd6989dbf76a52e`), and production's D1 now has `0001`-`0009`; staging ran
  the same commit first (version `86da1772-ad9d-4b1c-85c5-ccff849c503c`, `check:deploy --checkout closed` OK). The way
  back is deploy 2, `269d8f7f-bf0f-4d7c-9376-6b996659b5ea`, and the soft off (GO-LIVE.md section 12 step 10). Before it,
  on that commit in a clean checkout: typecheck, `npm test` (Workers 3061 passed, 1 skipped; Node 1036 passed) and smoke
  (115 checks) passed, and `check:golive` failed on the deploy 3 hold alone, as it had to. The account-holder email was
  skipped: the read-only list of production's accounts returned two rows, both Ahmad's own (one Free, one Pro; no
  render, AI image, top-up or billing customer), so their rule ("Skip the account-holder email if the only production
  account is mine") held in substance. After it: `check:deploy --checkout open` passed (36 ok, 0 failed; the API key and
  signed URL checks skipped, as no key was set), and the read-only live checks: the four AI pages answer 200, with no
  `noindex`, and are in `sitemap.xml`; `/api/config` says `"ai": {"enabled": true, "turnstile_site_key": null,
  "free_previews": false}`; a free cover preview answers 503 `not_configured` (`turnstile_not_configured`);
  `POST /v1/ai/covers` with an invalid key answers 401 `invalid_api_key` and `/v1/ai/usage` 404; the terms have section
  4b (draft 9) and draft 17b's corrected sentence, the privacy policy draft 8 and the playground line, both "Last
  updated: 1 December 2026"; the home page's `og:image` and `twitter:image` are `og-home.png` (served, 1200 x 630, the
  repository's file byte for byte) and `/tools/share-card-builder` keeps `og.png`; the print-size line is live. Read
  only after the deploy, production's AI tables were empty (`ai_assets`, `ai_batches`, `ai_abuse_log`, `ai_presets`,
  `ai_url_blocklist`: 0 rows each). **Still to do, Ahmad's:** the paid test of step 9, one full-size cover and one QR
  code with credits, the QR code scanned with two phones; their sign-in account is on Pro, so no top-up is needed first.
  **Then option B** (the top-up exemption from the free brake) went out as its own deploy the same day: production
  Worker `a1d5479d-152a-4ebb-a910-f9864a3e1cad` from commit `90f8513`, `check:deploy OK`, live checks passed; the way
  back is deploy 3, `5584884f-60cf-4910-99d3-51617b908a95` (GO-LIVE.md section 13; changelog, 2026-12-01 "Option B").
  The AI image tools: the OG image generator, bulk blog covers and AI QR code art
  (`/tools/og-image-generator`, `/tools/bulk-blog-covers`, `/tools/ai-qr-code-art`), `/docs/ai-images`, the dashboard's
  AI images tab and the `/v1/ai/...` API. `AI_ENABLED` is `"true"` in `[env.production.vars]` (`AI_PROVIDER =
  "workers-ai"` and the `AI` binding were there already), and `npm run deploy:production` builds
  `SITE_FEATURES=previews,localpdf,apidocs,whop,linkcards,charts,integrations,pdf,batch,toolkit,email,ai SITE_PDF=on SITE_AI_INDEX=on SITE_WEB_RISK=off SITE_AI_FREE_PREVIEWS=off`:
  every site feature, so production's site is staging's page for page, except that its four AI pages are indexed
  (no `noindex`, in `sitemap.xml`) and that it offers no free AI preview (`SITE_AI_FREE_PREVIEWS=off`: the AI pages,
  `/docs/ai-images` and the checkers' cover link say that each AI image needs an account and a credit, `/tools` has no
  AI block, and the home page labels the three AI tools "credits"). Against deploy 2's build that adds the four pages
  and 17 files (the AI scripts and stylesheets, the dashboard's AI tab and ten example images), the three AI tiles of
  the home page, `/docs/ai-images` in the docs navigation, "Generate a cover" on the six link preview checkers, the AI
  rule of "What counts as an image?", ten `/v1/ai/...` paths in `openapi.yaml`, and the AI text of the terms (section
  4b) and the privacy policy with drafts 8 and 9, and in the privacy policy drafts 12 to 15 too (changelog; draft 15
  since 2026-12-01 in draft 16's wording), and
  drafts 16, 17, 17b, 18 and 19, approved by Ahmad on 2026-12-01 as worded in the recheck of that day (the privacy
  policy 16 and 18, the terms 17, 17b and 19; changelog; draft 17b since 2026-12-01 in its corrected wording, "…also
  counts"), dated `updated.ai` 2026-12-01, the deploy day, so both show 1 December 2026. The approved numbers are the
  defaults of `AI` in `src/config.ts`, which
  production does not override: `AI.creditsPerImage` 1, `AI.freePlanAllowance` `false`, `AI.freePreviewsPerIpPerDay` 3,
  `AI.dailyNeuronBudget` 200,000 estimated neurons a day (about $2.20 at $0.011 per 1,000; 503 `ai_busy` until 00:00
  UTC once reached), `AI.freeDailyNeuronBudget` 20,000 and `AI.maxImagesPerAccountPerDay` 100. Staging keeps its lower
  budgets (20,000 and 2,000). **Turnstile is still not set up in production, so the free AI previews fail closed:**
  each answers 503 `not_configured` (`details.reason` `turnstile_not_configured`) before anything is counted or
  drawn, `/api/config` says `"free_previews": false`, and production's pages offer no free preview: the cover and QR
  pages make the full-size image with credits (signed in) or lead to the sign-in; paid images never need the check
  (`src/ai/limits.ts`, `tests/ai-turnstile-off.test.ts`). In production the Worker counts Cloudflare's Turnstile test
  values as none, and `check:golive` refuses a test site key there. Since the review of deploy 3 (changelog), a paid
  AI image holds its credit before the first model call, so parallel requests with credits for one image make one
  image; a cover with a fixed id (signed cover URL, bulk item) is made by one request at a time; a model call that
  answered with no usable image counts against the daily budgets; and before `0009_ai.sql` every AI route answers 503
  `not_configured` without calling the model. A credit held by a request that stopped before its charge is free again
  at most `AI.modelCreditHoldMs` (5 minutes) after that request started; until then the account's requests that need it
  answer 503 `credits_held` with the time it is held until, and a bulk item waits for it instead of failing. Since the
  fourth review, an AI cover or QR code is served from `/i/ai/` and listed in the dashboard only once it is charged (the
  batch that takes its credit marks it), and a bulk item whose earlier delivery stored its cover but could not charge it
  is charged by the next delivery, once, with no model call. Since round 6 of the fixes, a bulk item whose cover was
  charged is never failed or cancelled: it ends done and counted in its job's `credits_used`, whatever happens to the
  job (a pause, a resume, a cancel, new AI images paused, an account being deleted, the daily sweep, the owner deleting
  its cover); when our side could not record the charge at once, it shows `running`, not counted yet, until it is
  settled. The deploy 3 hold (`scripts/deploy3-guard.ts` first in `deploy:production`, and its call in `check:golive`)
  is out since the commit that recorded deploy 3: `npm run deploy:production` needs no `DEPLOY3_...` variable, and
  `check:golive` still reads `wrangler.toml` line by line and as wrangler itself does, and refuses where they disagree,
  a `wrangler.json` that wrangler would read instead, and a Turnstile test site key in production. Any later production
  deploy is a plain `npm run deploy:production` of the branch; its rollback target is deploy 3's version,
  `5584884f-60cf-4910-99d3-51617b908a95`. The runbook, command by command, with each step's result, the live checks and
  the way back, is GO-LIVE.md section 12.

- **Deploy 2 of the tool rollout is live in production since 2026-11-30** (Ahmad's words of 2026-11-30: "Deploy 2
  caps: approved. 10 free PDFs a day per network plus a 20-minute daily free browser cap, failed renders
  on paid accounts 20 and 40. Free plan images keep paying for PDFs, so draft 11 is not needed." and
  "Deploy 2 legal: approved, the existing text plus file drafts 1, 7 and 10."). HTML to PDF, the invoice
  generator and the certificate generator (all three behind `PDF_ENABLED` and the site feature `pdf`),
  the PDF toolkit API, bulk documents and email images: `PDF_ENABLED`, `BATCH_ENABLED`,
  `PDF_TOOLKIT_ENABLED` and `EMAIL_FIELDS_ENABLED` are `"true"` in `[env.production.vars]`, and
  `npm run deploy:production` builds the site with
  `SITE_FEATURES=previews,localpdf,apidocs,whop,linkcards,charts,integrations,pdf,batch,toolkit,email SITE_PDF=on`.
  Against the build of deploy 1, that build adds eight pages (`/docs/pdf`, `/tools/html-to-pdf`,
  `/tools/invoice-generator`, `/tools/certificate-generator`, `/guides/html-to-pdf-n8n`,
  `/guides/html-to-pdf-zapier-webhooks`, `/guides/invoice-pdf-from-stripe-webhook`,
  `/guides/personalized-email-images`); `/docs/bulk`, `/docs/pdf-tools` and `/docs/email-images` lose
  their "Not switched on yet" notice and join the sitemap (eleven new URLs) and the docs navigation; the
  home page gains six tiles (email images, PDF toolkit, HTML to PDF, invoice generator, certificate
  generator, bulk documents); the footer and `/tools` gain the three free PDF tools; `openapi.yaml`
  gains 17 paths; the dashboard gains its Bulk documents tab; and the terms and the privacy policy print
  their pdf, batch, toolkit and email blocks with drafts 1, 7 and 10 (changelog), dated
  `updated.pdf`, `updated.batch`, `updated.toolkit` and `updated.email` 2026-11-30, so both still show
  30 November 2026. The caps that keep free use small (`PDF` in `src/config.ts`, changelog): the free
  PDF tools make at most 5 PDFs per hour and, new, 10 per UTC day per network (IPv4 address or IPv6
  /64); free-tool and Free-plan renders stop (429) once their browser time of the last 24 hours passes
  20 minutes; failed renders are capped at 20 per account or site and 40 for an account's signed links
  per UTC day on every plan. Turnstile is prepared, not switched on (no site key, no secret; "Turnstile"
  under "Secrets and configuration"): deploy 2 went out without it, as Ahmad's words allowed ("deploy 2
  may go out without it, relying on the caps"), and it waits for their site key. `AI_ENABLED` stays
  `"false"`; `LINK_CARDS_ENABLED` and `CHARTS_ENABLED` stay `"true"`; nothing
  Whop or Paddle, no binding, no secret and no staging setting changes. Production already has what it
  needs: the `BROWSER` binding, the queue `linktocard-batch-production` and migrations `0006`-`0008`
  (2026-11-27). The `{{open}}` pre-check of GO-LIVE.md 11c ran on production on 2026-11-30 and returned
  0 rows; the one production account is a Free account. Worker `linktocard-production`,
  version `269d8f7f-bf0f-4d7c-9376-6b996659b5ea`, deployed 2026-11-30 at 10:19:54 UTC from branch commit `d509abd`
  with the site build above (52 pages; staging `cb70e5d1-085a-4918-9451-842d82dcacf5`). Before it:
  typecheck, `npm test` (Workers 2920 passed, 1 skipped; Node 926 passed), smoke (114 checks) and
  `check:golive` passed, and production's D1 has migrations `0001`-`0008` applied, with only
  `0009_ai.sql` pending (deploy 3; not applied). On staging `check:deploy --checkout closed` passed,
  a free HTML to PDF answered 200 `application/pdf` (1 page), and `/tools/html-to-pdf`,
  `/tools/invoice-generator`, `/tools/certificate-generator`, `/docs/pdf`, `/docs/bulk`,
  `/docs/pdf-tools` and `/docs/email-images` answered 200. On production
  `check:deploy --checkout open` passed; on linktocard.com a free HTML to PDF answered 200
  `application/pdf`, 1 page, 19,712 bytes, with "Made with Link To Card" in its text; those seven pages
  and `/guides/personalized-email-images` answer 200 and none has a "Not switched on yet" notice;
  `/tools/html-to-pdf` says "5 PDFs per hour and 10 per day"; the live terms say "make at most 5 PDFs
  per hour and 10 per day from one network" and the live privacy policy has drafts 1, 7 and 10 word
  for word; `GET /v/<unknown id>` answers 404 (503 while batches were off); `/v1/batches`,
  `/v1/pdf-tools/merge` and `/v1/pdf` with a bad key answer 401 `invalid_api_key`, while
  `/v1/ai/usage` still answers 503 `not_configured`; and `/tools/og-image-generator`,
  `/tools/ai-qr-code` and `/docs/ai` still answer 404. **Not checked**, as each needs an API key of
  Ahmad's account: a PDF through `POST /v1/pdf`, a real batch, a toolkit merge and an email-image URL
  with `open`. Still open for Ahmad, as before the deploy ("PDF documents", "Free use, capped"): about
  20 prints that hit Browser Run's ~61 s timeout engage the brake for the free tools and for Free
  accounts without top-up images for up to 24 hours. (Whether a Free account that holds top-up images
  counts as Free for the free brake was decided on 2026-12-01: option B, live since then.) The way back
  is `a94fefcc-4dd2-4277-9b65-0ac75675277f` (deploy 1; GO-LIVE-PAID.md, "If something is wrong");
  after it, `/v1/pdf` (signed PDF links included), `POST /api/tools/pdf`, `/v1/batches`,
  `/api/batches` and `/v1/pdf-tools/...` answer 503 `not_configured`, and so does every stored
  `/i/...pdf` (toolkit results and batch documents included); `/v/...` answers its 503 notice page;
  batch rows still queued fail, uncharged; the email starters answer 404; and the open-field images
  (`open`) of emails sent since answer 403 once caches let the request through.
- **Deploy 1 of the tool rollout is live in production since 2026-11-30** (Ahmad's words of 2026-11-30:
  "Approved: turn on all 12 staging tools in production, in three deploys"). Cards from links, chart
  images and the Zapier, Make and n8n docs page: `LINK_CARDS_ENABLED` and `CHARTS_ENABLED` are `"true"`
  in `[env.production.vars]`, and `npm run deploy:production` builds the site with
  `SITE_FEATURES=previews,localpdf,apidocs,whop,linkcards,charts,integrations SITE_PDF=off`. That build
  adds `/tools/chart-maker`, `/tools/pie-chart-maker`, `/tools/bar-graph-maker`,
  `/tools/line-graph-maker`, `/docs/charts` and `/docs/integrations` (connectors still "being prepared
  for listing"); `/docs/link-cards` loses its notice and joins the sitemap and the docs navigation; the
  home page gains the "Cards from links", "Chart images" and "Zapier, Make and n8n" tiles; the docs, limits, pricing
  rules and `openapi.yaml` gain the routes of the two tools; and the terms and the privacy policy print
  their existing cards-from-links and chart maker blocks, with the drafts Ahmad approved on 2026-11-30
  (changelog); the terms and the privacy policy show 30 November 2026. Worker `linktocard-production`,
  version `a94fefcc-4dd2-4277-9b65-0ac75675277f`, deployed 2026-11-30 at 08:55:55 UTC from branch commit `c94badf`
  (staging `68662097-e4d6-4e7b-8d0d-656fe03ed686` at 08:55:25 UTC). `check:deploy --checkout open`
  passed; on linktocard.com the six new pages answer 200, `/docs/link-cards` has no notice,
  `/docs/integrations` names no npm package, the free chart maker's endpoint drew a 1200x600 PNG with
  the Free mark, and `/tools/html-to-pdf`, `/tools/invoice-generator`, `/docs/pdf` and
  `/tools/og-image-generator` still answer 404. The way back is `d04edfe7-8c3d-4b81-8029-df4df93da0d0`;
  after it, every `/v1/link/...` and `/v1/chart/...` URL made since answers 503.
  `PDF_ENABLED`, `BATCH_ENABLED`, `PDF_TOOLKIT_ENABLED`, `EMAIL_FIELDS_ENABLED` and `AI_ENABLED` stayed
  `"false"` in deploy 1 (deploy 2, above, set the first four to `"true"` on 2026-11-30). The invoice
  and certificate generators moved to deploy 2: they render PDFs with Browser Run and share the `pdf`
  site feature and `PDF_ENABLED` with HTML to PDF. Changelog, 2026-11-30.
- **Production runs on https://linktocard.com and sells through Whop since 2026-11-29**
  (Ahmad's words: "Whop approved, go live"; [GO-LIVE-WHOP.md](GO-LIVE-WHOP.md)). Worker
  `linktocard-production`, version `269d8f7f-bf0f-4d7c-9376-6b996659b5ea` since deploy 2 of the rollout (above); before it,
  version `a94fefcc-4dd2-4277-9b65-0ac75675277f` (deploy 1, above); before that,
  version `d04edfe7-8c3d-4b81-8029-df4df93da0d0`, deployed 2026-11-30 at
  07:05:36 UTC from branch commit `dfdede5`: "an account it names" in that section 5 item (only
  `privacy.html` changed; `check:deploy --checkout open` passed; the live Worker's code carries the
  `error:` wording "it may not have been applied, check the record"). Before it, version
  `50bb6bf1-b41c-4680-9dd1-0c18a94c59c6`, deployed 2026-11-30 at
  03:16:40 UTC from branch commit `ab8fa14`: privacy policy section 5 now says how long our Whop alerts
  stay in the support mailbox (only `privacy.html` changed; `check:deploy --checkout open` passed and
  the live `/privacy` shows the item, dated 30 November 2026). Before it, version
  `140cd4a6-5e36-489d-a9c5-0bafb99b1d67`, deployed 2026-11-30 at
  03:04:09 UTC from branch commit `d576177`: an `error:` alert now says the event may not have been
  applied and to check the record (changelog); no site file changed, and `check:deploy --checkout
  open` passed. Before it, version `74355272-98f7-4c83-a884-8683a920da8e`, deployed 2026-11-30 at
  02:30:26 UTC from branch commit `2bdfcc6`: the go-live code plus the email alert on a Whop payment or
  membership that was not applied ("Billing provider switch"), and the privacy policy's sentence about
  it in Resend's row, which Ahmad approved word for word; only `privacy.html` changed among the site
  files. `npm run check:deploy -- https://linktocard.com --checkout open` passed after it, and the live
  `/privacy` shows the sentence and "Last updated: 30 November 2026". No alert has been sent in
  production yet (none can be without a real `ignored:` or `error:` event of the three plans). Before
  it, version `da9c04f6-e856-42ba-81ef-fac04278cf08`, deployed 2026-11-29 at
  23:35:56 UTC from branch commit `6dbce86`: `BILLING_PROVIDER = "whop"`, `CHECKOUT_ENABLED = "true"`,
  the site feature `whop` (pricing, home page, footer, terms, privacy and refund policy name Whop;
  terms and refund policy dated 29 November 2026, the privacy policy 30 November 2026 since the alert).
  `AI_ENABLED` and the other tool switches are unchanged (`"false"`). Both
  Whop secrets were set on production at 23:34:58 and 23:34:59 UTC, before that deploy.
  `npm run check:deploy -- https://linktocard.com --checkout open` passed right after it (billing
  provider whop, checkout open, Whop environment production, the unsigned webhook POST answered 401
  "Invalid Whop signature.", the Whop sentence on `/terms`). GO-LIVE-WHOP check 4 passed: Whop's test
  `payment.succeeded` to the production webhook at 23:46:25 UTC answered 200
  `{"ok":true,"result":"ignored:unknown_plan"}`, so the secret's value matches Whop's (one
  `webhook_events` row, no `error:` row). Ahmad confirmed in Whop (2026-11-30, just after midnight
  UTC) that the production webhook `hook_rtIroeI9K5hzY` is enabled, on API version `2026-11-25`, with
  exactly the eight events and subaccount events off, and that the three live plans are Starter
  $9/month, Pro $29/month and the top-up $8 one-time, USD, tax type Exclusive, all hidden from the
  store page. **Not shown:** a real purchase: Ahmad's decision is to skip check 5 for now ("the first real customer will be the test"), so no Whop purchase has been made
  anywhere yet and the first one is a customer's. The way back from "an account it names" is version
  `50bb6bf1-b41c-4680-9dd1-0c18a94c59c6` ("the account it names"); from the retention item, version
  `140cd4a6-5e36-489d-a9c5-0bafb99b1d67` (same code, privacy policy without it); from the new wording,
  `74355272-98f7-4c83-a884-8683a920da8e` (the alert with its first wording, the same site); from the
  alert altogether, `da9c04f6-e856-42ba-81ef-fac04278cf08` (go-live, with the Whop webhook route and no
  alert; its privacy policy is the 29 November text). Before go-live is version
  `66f92e43-af32-40b0-b977-cb1c894711f9` (with both Whop secrets), which has no Whop webhook route:
  GO-LIVE-WHOP "If something is wrong". Production first went live on
  2026-11-23 (`www` redirects to the bare domain); zone settings still to change by hand are in
  GO-LIVE.md section 4a.
- **Live Paddle is configured** (2026-11-23) but sells nothing while `BILLING_PROVIDER` is `"whop"`:
  the same three products and prices as the sandbox, a live client token and webhook destination,
  live keys stored as Worker secrets, all kept so that a switch back stays one setting away.
  GO-LIVE.md section 6.
- **Staging runs on Cloudflare** at https://linktocard-staging.names-on-base.workers.dev. Until
  2026-11-29 it sold through the Paddle sandbox; it now runs the same Whop code as production
  (version `ba4f05d0-94d1-4b59-bf30-c45a07b52177`, commit `dfdede5`, deployed 2026-11-30,
  `check:deploy --checkout closed` passed; before it `8930f969-516d-4fa7-b69d-2467dbaecdf3` from
  `ab8fa14`, `0565ddf9-9663-47d4-8fb1-7ad488f61a9f` from
  `d576177`, `78065dfa-0b4c-4bc4-84c4-97798c7830be` from
  `2bdfcc6` and `eb6e1397-0e7a-4477-afc6-1f0142d6a3d6` from `6dbce86`). Staging has no Whop webhook, so it sends no alert. GO-LIVE-WHOP step 3 is done: staging's webhook and API key are deleted in the live Whop
  business and its `WHOP_API_KEY` Worker secret is removed (2026-11-29), so staging's `/api/config`
  says `"checkout_open": false` and its plan buttons say "Coming soon"; `WHOP_WEBHOOK_SECRET` stays.
  Measured there: CPU
  time median 4 ms, 90th percentile 376 ms, maximum 636 ms per request.
- **Whop billing** (owner's build request of 2026-11-29; Whop API version `2026-11-25`). One setting
  per environment, `BILLING_PROVIDER`, picks where new checkouts go: `"whop"` on staging and
  production, `"paddle"` locally. The Paddle code stays and keeps its tests. Checkout opens only with
  both Whop secrets set (without the webhook secret the plan buttons say "Coming soon" and the webhook
  answers 503). What has run against Whop so far: one `payment.succeeded` test delivery to staging on
  2026-11-29 at 17:36 UTC, signed and processed (`ignored:unknown_plan`, what a dashboard test event
  gives); no purchase yet. See "Billing provider switch".
- **Paddle sandbox works end to end on staging** (2026-11-22): a checkout with Paddle's test
  card switched a dashboard account to Starter within 7 seconds; switching to Pro (prorated)
  and back (not billed), a top-up (1,000 images credited), the billing portal link and a
  period-end cancellation all worked, with every webhook verified and logged. The site's
  Content-Security-Policy let the checkout load. **Live Paddle has not been used**.
- Sign-in email works on staging: a magic link sent through Resend from `login@linktocard.com`
  arrived in a Gmail inbox (not spam) within a second and signed in.
- The seller is named on the site: Ahmad Shaaban, trading as Link To Card, Nahr Street, Shehim,
  Chouf, Lebanon (terms, privacy, refund policy, and a one-line notice in every page's footer).
  The legal pages are still drafts written with AI assistance; see "Assumptions to confirm".
  `npm run deploy:production` refuses to run if a placeholder ever returns to a page.
- Whether Paddle can pay out to an individual in Lebanon is unverified. Read
  [GO-LIVE.md](GO-LIVE.md) step 0 before spending money on anything.
- **The home page as a grid of every tool went to production on 2026-11-28** (owner decision of
  2026-11-28; Worker `7ad2e85a`), and deploy 3 replaced it with the hub on 2026-12-01 (next item). Both list every tool the build publishes, from `site/tools.catalog.ts`. In the hub the longest
  column (Images & previews, 10 tiles) runs below the first screen at 1366 x 768 and 1280 x 720 (review finding
  SEO-0-2; your words of 2026-12-01: "The 1366×768 scroll for the last three Images tiles is fine"); `site.css` was
  not changed, and its comments still describe the 19-tool fit. Checked in headless Chromium only. Changelog,
  2026-11-28.
- **The home page as a neutral hub for every live tool is live in production since deploy 3, 2026-12-01** (owner's
  spec of 2026-11-30, staging first; approved for production with deploy 3: "with the hub homepage"; its own social
  image, `og-home.png`, is served there). The h1 says what the site is,
  the tiles are in four groups (Images & previews, PDF & documents, AI images, Automation) under a "Featured" slot
  set by `featuredTool` in `site/site.config.json`, and the share card builder (the old playground and its sections)
  moved to `/tools/share-card-builder`. Checked against local builds and a local `wrangler dev` in headless Chromium
  only. Changelog, 2026-11-30 ("The home page becomes a neutral hub").
- **Chart images (API plus free chart maker) are on staging; production gets them with deploy 1 of
  the rollout, deployed 2026-11-30** (owner decision of 2026-11-28; approved for production on
  2026-11-30). The Worker routes are on staging (`CHARTS_ENABLED` `"true"`); `CHARTS_ENABLED` is now
  `"true"` in `[env.production.vars]` too, which takes effect with the next production deploy. The
  site feature `charts` (four chart maker pages, `/docs/charts`, the home page tile) is in
  `deploy:staging` and, since the same change, `deploy:production`; it was checked against a local
  `wrangler dev` in headless Chromium. Changelog, 2026-11-28 and 2026-11-30.
- **AI image tools are on staging since 2026-11-28, and in production since deploy 3 of the rollout,
  2026-12-01** (owner's build request "AI image tools on Cloudflare" of 2026-11-28: "Staging only until
  I approve."; approved for production on 2026-11-30, first item of this list). Three
  tools: an OG image generator, bulk blog covers and AI QR code art, plus `/docs/ai-images`. The
  model (Black Forest Labs' FLUX.2 [klein] on Cloudflare Workers AI) draws only the background, from
  a prompt made of our own words and enums; the text, logo and QR code are drawn by our renderer.
  The production Worker has `AI_ENABLED` `"true"` since deploy 3 (version `5584884f-60cf-4910-99d3-51617b908a95`), and
  the site feature `ai` is in `deploy:staging` and, since deploy 3, `deploy:production`. On staging the
  three tool pages and `/docs/ai-images` carry `noindex` until `SITE_AI_INDEX=on`, which production's build sets. The owner's
  decisions of 2026-11-28 are in the code and tested, and live since deploy 3: logo uploads need a Starter or
  Pro plan or top-up images and are capped per account per day (`AI.maxUploadsPerAccountPerDay`),
  the daily cap of AI images per account is lower (`AI.maxImagesPerAccountPerDay`), the one retry
  happens only after the output check refuses an image and each refusal is counted per UTC day in
  D1 (`tool_usage` bucket `ai-check:...`, query in GO-LIVE-AI.md; no staging counts read yet), and
  with `AI_ENABLED` off only new generations stop: paid signed covers keep showing from R2 and the
  dashboard tab turns read-only. The pages, the "Generate a cover" button
  of the six link preview checkers and the dashboard's AI images tab are wired to the routes and were
  driven in headless Chromium against a local `wrangler dev` with the mock model, not against
  Workers AI or a real Turnstile widget. Checklist: [GO-LIVE-AI.md](GO-LIVE-AI.md).
  Changelog, 2026-11-28.
- **The top-up without a subscription is in production, and on sale there since checkout opened
  through Whop on 2026-11-29** (owner decision of 2026-11-28). A Free account can buy the $8 top-up;
  it stays on Free, with the corner mark. The code went to production with the deploy of 2026-11-28
  (`7ad2e85a`), while checkout there was still closed; since version `da9c04f6` (2026-11-29,
  `CHECKOUT_ENABLED = "true"`, `BILLING_PROVIDER = "whop"`) it can be bought, and the pages' "coming
  soon" notes stay hidden (`site.js` treats a Whop checkout as open). Not run with a real sandbox
  checkout yet, and no Whop purchase has been made anywhere yet (the Whop item above). Changelog,
  2026-11-28.
- **Build v3 (2026-11-26) is on staging; production has only the approved free pages (2026-11-27).**
  Checked on staging with real renders
  the same day: a 3-row certificate batch ran through the queue (6 images charged, each PDF with its
  certificate ID, a verify link and a QR code that decodes to its `/v/{id}` page, which loads with no
  console errors), and its ZIP is a valid archive of the 3 PDFs; the toolkit's merge, fields, stamp
  (the Free line printed) and from-images answered; a card built from https://www.cloudflare.com/
  rendered; an email banner signed with `open=name` rendered for two names and a tampered signed
  value answered 403; the 13 new public pages answer 200. The connectors are not published.
  Its four Worker switches (`BATCH_ENABLED`,
  `PDF_TOOLKIT_ENABLED`, `LINK_CARDS_ENABLED`, `EMAIL_FIELDS_ENABLED`) are `"true"` locally, in the
  staging configuration and, since the rollout, in production: `LINK_CARDS_ENABLED` with deploy 1 and
  the other three with deploy 2 (both deployed 2026-11-30). Production got its queue
  (`linktocard-batch-production`, idle while `BATCH_ENABLED` was off) and migrations `0006`-`0008`
  on 2026-11-27, before that day's deploy (GO-LIVE.md section 11a).
- **Production publishes only the approved free pages** (owner decision of 2026-11-27; deployed to
  staging and then production on 2026-11-27, production Worker version `f0eb445e`; the audit fixes the
  same day, production `bb46082a`, staging `909574bd`; analytics and Terms decisions the same day,
  production `65d05a46`, staging `eea07147`; the new homepage, the top-up wording and the Terms date of
  2026-11-28 deployed on 2026-11-28 as production `7ad2e85a-6eec-42a6-8b69-41cf25c0fd9a`, rollback `65d05a46`, then
  the same day the cache fix (stylesheet and script links versioned by content, CSS and JS revalidated on every load)
  as `07d4ff54-7e2d-41a6-a037-00114058a34a`, rollback `7ad2e85a`,
  with charts and AI image tools held off by `CHARTS_ENABLED` and `AI_ENABLED` and migration `0009` not applied). Live checks
  that day: on staging, an email image counted 1 on its first open and 0 on four repeats (Free and
  Pro, 2 images for 7 opens), the five social starters answered 400 at the email size on
  `/v1/images`, `/api/sign` and `/api/preview` while inline HTML still rendered 1200 x 400, and a
  new certificate's `/v/{id}` page printed the home page's footer; on production, the 12 approved
  pages answer 200, the four docs pages carry their notice and `noindex`, `/docs/integrations` and
  the other unapproved pages answer 404, and `POST /v1/pdf`, `/v1/batches`, `/v1/pdf-tools/merge`
  and `/v1/cards/from-url` answer 503 `not_configured`. `npm run deploy:production` builds the site with
  `SITE_FEATURES=previews,localpdf,apidocs SITE_PDF=off`: the tools hub `/tools`, the five one-app
  preview checkers, `/tools/merge-pdf` and `/tools/image-to-pdf` (they run in the browser and count
  nothing), and the docs pages `/docs/bulk`, `/docs/pdf-tools`, `/docs/link-cards` and
  `/docs/email-images`, each opening with a notice that its API is not switched on yet, `noindex`
  and out of the sitemap and the docs navigation. `/docs/integrations` is not published in
  production: the connectors stay unpublished (decision 6), and its "one HTTP request today" list
  names endpoints that are off there. `PDF_ENABLED`, `BATCH_ENABLED`, `PDF_TOOLKIT_ENABLED`, `EMAIL_FIELDS_ENABLED` and
  `LINK_CARDS_ENABLED` stayed `"false"` there; PDFs, bulk documents, the toolkit and email images waited
  for deploy 2 of the rollout (first item of this list, deployed 2026-11-30). Deploy 1 (second item of this list) turns on
  cards from links and chart images and publishes `/docs/integrations`, whose production build names
  only endpoints that are on there. The connectors are not published. `CHECKOUT_ENABLED` and Paddle
  are unchanged. `tests/node/production-site.test.ts` checks the production build page by page
  against the Whop build before deploy 1 and against that build plus the features of deploys 1 and 2,
  and keeps deploy 1's build as the state before deploy 2.

## What it does

- `GET /v1/og/{siteId}/{template}.{png|jpg|webp}?...&sig=...`: a signed image URL for a
  page's `og:image` tag. Rendered on the first request, stored, then served from cache.
- `POST /v1/images`: render with an API key, returns a hosted image URL (or the bytes).
- `GET /v1/usage`, `GET /v1/templates`.
- PDF documents (built; on staging, and in production since deploy 2 of the rollout, 2026-11-30):
  `POST /v1/pdf`, signed
  `GET /v1/pdf/{siteId}/{template}.pdf` links, stored PDFs under `/i/...pdf`, five PDF starter
  templates, and three free tools (`/tools/html-to-pdf`, `/tools/invoice-generator`,
  `/tools/certificate-generator`).
- Build v3 tools (built; on locally and in the staging configuration, and in production since the
  rollout: cards from links with deploy 1, bulk documents, the PDF toolkit and email images with deploy
  2, both on 2026-11-30; GO-LIVE.md section 11):
  - **Bulk documents** (`BATCH_ENABLED`, needs PDFs): `POST /v1/batches` makes one PDF per row through
    a Cloudflare Queue, `GET /v1/batches[/{id}]`, ZIP downloads in parts (`/zip?part=N`, at most
    `BATCH.zipPartMaxEntries` files and `BATCH.zipPartMaxBytes` each), cancel, and a dashboard
    **Bulk documents** tab that reads a CSV in the browser. Optional certificate records with a
    public page `GET /v/{id}` (and `.json`), a QR code on the certificate template, and revoking.
  - **PDF toolkit** (`PDF_TOOLKIT_ENABLED`): `POST /v1/pdf-tools/{merge|split|stamp|fill|fields|from-images|protect}`
    with @cantoo/pdf-lib in the Worker, no browser; JSON or multipart uploads.
  - **Cards from links** (`LINK_CARDS_ENABLED`): `POST /v1/cards/from-url` and signed
    `GET /v1/link/{siteId}/{template}.{ext}?url=...` URLs, made from a page's own metadata.
  - **Personalized email images** (`EMAIL_FIELDS_ENABLED`): signed card URLs with `open` fields an
    email platform fills in, a daily cap per site, and two email starter templates.
  - **Connectors** in `integrations/` (Zapier, Make, n8n): not published; `integrations/README.md`.
  - **Free pages** (site features only): `/tools` (the tool hub), five one-app link preview
    checkers, and `/tools/merge-pdf` and `/tools/image-to-pdf`, which work entirely in the browser.
- Email signature icons (built; on staging, and in production since the release of 2026-12-18, `c6ad2286`; `SIGNATURE_ICONS_ENABLED`, `src/signature/route.ts`):
  `GET /i/s3/{glyph}-{rrggbb}-{px}.png` (and HEAD), a contact icon or network logo of the email signature tool, drawn
  from a stored recipe in the requested colour at 2x of a CSS size, for the signatures the tool copies and its preview.
  Glyph, colour and size are checked against `src/signature/icon-catalog.ts` and `SIGNATURE` in `src/config.ts`; a
  network's logo only in the colours its brand rules allow. Anything else, or the switch off, answers like any
  unknown image. `Cache-Control: public, max-age=31536000, immutable` and `caches.default`; no log, no rate limit, no
  storage. What a URL under `/i/s3/` returns never changes and is never removed (sent emails point at it; a redraw
  goes to `/i/s4/`); `tests/node/fixtures/signature/icons-s3-sha256.json` pins the bytes (GO-LIVE.md section 22).
  `/i/s2/` replaced `/i/s1/` before production (round 4: a pale rim on three two-tone logos, LinkedIn's [in] square),
  and `/i/s3/` replaced `/i/s2/` (round 4, polish 3: Facebook's and Pinterest's white mark stopped one device pixel
  short of the disc's edge); `/i/s1/` was only ever served on staging, `/i/s2/` never, and both answer like any unknown
  image.
- A dashboard: sign in by email link, sites and signing secrets, signed-URL builder,
  template editor with live preview, API keys, custom fonts on paid plans, usage, billing.
- A marketing site: a home page that lists every tool the build publishes (search, filter chips, a "Featured"
  slot), the share card builder at `/tools/share-card-builder` with its live playground, pricing, docs,
  comparisons and legal pages.

Deliberately not built: website screenshots, video or GIF, a visual editor, AI image
generation, team accounts, automatic overage billing, any payment processor other than Paddle and
Whop.
Also not built in build v3, by the owner's decision: a screenshot API, e-signatures, PDF
compression, Office conversion or OCR, dynamic QR codes, a public receipt generator and
monitoring.

## Stack

| Part | Choice |
| --- | --- |
| Runtime | One Cloudflare Worker (TypeScript, Hono) plus Workers Static Assets for the site |
| Rendering | Satori (HTML/CSS to SVG), resvg-wasm (SVG to pixels), jSquash (JPEG, WebP) |
| PDF documents | Cloudflare Browser Run quick action (`env.BROWSER.quickAction('pdf', ...)`), bound on staging and production only |
| Bulk documents | Cloudflare Queues (`BATCH_QUEUE`, producer and consumer in the same Worker), QR codes with uqr |
| PDF toolkit | @cantoo/pdf-lib in the Worker; pdf-lib in the browser for the two in-browser tools, bundled with esbuild |
| Data | D1 (accounts, keys, templates, usage, webhook log, PDF browser time, batches and certificate records), R2 (rendered images and PDFs, fonts) |
| Email | Resend (sign-in links, quota warnings, contact form) |
| Billing | Paddle Billing (Paddle.js overlay checkout, customer portal, webhooks) or Whop (a checkout the Worker creates, the buyer's Whop billing page, Standard Webhooks), one per environment by `BILLING_PROVIDER`; no SDK of either |
| Tooling | Wrangler, Vitest with the Cloudflare pool, plain Node for the site build |

The site is plain HTML, CSS and JavaScript generated by `scripts/build-site.ts`. There is no
front-end framework and no CSS bundler. One script is bundled: `npm run build:browser`
(`scripts/build-browser-bundles.mts`, run first by `npm run build:site`) packs pdf-lib with esbuild
into `site/public/assets/js/vendor/pdf-local.js` for `/tools/merge-pdf` and `/tools/image-to-pdf`.
That file is a build output and is git-ignored.

## Run it locally

Needs Node 22 or newer.

```sh
npm install
cp .dev.vars.example .dev.vars        # then set SIGNING_MASTER_SECRET to any long random string
npm run db:migrate:local
npm run dev                           # http://localhost:8787
```

Signing in locally: with no `RESEND_API_KEY`, no email is sent. The sign-in page shows the
link directly (and the terminal prints it). This shortcut exists only when `ENVIRONMENT` is
`development` or `test`.

Regenerate the starter-template sample images after changing a template: `npm run samples`.

`npm run dev` builds the site without the PDF pages. To see them locally, build with the switch
on and start Wrangler yourself: `SITE_PDF=on npm run build:site && npx wrangler dev`. Locally
every PDF endpoint answers 503 `not_configured`: Browser Run is bound only on staging and
production, so `wrangler dev` and the test pool start without a network connection. For the same
reason bulk documents answer 503 "PDF rendering is not enabled yet." under `wrangler dev`, which
runs a local queue all the same; the toolkit and email images work there, and cards from links
whenever the local Worker can reach the page. The
build v3 pages: `SITE_FEATURES=pdf,batch,toolkit,linkcards,email,previews,integrations,localpdf,apidocs SITE_PDF=on npm run build:site`; the production site (deploy 2): `SITE_FEATURES=previews,localpdf,apidocs,whop,linkcards,charts,integrations,pdf,batch,toolkit,email SITE_PDF=on npm run build:site`.

## Tests

```sh
npm test            # builds the site, then both suites
npm run typecheck   # both TypeScript projects
npm run smoke       # the whole product over HTTP against a real `wrangler dev`
```

- `tests/*.test.ts` run inside `workerd` with local D1, R2 and rate limiters
  (`npm run test:workers`).
- `tests/node/*.test.ts` run in Node: the site build, docs, signing examples in three
  languages, the Paddle catalog instructions, and the dependency guard (`npm run test:node`).
- Whop billing: `tests/whop-webhook.test.ts` (signatures with Whop's documented scheme and a test
  vector, idempotency, every event in the 2026-11-25 shape the pinned webhook delivers, and the main
  paths in the older shapes, from `tests/fixtures/whop/`) and
  `tests/whop-checkout.test.ts` (`/api/billing/checkout`, `/api/config`, `/api/me`, the portal and
  change-plan with Whop's API mocked) and `tests/whop-alert.test.ts` (the owner's alert on a payment or
  membership that was not applied: which results alert, the normal flows that send nothing, the rate
  limit, the unchanged webhook answer and what the email may contain) in `workerd`; in Node, `tests/node/whop-site.test.ts` (the
  `whop` site feature in each build, and `BILLING_PROVIDER` of each environment matching its build).
  The site build is tested with the PDF switch both off and on (`SITE_PDF`), and with each
  build v3 feature (`SITE_FEATURES`).
- `tests/pdf-*.test.ts` cover PDF documents against a mocked Browser Run binding
  (`tests/pdf-helpers.ts`); page counting is checked against real Chrome PDFs in
  `tests/fixtures/pdf/`. The real renderer cannot be reached from a test or from `wrangler dev`.
- Build v3: `tests/batch*.test.ts` and `tests/batches-*.test.ts` (rows, queue consumer, ZIP parts,
  routes, an end-to-end batch through the Worker's own `queue()` and one through the pool's real
  local queue), `tests/verify-page.test.ts`, `tests/zip.test.ts`, `tests/pdftools-*.test.ts`,
  `tests/cards-*.test.ts`, `tests/email-*.test.ts`; in Node, the v3 docs and site statements
  (`tests/node/v3-docs-draft.test.ts`, `tests/node/v3-site.test.ts`), the email pages, the preview
  pages, the dashboard Bulk tab, the in-browser PDF tools, the queue settings in `wrangler.toml` and
  the three connectors' copies of the service's choices (`tests/node/*-connector-sync.test.ts`).
- AI images: in Node, `tests/node/ai-site.test.ts` (the three tool pages, `/docs/ai-images`, the legal
  blocks and `SITE_AI_INDEX`/`SITE_WEB_RISK` in each build, every number against `AI` in
  `src/config.ts`, the OpenAPI paths, the page script's request builders against the contract, the
  pages' wording without Turnstile, and that `GO-LIVE-AI.md` names only commands, files and variables
  that exist); in `workerd`, `tests/ai-turnstile-off.test.ts` (deploy 3 before the Turnstile keys: the free
  previews fail closed with 503 `not_configured`, paid images work without the check, the approved numbers as the
  defaults of `AI`); in Node, `tests/node/deploy3-golive.test.ts` (the daily AI budgets in `wrangler.toml`: production
  sets none above the defaults, staging keeps 20,000 and 2,000; `check:golive` refuses a Turnstile test site key in
  production and a watched variable that wrangler reads otherwise) and `tests/node/deploy3-guard.test.ts` (the readers
  of `wrangler.toml` that `check:golive` runs; the deploy 3 hold they also tested was taken out once deploy 3 was
  live, 2026-12-01); in `workerd`,
  `tests/ai-credit-hold.test.ts` (the credit held before the model call: parallel paid covers, QR codes, signed cover
  views and bulk items with credits for fewer images than requests), `tests/ai-billed-output.test.ts` (unusable model
  answers and timed-out checks counted against the budgets, Turnstile test values in production) and
  `tests/ai-migration-lag.test.ts` (AI on before `0009_ai.sql`: 503 `not_configured`, no model call).
- Chart images: `tests/charts-*.test.ts` in `workerd`; in Node, `tests/node/charts-site.test.ts` (the
  chart pages in each build, the documented Node signer against `src/charts/url.ts`, the field tables
  against `src/charts/spec.ts`, the chart maker's helpers, the OpenAPI numbers against `CHARTS`). The
  connectors' own suites run in their folders (`integrations/README.md`), not in `npm test`.
- `npm run smoke` starts `wrangler dev` on port 8799 with a throw-away database, signs in,
  creates a key and a site, renders, checks caching and counting, checks that every PDF
  endpoint answers 503 without Browser Run, checks the build v3 routes it can reach there (an
  email image with an open field, counted once and not on three repeat opens; the social starters'
  400 `size_not_supported` at the email size, also with every switch off; a 404 verification page with its own CSP, a link card's 403, the
  bulk documents' 503, toolkit merges and stamps of the test fixtures, a form's fields), and stops
  the server. It then starts `wrangler dev` twice more on the same data: once with `APP_URL` and
  `SITE_URL` on an unassigned IPv6 address, so cards from links are made from the Worker's own
  `/pricing` page (read from the static assets, nothing leaves the machine): `POST
  /v1/cards/from-url`, a signed `/v1/link/...` URL and `/playground/from-check/...`; and once with
  the four build v3 switches `"false"` (as in production for PDFs, bulk documents, the PDF toolkit and
  email images; cards from links are on there since deploy 1), where every new route answers 503 and
  cards and signed URLs still work. It ends with the site built as configured.

The build request's acceptance list maps to `tests/acceptance.test.ts`, one test per item:

| # | Requirement | Test |
| --- | --- | --- |
| 1 | Playground render is a valid PNG, about 1200x630 | acceptance 1 |
| 2 | Signed URL without a valid signature is rejected | acceptance 2 |
| 3 | Valid signature returns the requested image type and is cacheable | acceptance 3 |
| 4 | An identical second request is served from cache and not counted | acceptance 4 |
| 5 | A failed render is not counted | acceptance 5 |
| 6 | After 100 Free renders the next unique render is HTTP 402 with a JSON error | acceptance 6 |
| 7 | API key works; a revoked key is rejected | acceptance 7 |
| 8 | Starter purchase flips the plan; cancellation returns to Free at period end | acceptance 8 (signed example events, not a real checkout) |
| 9 | Replaying a webhook event id does not double-credit a top-up | acceptance 9 |
| 10 | The image proxy refuses 127.0.0.1, 10.0.0.0/8, 169.254.169.254, oversize and non-image | acceptance 10, `tests/ssrf.test.ts` |
| 11 | /terms, /privacy, /refund, /pricing are public and carry the required wording | `tests/node/site.test.ts`, `npm run smoke` |
| 12 | No Stripe, Lemon Squeezy, Playwright or Puppeteer dependency | `tests/node/forbidden-deps.test.ts` |

Item 8 is the one that a test cannot fully prove. The real sandbox checkout is a manual
step in [GO-LIVE.md](GO-LIVE.md) section 3.

## Secrets and configuration

No secret is ever committed. Locally they live in `.dev.vars` (git-ignored). On Cloudflare
they are set with `npx wrangler secret put <NAME> --env staging|production`.

### Secrets (6)

| Name | What it is | Where it comes from |
| --- | --- | --- |
| `SIGNING_MASTER_SECRET` | Master key. Every site's signing secret is derived from it. Changing it breaks every signed URL of every customer. | You generate it: `openssl rand -base64 48`. Keep a copy in a password manager. Use a different one per environment. |
| `RESEND_API_KEY` | Sends sign-in links, quota warnings and contact-form mail, and the Worker's alerts to `SUPPORT_EMAIL`. | Resend dashboard, API Keys |
| `PADDLE_API_KEY` | Server-side Paddle API: customer portal sessions and plan changes. | Paddle dashboard, Developer Tools, Authentication. Sandbox key on staging, live key on production. |
| `PADDLE_WEBHOOK_SECRET` | Verifies webhook signatures. Several values may be separated by commas while rotating. | Paddle dashboard, Developer Tools, Notifications, the destination's secret key |
| `WHOP_API_KEY` | Server-side Whop API: creates each checkout, reads a membership's billing page, ends a replaced Starter membership at its period's end. Permissions `checkout_configuration:create`, `checkout_configuration:delete`, `member:basic:read` and `member:manage` only, never `payment:manage`. | Whop dashboard, Developer, Account API Keys (`scripts/setup-whop.md` section 5). One key per environment; a sandbox key with `WHOP_ENVIRONMENT = "sandbox"`. |
| `WHOP_WEBHOOK_SECRET` | Verifies Whop webhook signatures (the `ws_...` value as Whop shows it, prefix included). Several values may be separated by commas while rotating. Without it `/api/webhooks/whop` answers 503, and the Whop checkout stays closed (a purchase could not reach the account). | Whop dashboard, Developer, the webhook's Secret column (`scripts/setup-whop.md` section 3) |

### Variables (not secret, in `wrangler.toml` per environment)

| Name | Meaning |
| --- | --- |
| `ENVIRONMENT` | `development`, `staging` or `production` |
| `APP_URL` | Public origin of this deployment, no trailing slash. Sign-in links, image URLs and the same-origin check use it. |
| `SUPPORT_EMAIL` | Shown in error messages and emails; receives the contact form and the Worker's alerts to the owner, among them the Whop alert on a payment or membership that was not applied ("Billing provider switch"). Empty: the Whop alert is not sent (one log line per event); the other alerts still try to send, with no recipient |
| `MAIL_FROM` | Sender of outgoing email. Its domain must be verified in Resend. |
| `PADDLE_ENV` | `sandbox` or `production` |
| `PADDLE_CLIENT_TOKEN` | Paddle.js client-side token. Public by design. |
| `PADDLE_PRICE_STARTER`, `PADDLE_PRICE_PRO`, `PADDLE_PRICE_TOPUP` | The three Paddle price ids (`pri_...`) |
| `CHECKOUT_ENABLED` | `"true"` opens checkout once the selected provider's values are set; anything else keeps it closed ("Coming soon"). `"true"` locally, on staging and, since 2026-11-29 (GO-LIVE-WHOP.md), on production |
| `BILLING_PROVIDER` | Where new checkouts go: exactly `"whop"` selects Whop, anything else Paddle. `"paddle"` locally, `"whop"` on staging and, since 2026-11-29 (GO-LIVE-WHOP.md), on production. Existing subscriptions follow their own id, not this ("Billing provider switch"). Each environment's site build must match it (site feature `whop`) |
| `WHOP_ENVIRONMENT` | `production` or `sandbox`: Whop's API, checkout host and Orders page (anything else is production). `"sandbox"` locally, `"production"` on staging and production |
| `WHOP_COMPANY_ID` | The Whop business (`biz_...`): sent with each checkout, and events of any other business are ignored. Empty locally |
| `WHOP_PLAN_STARTER`, `WHOP_PLAN_PRO`, `WHOP_PLAN_TOPUP` | The three Whop plan ids (`plan_...`), public. Empty locally, so a Whop checkout stays closed there |
| `PDF_ENABLED` | `"true"` turns the PDF endpoints on; they also need the `BROWSER` binding. Anything else: every PDF endpoint answers 503 and `/api/config` reports `pdf_enabled: false`. `"true"` locally, on staging and, since deploy 2 of the rollout (2026-11-30), on production |
| `PDF_DAILY_BROWSER_MS_BUDGET` | Optional. Browser Run milliseconds per 24 hours above which the hourly cron emails `SUPPORT_EMAIL` (at most once every 6 hours, `PDF.budgetAlarmEveryHours`, with the top accounts). Unset: `PDF.dailyBrowserMsBudget` in `src/config.ts` |
| `BATCH_ENABLED` | `"true"` turns bulk documents and the verification pages on (`/v1/batches`, `/api/batches`, `/v/...`, certificate revoking). Batches also need PDFs on and the `BATCH_QUEUE` binding; the verification pages and revoking do not. Off: 503 `not_configured` (also for the listings, status and ZIP downloads of finished batches; each document's `/i/...pdf` link keeps working), `/v/...` a 503 notice page, and queued rows fail uncharged. `wrangler queues pause-delivery` holds rows instead, for the queue's retention only (4 days by default): GO-LIVE.md 11c. `"true"` locally, on staging and, since deploy 2 of the rollout (2026-11-30), on production |
| `PDF_TOOLKIT_ENABLED` | `"true"` turns `/v1/pdf-tools/*` on. Its stored results are served under `/i/...pdf`, which needs `PDF_ENABLED` too. `"true"` locally, on staging and, since deploy 2 of the rollout (2026-11-30), on production |
| `LINK_CARDS_ENABLED` | `"true"` turns `POST /v1/cards/from-url` and `/v1/link/...` on. Off: every `/v1/link/...` URL answers 503, stored cards included, so pages that use one show no image. `"true"` locally, on staging and, since deploy 1 of the rollout (2026-11-30), on production |
| `EMAIL_FIELDS_ENABLED` | `"true"` makes signed card URLs read `open` as the list of open fields, `/api/sign` accept `open`, and the email starters `email-banner` and `email-offer` usable. Off: `open` is an ordinary signed parameter (though `/api/sign` never signs it as data), and the email starters answer 404. Turning it off breaks the open-field images of emails already sent (403) once caches let the request through. `"true"` locally, on staging and, since deploy 2 of the rollout (2026-11-30), on production |
| `AI_ENABLED` | `"true"` turns every AI image route on (`/api/tools/ai/*`, `/api/ai/*`, `/v1/ai/*`). Anything else: only new generations stop. Every route that generates, checks, uploads, starts or resumes work, or creates or changes a preset answers 503 `not_configured`; reading, deleting and downloading what was made keeps working, as do batch cancel and the QR report form, and a signed cover URL of a stored, paid cover is still served (GO-LIVE-AI.md, "Fast off"). `"true"` locally and on staging; in production `"true"` since deploy 3 of the rollout (2026-12-01, Worker `5584884f-60cf-4910-99d3-51617b908a95`; GO-LIVE.md section 12). `AI_PROVIDER` picks `workers-ai` (the `[ai]` binding) or `mock` (local and tests). `AI_DAILY_NEURON_BUDGET` and `AI_FREE_DAILY_NEURON_BUDGET` (optional) override the daily spend caps of `AI` in `src/config.ts`: staging sets 20,000 and 2,000; production sets neither, so the approved 200,000 and 20,000 apply. The free previews need both Turnstile values (`TURNSTILE_SITE_KEY` and the secret `TURNSTILE_SECRET_KEY`): without either, each answers 503 `not_configured` and `/api/config` says `"free_previews": false`; in production, Cloudflare's test values count as none. A database without the tables of `0009_ai.sql` makes every AI route answer 503 `not_configured`, before any model call. The secret `WEB_RISK_API_KEY` (optional) adds Google Web Risk to the QR link check |
| `TURNSTILE_SITE_KEY` | The public site key of a Turnstile widget, read by the pages that show the check (`/api/config` and every `verification_required` answer carry it). Staging: Cloudflare's always-pass test key. Production: none yet ("Turnstile" below), so the free AI previews of deploy 3 are refused there until it and the secret are set. Never a test key in production: `check:golive` refuses one under `[env.production.vars]`, and the Worker counts Cloudflare's test values as none there |
| `OFFICE_ENABLED` | `"true"` turns office files to PDF on (`POST /api/office/convert`, `src/routes/office.ts`); it also needs the `OFFICE` Durable Object binding, whose class `OfficeConverter` runs the converter's container. Anything else: the route answers 503 `not_configured` before any container call. `"true"` locally (no binding there, so 503 `not_configured`) and on staging (with the container); `"false"` in production, which has no container, binding or class declaration (GO-LIVE.md section 21: the way back once it is in production is this switch and a redeploy, not a rollback) |
| `SIGNATURE_ICONS_ENABLED` | `"true"` serves the email signature tool's icons, `GET /i/s3/{glyph}-{rrggbb}-{px}.png` (`src/signature`; spec `reports/email-signature-tool/spec-round2.md` 1.1, `spec-round4.md` 1.5). Anything else: those URLs answer exactly like any unknown image, with no word about the tool. `"true"` locally, on staging and, since the release of 2026-12-18 (the owner: "Everything looks ok, deploy it"), in production, with the tool's page (`"false"` there before). Once a signature made in production points at `/i/s3/`, it must stay `"true"` for ever (GO-LIVE.md section 22) |
| `CHARTS_ENABLED` | `"true"` turns the chart routes on: signed chart URLs (`GET /v1/chart/...`), `POST /v1/charts` and the free chart maker's endpoint (`POST /api/tools/chart`). Off: they answer 503 `not_configured`; a chart that is already stored keeps being served from `/i/...`. `"true"` locally, on staging and, since deploy 1 of the rollout (2026-11-30), on production |

While a value the selected provider needs is empty (any Paddle variable; for Whop `WHOP_API_KEY` or a
plan id), the site still works: the pricing page and dashboard show that checkout is not available
yet instead of opening a broken checkout.

### Turnstile (prepared for production, not switched on)

Cloudflare Turnstile, the check that tells people from bots, needs two values: the variable
`TURNSTILE_SITE_KEY` (public, in `wrangler.toml`) and the secret `TURNSTILE_SECRET_KEY`. The Worker
asks for a check only when the secret is set (`src/inspect/limits.ts`, `src/pdf/limits.ts`); every
answer that asks carries the site key, which the page needs to show the widget. Production has neither
today. Ahmad's words of 2026-11-30: "Turnstile: I'll get the widget created and send you the site key.
Prepare deploy 2 to use it, but deploy 2 may go out without it, relying on the caps." Deploy 2 went out
without it on 2026-11-30, and it still waits for Ahmad's site key. What each state
does in production, with the AI image tools of deploy 3 (live since 2026-12-01) as well:

- **Neither (today, with deploy 3 live):** nobody is asked. The Open Graph checker and the five
  one-app preview pages allow `INSPECT.publicChecksPerHour` (20) uncached checks per network and hour;
  the free PDF tools and the dashboard's Bulk preview `PDF.toolPdfsPerHour` (5) PDFs per hour and
  `PDF.toolPdfsPerDay` (10) per UTC day, under the brake on free browser time. The free AI previews
  (deploy 3) fail closed: each answers 503 `not_configured` (`details.reason` `turnstile_not_configured`),
  `/api/config` says `"free_previews": false`, and production's AI pages, built with
  `SITE_AI_FREE_PREVIEWS=off`, offer no free preview, only the full-size image with credits, which needs
  no check (`src/ai/limits.ts`). Cloudflare's test values count as none in production.
- **The site key deployed, no secret yet:** nothing changes for visitors. `/api/config` shows
  `"turnstile_site_key"`, but no page loads the widget until an answer asks for the check, and none
  does without the secret. The free AI previews stay refused, as above.
- **Both:** the checker and the preview pages ask from the 6th uncached check in an hour
  (`INSPECT.turnstileAfterChecks`), the free PDF tools and the Bulk preview from the 3rd PDF in an hour
  (`PDF.toolTurnstileAfterPdfs`), and every free AI preview asks for it (`"free_previews": true`); the AI
  pages offer free previews once a deploy builds them with `SITE_AI_FREE_PREVIEWS=on` (GO-LIVE.md section
  12, "Free previews, later"). The
  widget loads from `challenges.cloudflare.com`, which the site's
  Content-Security-Policy already allows; the privacy policy already names Turnstile ("if a free tool
  on the website shows it"). The hourly and daily caps stay as they are.

The change, in this order (GO-LIVE-PAID.md step 2): one line under `[env.production.vars]`,

```toml
TURNSTILE_SITE_KEY = "<the site key Ahmad sends>"
```

then `npm run deploy:production`; only after that deploy, Ahmad runs
`npx wrangler secret put TURNSTILE_SECRET_KEY --env production` themselves. Never the other order: the
secret without the site key makes the Worker ask for a check the pages cannot show ("A verification
step is needed, but it could not be shown"), so the free PDF tools would stop after 2 PDFs an hour and
the checker after 5 checks. The way back is `npx wrangler secret delete TURNSTILE_SECRET_KEY --env
production`: nobody is asked again.

Also in `wrangler.toml`, to fill in once per environment: the D1 `database_id` and, for
staging, your workers.dev subdomain in `APP_URL`. Each is marked `TODO(Ahmad)`.

### Build-time settings for the site

`site/site.config.json` holds the site name, URL, support email, **legal name**, **legal
address**, the short **locality** shown in the footer, the legal pages' "last updated" date,
the governing law and `featuredTool`, the id of the tool in the home page's "Featured" slot (an `id` of
`site/tools.catalog.ts`; `card-builder` when the key is left out). Switching it is an edit of this file and a
redeploy. A deploy build (the feature set of `deploy:staging` or `deploy:production`) stops when `featuredTool` is
not a tool that build lists. Every other build (the plain build of `npm run dev`, `npm test` and `npm run smoke`,
`npm run check:golive`, a test's feature set) is never deployed: it shows `card-builder` in the slot instead and
prints a note, so featuring a tool that production lists keeps those green. An id that is no tool stops every build.
Since 2026-12-18 it is `email-signature` (the owner: "Make the signature the featured tool"): both deploy builds feature
the email signature maker, and the plain build, which has no `signature` feature, shows `card-builder` with that note. The environment variables `SITE_URL`, `SITE_LEGAL_NAME`,
`SITE_LEGAL_ADDRESS` and `SITE_LEGAL_LOCALITY` override the file for one build. Change
`legalUpdated` whenever the wording of the terms, privacy policy or refund policy changes, or give
only the changed page a date of its own in its front matter: `updated: YYYY-MM-DD` for text every
build prints, `updated.<feature>: YYYY-MM-DD` (`updated.batch`, `updated.no-pdf`, ...) for text only
a build with that feature switch prints. A legal page shows the latest of `legalUpdated` and the
dates that apply to the build, so raising `legalUpdated` at a launch dates every legal page by
itself. A date that is not a real day, an unknown feature, or the key on a page that is not
`layout: legal` stops the build. Today `terms.md` has `updated: 2026-12-12` and `updated.office: 2026-12-12`, and so has
`privacy.md`: the ship day of 2026-12-12 (the owner: "Set the Terms and Privacy "Last updated" dates to today's ship
date."; `updated` was 2026-12-01 on both before, for option B's Top-up line and the playground line, and `updated.office`
2026-12-10). The privacy policy has `updated.charts` and `updated.linkcards` 2026-11-30 (deploy 1); both have
`updated.toolkit` and `updated.email` 2026-11-30, and the privacy policy `updated.batch` 2026-11-30, for the text deploy 2
publishes. The one release of GO-LIVE.md sections 14 to 17 dates its legal text 2026-12-04, the provisional ship day
(set by the integration of 2026-12-04; GO-LIVE.md section 18 moves every one of these keys to the production day, UTC,
if it is later): the terms `updated.pdf: 2026-12-04` (the browser-time sentence; 2026-12-01 before, for option B's
sentence on PDFs), the terms `updated.batch: 2026-12-04` (the Bulk preview clause) and the privacy policy `updated.pdf: 2026-12-04`
(the "Records of PDF renders" row), and `updated.ai: 2026-12-04` on both pages (drafts 20 and 21; 2026-12-01 before, the
deploy day of deploy 3, for drafts 16 to 19). `updated.whop`: terms 29, privacy 30 November; the refund policy has
`updated.whop: 2026-11-29`. `legalUpdated` stays 2026-11-25. So every build of this branch (staging, production,
production's Paddle build, the plain build) shows the privacy policy and the terms 12 December 2026; the refund policy
shows 29 November 2026 with `whop`. Live production shows the terms and the privacy policy 12 December 2026 since the ship of 2026-12-12 (4 December 2026 from the release of sections 14 to 17, 1 December 2026 with deploy 3, 30 November 2026 with deploy 2).

`SITE_PDF` switches the PDF pages and blocks of the site (`feature: pdf` front matter,
`<!-- feature:pdf -->` blocks): `on` builds them, `off` or unset leaves them out. Any other value
stops the build. `npm run deploy:staging` builds with `on`, and `npm run deploy:production` with `on`
since deploy 2 of the rollout (deployed 2026-11-30; `off` before). Each deploy script sets the value
itself, so a value left exported in the shell changes nothing.

`SITE_FEATURES` is a comma list of the site features to publish, the same way: `pdf`, `batch`,
`toolkit`, `linkcards`, `email`, `previews`, `integrations`, `localpdf`, `apidocs`, `charts`, `ai`
(`scripts/build-site.ts` `FEATURES`). An unknown name stops the build, and so do `batch` or
`toolkit` without `pdf` (their documents are PDFs and their terms build on the PDF terms; GO-LIVE.md
section 11c turns them on only after PDFs). `localpdf` publishes the
in-browser `/tools/merge-pdf` and `/tools/image-to-pdf` (their API sections need `toolkit`), and the
build refuses it unless `toolkit` or `apidocs` is on too, so its "Automate this with the API" link
has a page. `apidocs` publishes every docs page with an `unlaunched: <notice>` front-matter key
while that page's own feature is off: the notice opens the page under its heading, the page is
`noindex`, left out of `sitemap.xml` and of the docs navigation and pager, and its links to pages
the build does not publish are printed as text. Approving a tool later (its feature on) removes the
notice and puts the page back in the navigation and the sitemap by itself. `deploy:staging` builds
with every feature; `deploy:production` with `SITE_FEATURES=previews,localpdf,apidocs` from the owner
decision of 2026-11-27, `whop` since go-live, `linkcards,charts,integrations` since deploy 1 and
`pdf,batch,toolkit,email` since deploy 2 of the rollout (2026-11-30), and `ai` since deploy 3 (2026-12-01), with
`SITE_AI_INDEX=on SITE_WEB_RISK=off SITE_AI_FREE_PREVIEWS=off`: every feature. With deploy 2
no production docs page carries the notice any more; `apidocs` stays in the list for a tool switched
off again. `charts` publishes the chart pages, the home page tile, the `/tools` block, the
counting rule, the chart rows of the rate-limit table, the two OpenAPI paths and the privacy
policy's chart maker line; it has no `unlaunched` page, so a build without it has no trace of charts.
`ai` publishes the three AI image tool pages (`/tools/og-image-generator`, `/tools/bulk-blog-covers`,
`/tools/ai-qr-code-art`), `/docs/ai-images`, their tiles and `/tools` block (the block only with
`SITE_AI_FREE_PREVIEWS=on`), the AI rule of the counting rules, the AI rows of the API
reference's error table and of `openapi.yaml`, and the AI text of the terms (section 4b) and the
privacy policy; it has no `unlaunched` page either, so a build without it has no trace of the AI
tools (`tests/node/production-site.test.ts`).

`signature` (since 2026-12-16 on staging; in `deploy:production` since 2026-12-18) publishes the free email signature tool: `/tools/email-signature-generator`,
its tile "Email signature maker" (last in PDF & documents, and in the home page's "Featured" column since 2026-12-18:
`featuredTool` is `email-signature`), its block on `/tools`, its sitemap entry, its stylesheet
`signature.css`, its ten page scripts (`assets/js/signature*.js`) and its two browser bundles
(`assets/js/vendor/signature-html.js` and `signature-png.js`, written from `site/src-browser/` by
`npm run build:browser`; a build with `signature` stops when either is missing). It needs no other feature and no
Worker switch: the tool runs in the visitor's browser and sends nothing to the Worker. `deploy:staging` builds it, and
`deploy:production` since the owner's OK of 2026-12-18 (GO-LIVE.md section 22). Its limits, size guide and the four
per-mail-app lists are `SIGNATURE` in `src/config.ts`, printed into the page as JSON by `scripts/signature-site-tokens.ts`.

Three build settings belong to `ai` and count only in a build that has it (a value left exported in
the shell changes nothing in a build without `ai`, and the deploy scripts set each one they use). Each
is `on`, or `off`/unset (the default); any other value stops the build.
- `SITE_AI_INDEX=on` lets search engines index the three AI tool pages and `/docs/ai-images` and
  lists them in `sitemap.xml`. Off, they carry `<meta name="robots" content="noindex">` and stay out of the
  sitemap (their front matter `noindex: no-ai-index`; `noindex: <switch>` works for any feature or
  setting, `noindex: true` in every build). Ahmad approved indexing on 2026-11-30 ("AI pages may be indexed"):
  `deploy:production` sets `SITE_AI_INDEX=on` since deploy 3 (2026-12-01); `deploy:staging` leaves it off.
- `SITE_WEB_RISK=on` builds the `<!-- feature:webrisk -->` blocks of the privacy policy, which say
  that QR links are also sent to Google Web Risk and name Google as a fourth outside company. Turn it
  on only together with the Worker secret `WEB_RISK_API_KEY`, which is what makes the Worker ask Web
  Risk. `deploy:production` sets `SITE_WEB_RISK=off` itself (production has no such secret), so a value left
  exported in the shell cannot print the Web Risk text there.
- `SITE_AI_FREE_PREVIEWS=on` builds the `<!-- feature:ai-free-previews -->` blocks: the AI pages, `/docs/ai-images`,
  the checkers' "Generate a cover" link and the API reference offer the free preview, `/tools` lists the AI tools,
  and the home page labels them "both" (a free page plus credits; `freeNeeds` in `site/tools.catalog.ts`). Off, the
  `<!-- feature:no-ai-free-previews -->` blocks say instead that each AI image needs an account and a credit, the
  home page labels the AI tools "credits" (out of the "Free only" chip) and its legend adds that the Free plan's
  images do not pay for AI images. Turn it on only when the Worker has both Turnstile values, which is what makes
  free previews work (`src/ai/limits.ts`). `deploy:staging` sets `on` (staging has the test keys);
  `deploy:production` sets `off` until Turnstile is set up in production (GO-LIVE.md section 12, "Free previews,
  later"). The page scripts also follow `/api/config` `ai.free_previews` at run time. On a page every build
  publishes, wording for the off state goes in a partial included inside the page's `feature:ai` block
  (`site/partials/ai-cover-cta.html`), since the off block alone would also print in builds without `ai`.
Settings switch blocks and `updated.<x>` dates like features; blocks still do not nest.
A page can load a stylesheet of its own with `styles: <name>` in its front matter
(`/assets/css/<name>.css`, linked at the start of the page's body, because `site/layouts/base.html`
is copied by the verification page), as the chart pages load `chart-maker.css`. The terms and the privacy policy carry each feature's text in its own block, so a
feature's legal text goes live only with that feature (`tests/node/v3-site.test.ts`). The production
Terms are the owner-approved text of commit `89270a7` once the blocks are applied, plus the rule
against counterfeit or misleading documents, which the owner published in every build on
2026-11-27 (the "always urgent" suspension and "and other files" are `pdf` text, which production
prints from deploy 2 on, with the other blocks of `pdf`, `batch`, `toolkit` and `email`), and with
the Free and Top-up lines of section 6 rewritten on 2026-11-28 for the top-up without a
subscription (not deployed yet; the changelog quotes both lines). The refund
policy is unchanged from `89270a7` (`tests/node/legal-pages.test.ts`). The privacy policy has
wording that belongs to no feature and is true in production: Turnstile is shown "if a free tool on
the website shows it" (the one-app preview pages can), expired entries are "deleted by the daily
clean-up, normally within a day", and the website uses cookieless Cloudflare Web Analytics (owner
decision of 2026-11-27); hence its own date. The zone injects the Web Analytics script into every
HTML page for browsers, and `site/public/_headers` allows it: `https://static.cloudflareinsights.com`
in `script-src`, `https://cloudflareinsights.com` in `connect-src`. It reports to `/cdn-cgi/rum` on
the same origin. The verification pages' own policy (`VERIFY_PAGE_CSP`) still allows no script,
because the privacy policy says they load none, so the script is blocked there.

`RATE_LIMITS_DISABLED` exists only for the test suite and is ignored unless `ENVIRONMENT`
is `test`.

## Deploying

Follow [GO-LIVE.md](GO-LIVE.md) from the top. In short: accounts, legal name, staging on
workers.dev with the Paddle sandbox, production on the real domain, spending limit, Paddle
live. The Paddle catalog to create by hand is in
[scripts/seed-paddle-sandbox.md](scripts/seed-paddle-sandbox.md); a test keeps that file in
step with the prices in `src/billing/plans.ts`. What to set in the Whop dashboard (API key, webhook,
tax) is in [scripts/setup-whop.md](scripts/setup-whop.md), and selling through Whop in production is
[GO-LIVE-WHOP.md](GO-LIVE-WHOP.md).

After each deploy, `npm run check:deploy -- <url>` checks the live site (see the script's header
for the optional full check with a test API key and site).

Deploying from a Claude cloud session: give Wrangler the Cloudflare token as the environment
variable `CLOUDFLARE_API_TOKEN`, not as a network secret. Uploading the static site uses a
short-lived upload key in the `Authorization` header, which a proxy-injected secret overwrites
(the upload then fails with 401).

Workers Paid ($5 a month) is required. On staging a render took up to about 400 ms of CPU
(636 ms for the first render in a fresh instance), and the free Workers plan allows 10 ms per
request. Workers Paid includes 30 million CPU milliseconds a month, about 75,000 renders at
400 ms, then $0.02 per million CPU milliseconds (research/cloudflare.md).

Bundle size (measured with `wrangler deploy --dry-run --env staging`): 6.8 MB, 2.7 MB gzipped on
2026-11-22; with build v3 on 2026-11-26, 8,577.17 KiB, 3,218.23 KiB gzipped (the PDF toolkit brings
@cantoo/pdf-lib into the bundle); on 2026-11-27, after the owner decisions and their review fixes,
8,587.90 KiB, 3,220.92 KiB gzipped (`--env production`: 3,217.08 KiB). Both under the 10 MB compressed limit of Workers Paid. Worker
startup time with pdf-lib and the toolkit's CPU per operation on Cloudflare are not measured. The static site adds about
3,800 asset files, most of them the Twemoji SVGs the renderer loads for emoji.

## Billing provider switch

Owner's build request of 2026-11-29: sell through Whop, keep the Paddle code behind a switch, and be
able to switch back. Staging only until Ahmad says "Whop approved, go live"
([GO-LIVE-WHOP.md](GO-LIVE-WHOP.md)); what Ahmad sets in Whop is [scripts/setup-whop.md](scripts/setup-whop.md).

- **One setting per environment.** `BILLING_PROVIDER` (`wrangler.toml`): exactly `"whop"` sends new
  checkouts to Whop, anything else to Paddle (`billingProvider` in `src/billing/entitlements.ts`). The
  site build must say the same: the site feature `whop` replaces every Paddle sentence with its Whop
  text, and it is in `deploy:staging` and, from GO-LIVE-WHOP.md step 4, `deploy:production`.
  `tests/node/whop-site.test.ts` checks that each environment's `BILLING_PROVIDER` is `"whop"` exactly
  when its build has `whop`, and `npm run check:golive` (run by `deploy:production`) refuses a
  production deploy where they disagree or a Whop id is missing. Checkout opens only with
  `CHECKOUT_ENABLED = "true"` and every value of the selected provider set (`checkoutOpen` in
  `src/billing/offers.ts`); for Whop that is the API key, the webhook secret and the three plan ids
  (`whopCheckoutConfig`), so a Worker without `WHOP_WEBHOOK_SECRET` never sells what its webhook could
  not grant.
- **Subscriptions follow their id, not the setting.** A stored id's prefix names its provider (`mem_`,
  `user_`, `pay_` Whop; `sub_`, `ctm_`, `txn_` Paddle), so after a switch the subscribers of the other
  provider keep being served: both webhooks answer whenever their secret is set, and "Manage
  subscription" or "Manage billing" opens the provider the account bought from.
- **No migration, on purpose.** At Whop's go-live production had migration `0009_ai.sql` deliberately not
  applied (it waited for the AI launch, deploy 3, which applied it on 2026-12-01), and `wrangler d1 migrations apply`
  applies every pending file in order, so a new migration for Whop would have forced `0009` onto production then. The billing columns
  are provider-neutral instead, whatever their names say (`src/types.ts`, `src/billing/entitlements.ts`):

| Column | Paddle | Whop |
| --- | --- | --- |
| `users.paddle_customer_id` | `ctm_...` customer | `user_...` Whop user (the buyer) |
| `users.paddle_subscription_id` | `sub_...` subscription | `mem_...` membership |
| `users.subscription_status` | Paddle's status | Whop's membership status |
| `users.subscription_price_id` | `pri_...` price | `plan_...` plan (Whop calls it a variant) |
| `period_start`, `period_end`, `cancel_at`, `subscription_event_at` | from the subscription | from the membership |
| `topups.paddle_transaction_id` | `txn_...` transaction | `pay_...` payment (unique: a top-up is credited once) |
| `webhook_events.event_id` | `evt_...` | the `webhook-id` header (`msg_...`), and the Worker's own notes (`ltc:...`, below) |

  What the Whop integration must remember beyond one delivery is kept, for the same reason, as
  `webhook_events` rows whose `event_id` starts with `ltc:` (`event_type` `ltc.<kind>`, `processed_at`
  set; the 90-day cleanup and account deletion remove them like any row): `ltc:whop_refund:<pay_id>:<refund_id>`
  (a succeeded refund of a top-up, its amount and currency), `ltc:whop_payment:<pay_id>` (a credited
  top-up's total and currency, for a refund that does not state it), `ltc:whop_dispute:<pay_id>` (a lost dispute of a
  top-up not credited yet), `ltc:whop_cancel:<mem_id>` (a replaced membership whose period-end cancel
  failed) and `ltc:whop_checkout:<user id>` (the account's open plan checkout link). Leave them out of
  a look at deliveries with `WHERE event_id NOT LIKE 'ltc:%'`.

- **Checkout** (`POST /api/billing/checkout`, signed in only). The Worker creates a Whop checkout
  configuration for the plan (`src/billing/whop.ts`) with metadata `ltc_user_id`, `ltc_email`,
  `ltc_item`, `ltc_replaces` and `ltc_sig`, an HMAC under a key derived from `SIGNING_MASTER_SECRET`;
  metadata without a valid `ltc_sig` is never trusted, because a browser can set metadata and account
  ids are public. The browser is sent to Whop's checkout page with the account's email filled in
  (editable); Whop returns to `/dashboard?checkout=whop&item=<item>`, which shows what Whop reported
  and waits for the account to change. Only the webhook grants anything. Each attempt that reaches
  Whop counts against `RL_AUTH` (5 a minute) under the key `checkout:<user id>`; a deployment that
  sells through Paddle answers 409 (its checkout is Paddle's overlay) and a closed checkout 503.
- **One plan per account (the double-checkout rule).** A checkout configuration is reusable and stays
  payable until it is deleted, while the checkout decides what an account may buy at the click. So an
  account keeps at most one open Starter/Pro link: each new plan link deletes the one made before it
  (`DELETE /checkout_configurations/{id}`, noted as `ltc:whop_checkout:<user id>`), and the first
  payment of a plan bought through our checkout deletes its own link (`ok:subscription_payment`;
  `ok:subscription_payment:link_kept` when Whop refused, logged). Top-up links stay open: paying one
  twice credits twice. The webhook's rule stays: while a plan is in force, a new membership replaces
  it only when the account owner started that purchase to replace exactly it (a higher plan, Starter
  to Pro, with a signed `ltc_replaces` naming it); a second membership of the same plan, or a lower
  plan while a higher one is in force, is `ignored:other_subscription` (refund it by hand); a late
  event of a replaced membership never brings it back. Deleting needs `checkout_configuration:delete`
  on the API key; without it the old links stay payable (and every deletion is logged as failed).
- **Webhook** (`POST /api/webhooks/whop`, `src/routes/webhooks/whop.ts`): Standard Webhooks
  signatures over the exact body with the `ws_...` secret, at most 5 minutes off, idempotent by
  `webhook-id`, 2xx fast; every verified delivery is a `webhook_events` row with its result (`ok`,
  `ignored:<reason>`, `error:<message>` while Whop retries). The webhook is pinned to Whop's dated
  API version: its `api_version_date` is `2026-11-25`, the same as the `Api-Version-Date` the Worker
  sends on every API call (`WHOP_API_VERSION_DATE`), and the fixtures in `tests/fixtures/whop` are
  that version's examples (payments name the buyer as a user summary plus `customer_email`,
  memberships only by `user_id`, refunds keep Whop's legacy refund object inside the dated envelope).
  The older shapes (no pin, or an earlier one) are still read as a fallback only, and a delivery on
  another version, or on none, is logged as a warning (scripts/setup-whop.md section 3). A top-up payment credits
  1,000 images per top-up; membership events set Starter or Pro, a period-end cancellation, or Free;
  succeeded refunds that add up to the whole top-up payment (one full refund, or several partial ones,
  each refund counted once by its id) or a lost (or `prevented`) dispute remove its images. Whop does
  not deliver in order: a refund or dispute of a top-up that arrives before its `payment.succeeded`
  is noted (`ok:refunded_before_credit`, `ok:disputed_before_credit`, or `ok:refund_noted` when the
  refund states no payment total), and the payment then records the top-up already refunded
  (`ignored:refunded_before_credit`); refunds are added up in their own currency only. A refund whose
  payment total is `null` (Whop's refund object allows it) is measured against the total noted when
  the top-up was credited, else left alone and logged (`ignored:refund_total_unknown`). Subscription
  refunds reach the account through the membership events. The legacy membership status `canceling`
  (never sent at 2026-11-25; read as a fallback) is stored as `active` with `cancel_at`, so Paddle's
  webhook and the dashboard count it in force too.
- **Which account.** Signed metadata first, then the stored membership id, then the stored Whop user
  id. Only in production, and only for an event with no checkout metadata at all (a purchase from
  Whop's own store page), the buyer's email address: that can start a plan or credit a top-up, never
  replace a plan that is running. At 2026-11-25 only a payment names that email, a membership never
  does, so a Starter or Pro payment found that way (or by the stored Whop user) reads its membership
  from Whop (`GET /memberships/{id}`) and applies it to the account when the account does not hold it
  yet (`ok:subscription_payment:membership_applied`; a read that times out or meets a Whop server
  error answers 500, so Whop retries the payment, while a read Whop refuses, a 403 or 404, is logged
  as `ok:subscription_payment:membership_unread`, because three days of retries would only risk Whop
  disabling the webhook): the plan starts whichever event arrives first, and the membership's later events find
  the account by the membership id. The buyer's Whop user id is stored on the account only when the
  event's buyer email is the account's (the checkout prefills it), and never from `payment.failed`:
  someone else paying (or failing to pay) an account's checkout link binds nothing, so their own later
  store purchases are never this account's.
- **Plan changes.** Whop cannot move a membership to another plan. Starter to Pro is a new checkout;
  when Pro is active the Worker sets the Starter membership to end with its period (`POST
  /memberships/{id}/cancel` with `cancel_at_period_end: true`, 2.5 s timeout). If that call fails the
  result is `ok:replaced:cancel_failed:<mem_id>`, logged, and the membership is noted: the daily jobs (the 03:17 UTC run of the hourly cron,
  `runWhopPendingCancels`) asks Whop for its state and, while it still renews, sets it to end with
  its period (never at once), then relabels the delivery `ok:replaced:cancel_retried:<mem_id>`. While
  any is still pending after a retry, `SUPPORT_EMAIL` gets one email a day naming the memberships
  (cancel them at period end in Whop and refund any renewal). The terms and the upgrade dialog say
  so: if a Starter renewal is charged anyway, we cancel it and refund that renewal. Pro to Starter:
  cancel Pro, then buy Starter when it ends. `/api/billing/change-plan` answers 409 for a Whop
  membership, pointing to the checkout or the cancellation (on a Paddle deployment: cancel on Whop
  first).
- **Alert on a payment or membership that was not applied** (`alertWhopOutcome`, `src/billing/whop.ts`;
  owner's request of 2026-11-30). An `ignored:` result answers Whop 200, so Whop never sends it again,
  and an `error:` result is retried for about 3 days; neither told anyone, so a buyer could be charged
  and not served without a word. Now a `payment.succeeded`, `payment.failed` or membership event whose
  plan id is one of the three (`WHOP_PLAN_STARTER`, `WHOP_PLAN_PRO`, `WHOP_PLAN_TOPUP`) and whose result
  starts `ignored:` or `error:` emails `SUPPORT_EMAIL` through Resend. It runs after the result is
  recorded, in the request's `waitUntil`: the webhook's status, body and timing are what they were, and
  a failed alert is only logged. The alert's own log lines name the event id, never an email address
  (locally, without `RESEND_API_KEY`, the text of the email is printed, as for every email). Refunds
  and disputes never alert, and neither does an event of any other plan id: that skips Whop's dashboard
  test events, whose placeholder plan ids end `ignored:unknown_plan` (or `ignored:no_user` for a test
  `payment.failed`).
  Not alerted, because a normal flow produces them by design (the handler marks them where it returns
  them):
  - `ignored:stale` of the membership the account holds, of a membership that has ended or ends with
    its period, or of any membership while another plan is in force (an older event delivered late, one
    that lost a race to a newer one, the late events of the Starter an upgrade replaced);
  - `ignored:topup_membership` (every top-up makes a membership of the top-up plan);
  - `ignored:other_subscription` of a membership that has ended or is set to end with its period (the
    Starter that an upgrade replaced, whose cancel the Worker requested);
  - `ignored:no_user` of a membership that has ended (canceled or expired), such as the end of an
    account deleted after its period-end cancel (GO-LIVE.md section 8): it can neither charge nor be
    served;
  - `ignored:already_credited` (the top-up of that payment exists already) and
    `ignored:refunded_before_credit` (the buyer has the money back).

  Alerted: `ignored:no_user` of a payment or of a membership that has not ended, `ignored:malformed`,
  `ignored:unknown_status`, `ignored:other_account`, `ignored:other_subscription` of a membership that
  keeps renewing (a second plan next to one in force, or a replaced Starter whose cancel did not hold:
  refund it by hand), every other `ignored:stale` (a renewing membership the account does not hold, not
  applied while nothing is in force: say a Starter bought once Pro's cancel took effect, whose events
  are older than Pro's end and arrive after it), and every `error:`. A known limit: of two
  memberships bought at once (a checkout link paid twice before the first payment deleted it), the one
  not applied alerts (`ignored:other_subscription`) only when its events are newer than those of the
  one applied; when they are older, or both are granted at the same moment, it alerts only at its
  next event, usually its renewal, after a second charge.

  At most one email per event id (a `tool_usage` row `whop-alert:event:<webhook-id>`, kept 5 days,
  longer than Whop's retries, so a retried `error:` alerts once; a retry of it that then ends in an
  alerted `ignored:` sends nothing more) and at most 20 per UTC day per environment
  (`whop-alert:day:<n>`); the 20th says that later alerts that day are suppressed and to run
  GO-LIVE-WHOP.md check 6. Each delivery has its own webhook-id, so one purchase nobody matches can send
  up to three alerts (its payment, `membership.activated` and `membership.updated`). A send that fails
  in transit (network, timeout, a 429 or a 5xx) is tried once more about 2 seconds later with the same
  body and key. If that fails too, or anything fails between the claim and the send, the event's claim
  and its slot are given back together, so the next retry of an `error:` can alert; an `ignored:`
  alert is then only logged, since Whop does not send that event again: GO-LIVE-WHOP.md check 6 finds
  it. Resend's idempotency key is `whop-alert-<ENVIRONMENT>-<webhook-id>` (with the id's SHA-256 when
  that would pass 256 characters). The email lists the environment, the event id and type, the result,
  the plan, the Whop payment, membership and user ids, our account id, the buyer's email when the
  event has it (Whop's customer email; never the account's email, which may not be the payer's, nor
  the `ltc_email` of our checkout metadata: the account id names the account), the time the event
  first arrived, and what to do; never the card (brand, last four, expiry, BIN), billing or shipping
  address, phone, IP, `ltc_sig`, a header or a secret, and every secret value of the Worker is cut out
  of the text. No migration, binding or dependency. The privacy policy says so in Resend's row (site
  feature `whop` only), in the sentence Ahmad approved on 2026-11-30; change the email's fields only
  together with that sentence. Its section 5 says how long our Whop alerts (these and the
  pending-cancel alarm) stay in the support mailbox: deleted once the matter is handled or an
  account it names is deleted, and at the latest 90 days after the alert was sent. Nothing in the
  code deletes mail: GO-LIVE.md section 7 has the weekly step that keeps that true.
- **Legal wording** (site feature `whop`): Whop processes the payments and is merchant of record only
  in its capacity as payment processor (Whop's seller terms, section 1); Ahmad is the seller and
  supplier and is named on the receipt (and, in Whop's "collects and remits" tax mode, Whop is also
  merchant of record for that tax, seller terms section 6A: the sentence says so). Prices exclude tax,
  and any sales tax or VAT that Whop calculates for the buyer's location is added at checkout: Whop
  calculates it only in its supported jurisdictions or where the seller has entered tax registrations
  (setup-whop.md section 2), so the site promises no more than that. The site never says that Whop
  is a reseller, handles refunds or remits tax.
- **Not verified against Whop:** no checkout, webhook or API call has run against Whop. The payload
  shapes of the eight events come from Whop's OpenAPI spec at 2026-11-25 (`webhooks.<event>`: the
  Payment, Membership and Dispute objects of that version, and the legacy refund object, which refund
  events still carry at that version), not from a captured delivery (`tests/fixtures/whop/README.md`); the
  sandbox Orders page (`https://sandbox.whop.com/@me/settings/orders/`) is an assumption.

## PDF documents

Built and tested, and on staging. On in production since deploy 2 of the tool rollout (deployed
2026-11-30, Worker version `269d8f7f-bf0f-4d7c-9376-6b996659b5ea`): `PDF_ENABLED = "true"` and
`SITE_PDF=on`, together with HTML to PDF and the invoice and certificate generators, and with the
free-use caps Ahmad approved on 2026-11-30 (below). The staging
rollout and turning them on in production are GO-LIVE.md section 10.

- **Free use, capped** (Ahmad, 2026-11-30: "Any use that costs us money must draw on the Whop plans or
  credits (Starter, Pro, top-up). Give free users only a small free allowance with a hard daily cap.").
  The free PDF tools (`POST /api/tools/pdf`: HTML to PDF, the invoice and certificate generators, and
  the dashboard's Bulk preview) make at most `PDF.toolPdfsPerHour` (5) PDFs per clock hour and
  `PDF.toolPdfsPerDay` (10) per UTC day per network (IPv4 address or IPv6 /64), counted in D1
  (`tool_usage` buckets `pdft:<client>:<hour>` and `pdftd:<client>:<day>`, `src/pdf/limits.ts`); a PDF
  counted there stays counted whether its print works or fails. Past either, 429 `rate_limited` with
  the limit in `details` and `Retry-After` to the next hour or to 00:00 UTC; with both used up, the
  day's answer. Free-tool and Free-plan renders together stop (429, the free brake below) once their
  browser time of the last 24 hours passes one daily budget (`PDF.freeBrakeBudgetMultiple` 1, 20
  minutes). Free accounts' PDFs through the API keep counting against their monthly images. Since
  option B (approved 2026-12-01, prepared, not deployed; changelog) a Free account that holds at least
  one usable top-up image is not paused by the brake, and the browser time of the PDFs it makes while it
  holds one never counts toward it, also after it stops holding one (decided when each PDF is made:
  `src/pdf/service.ts` `preRenderChecks`, `src/pdf/guard.ts` `FREE_TOPUP_USAGE_PLAN`); the free tools,
  the dashboard's Bulk preview included, stay braked on every plan. About 20 prints that
  run into Browser Run's timeout (about 61 s each) still engage the brake for the free tools and the
  Free accounts without top-up images for up to 24 hours: one such account's failed renders (20 + 40 a
  day are allowed), or the free tools' 10 a day from each of two networks.
- **Renderer.** One `env.BROWSER.quickAction('pdf', options)` call per PDF (`src/pdf/render.ts`).
  The browser only ever receives our own sanitised document as `html`, never a `url`, with
  JavaScript off, `allowRequestPattern: ['^data:']` (no network access), `cacheTTL: 0` and
  `tagged: false`. One deadline (`CALL_TIMEOUT_MS`, 2 x `PDF.renderTimeoutMs` + 15 s) covers
  the call, the PDF body and error bodies (read up to 64 KB). The PDF is refused (422) when its
  `Content-Length` is over `PDF.maxPdfBytes`, and is otherwise read with a running count and
  cancelled past it, so no more than that is ever kept (with chunks and no `Content-Length`,
  about twice that for a moment while they are joined). A body that stops, or does not arrive
  before the deadline, is 500 `render_failed` and counts as Browser Run's failure, not the
  document's. `browser_usage.wall_ms` is measured to the end of reading the body. No
  headless-browser package is a dependency; `tests/node/forbidden-deps.test.ts` enforces that.
- **Template language and sanitiser** (`src/pdf/template.ts`, `src/pdf/css.ts`): `{{key}}`
  placeholders and `{{#items}}` sections filled in on the parsed tree; scripts, event
  attributes, frames, `javascript:` links and the like removed; `@import`, remote `@font-face`
  and CSS strings broken by a line break refused; `@page` dropped (the page box comes from the
  request alone). Remote images are downloaded first through the guarded image fetcher
  and embedded (`src/pdf/assets.ts`); the bundled fonts are embedded when the CSS names them.
- **Counting.** A PDF counts as several images by its page count (`pdfUnits()` in
  `src/config.ts`; the table is on `/docs/pdf`), charged as one block from the allowance or one
  top-up, never split. Its ledger row is claimed as "pending" before anything is rendered
  (`claimPdf` in `src/lib/quota.ts`) and labelled paid when the block is taken
  (`chargeClaimedPdf`), so of several identical requests only one renders: the others wait for
  it (`PDF_DUPLICATE_WAIT_MS` in `src/pdf/service.ts`, 90 s) and are served its stored PDF free,
  or the same failure. A claim older than `PDF_PENDING_STALE_MS` (180 s) can be taken over. The
  page count is read from the PDF's cross-reference table and page tree (`src/pdf/count.ts`),
  never by searching its text, and only from windows of the file: the last 2 KB, each xref
  section (64 KB, doubling up to 8 MiB) and each object (1 KB, doubling up to 4 MiB); a larger
  structure makes the count unreadable (500, not charged). Free-plan and free-tool PDFs carry
  the "Made with Link To Card" footer line on a white background of its own; next to it the
  customer's header and footer are printed as plain text in our own style
  (`preparePdfFragment` with `mark` in `src/pdf/template.ts`, `headerFooter` in
  `src/pdf/page.ts`), so no customer element, attribute or style reaches the document Chrome
  renders them in with the mark.
- **Cost tracking.** Every browser call is a row in `browser_usage` (kept
  `PDF.browserUsageRetentionDays` days), with the time Browser Run reported and the measured
  length of the call (counted when Browser Run reports none: timeouts, 5xx). The hourly cron (in production since
  2026-12-04; daily at 03:17 UTC before) emails `SUPPORT_EMAIL`, at most once every 6 hours (`PDF.budgetAlarmEveryHours`), when the last 24 hours
  used more browser time than `PDF_DAILY_BROWSER_MS_BUDGET`, with the 5 accounts that used the most (account id,
  plan, minutes; `src/pdf/alarm.ts`). Automatic limits (`src/pdf/guard.ts`):
  - the failed-render cap: `PDF.maxFailedRendersPerDay` renders per UTC day (20 on every plan since
    the owner's caps of 2026-11-30; 200 on paid plans before), that reach the browser and fail because of the document (more than
    `PDF.maxPages` pages, over `PDF.maxPdfBytes`, a timeout, a browser 422, an unreadable page
    count) or need more images than are left (402 after rendering), then 429 until 00:00 UTC.
    It counts per account for `POST /v1/pdf`, and for signed links per site and for all sites
    of the account together (`PDF.maxFailedSignedRendersPerDay`, 40 on every plan, so a deleted and re-created
    site starts no new count). Before the browser runs, a render takes a place under every cap
    of its scope in one batch (a `tool_usage` row per render, alive for `PDF_PENDING_STALE_MS`),
    so concurrent requests cannot pass it; when renders still running hold the last places the
    answer is 429 with `Retry-After: 5`, not until midnight. A charged PDF and Browser Run's own
    failures (5xx without a timeout, 400, unreachable, busy, a body that stopped) free the place;
    a document failure or a 402 after rendering keeps it as a failure; a render cut off by the
    runtime (client gone, more than about 30 s left) keeps it too, because its browser time is
    neither known nor recorded;
  - the failure memory: such a failure is remembered for `PDF.failedRenderMemoryMs` by cache
    key (`tool_usage`, bucket `pdfm:<cache key>:<answer>`), and the identical request gets the
    same answer without rendering or counting (a remembered 402 is checked again against what
    is left now);
  - the free brake: while the browser time of Free-plan renders and the free tools in the last
    24 hours is over `PDF.freeBrakeBudgetMultiple` daily budgets (1 since the owner's caps of
    2026-11-30, so 20 minutes by default; 5 before), Free-plan renders and the free
    tools answer 429 (`Retry-After: 3600`); the API, signed-link and bulk renders made on a paid
    plan never count toward it, also after the account moved to Free (`browser_usage.plan`,
    migration `0007`), while the dashboard's Bulk preview is a free-tool render on every plan and
    always counts. Since option B (2026-12-01) a Free account that holds a usable top-up image
    (`USABLE_TOPUP` of `src/lib/quota.ts`, at least one image left) skips the brake, and a render it
    makes while it holds one (checked once per request, before it renders or waits) is recorded as such
    (`browser_usage.plan` `free_topup`) and never
    counts, also after the top-up is used up, expires or is refunded or revoked; a render a Free
    account makes while it holds none counts, also after it buys one. Rows without a recorded plan
    (before `0007`) go by the account today, as before. The free tools (`POST /api/tools/pdf`, the
    dashboard's Bulk preview included) stay braked for everyone and their time always counts. It
    lifts as that use ages out of the 24-hour window, at the latest 24 hours after it stopped.
  - the browser time per day (the owner's decision of 2026-12-01): `PDF.maxBrowserMsPerDay` (15, 60 and 180 minutes on
    Free, Starter and Pro; a Free account with top-up images has the Free value) per account for `POST /v1/pdf` and
    bulk rows, and `PDF.maxSignedBrowserMsPerDay` (15 and 60 minutes) for the signed links of all of an account's
    sites together, per UTC day (`tool_usage` `pdfbt:<user>:<day>` and `pdfbto:<user>:<day>`, count = ms). Every call
    that reaches the browser uses it, whatever its result: a PDF, a document failure, Browser Run's own failures and
    busy answers. A render holds `CALL_TIMEOUT_MS` (75 s) of it from the batch that takes its failed-render place
    until its call ends, then keeps its measured time (the larger of `X-Browser-Ms-Used` and the call's length); one
    cut off keeps the 75 s. Once less than 75 s of it is left, 429 until 00:00 UTC (a few seconds while running renders
    hold the rest). This bounds what the caps below do not: about 30 minutes ($0.045) per account and UTC day on Free,
    top-up holders included, 2 hours ($0.18) on Starter and 4 hours ($0.36) on Pro, at $0.09 per browser hour (more only
    by how far the renders still running at the limit go over their 75 s, a few seconds at most in the tests). These are
    per UTC day: a 24-hour window across 00:00 UTC can hold up to about twice that, the end of one day's budget and the
    start of the next.
  - what the failed-render caps, the memory and the brake do not bound: Browser Run's own failures (5xx without a timeout, 400,
    unreachable, busy, a body that stopped) count under no failed-render cap, are not remembered,
    and on Starter and Pro and for a Free account that holds a top-up image are not braked
    either, so the caps' bound of about $0.09 a day per account (60 failed renders of about 61 s)
    does not cover them. What does bound them: the browser time per day above (about 30 minutes on Free
    and 4 hours on Pro per account and UTC day, up to about twice that in a 24-hour window across 00:00 UTC, once
    deployed); renders at once below (at most 3 browser calls in flight per account on Free, top-up holders
    included, and 10 on Starter and Pro, once deployed); and, under that limit, a render
    holds its place under the caps until its browser call ends, so the failed-render places alone allow one
    account at most 20 + 40 browser calls in flight at once (`POST /v1/pdf` and bulk rows; signed links; the places are counted
    per UTC day, so for at most a few minutes after 00:00 UTC, while calls that took their place the day
    before are still running, up to twice that), and Free API and
    signed renders have the Free render rate limit (10 a minute). Whether a customer can make
    Browser Run fail like that on purpose is not verified; the report made after deploy 3 on these
    failures is answered by the browser time per day (its option B), once that is deployed.
  - renders at once (the owner's decision of 2026-12-01, GO-LIVE.md section 14): `PDF.maxRendersInFlight` (3 on Free,
    top-up holders included, and 10 on Starter and Pro) per account, for `POST /v1/pdf`, bulk rows and the signed links
    of all of the account's sites together (`tool_usage` `pdfc:<user>:r:<id>`, one row per render, not per day). A
    render takes its place in the batch of its failed-render places, before its browser-time hold, so before
    `RL_PDF_FREE`, the template and the image downloads; it frees it on every way out (a template or an image that
    fails included), and a place whose render was cut off stops counting `PDF_PENDING_STALE_MS` after its reservation.
    A render still running always holds it: all of its images must be downloaded within `PDF.maxAssetDownloadMs` (60 s)
    of the reservation (`src/pdf/assets.ts`; past it 422 `image_fetch_failed`, reason `timeout`, before the browser),
    and that plus the browser call's 75 s fits inside the 180 s. Over the limit: 429 with `Retry-After: 5`, no `RL_PDF_FREE` request used and nothing downloaded; a bulk row over it
    goes back to the queue without using a try. Identical requests that wait for one render, `HEAD` of a signed link,
    the free tools and the dashboard's Bulk preview take no place.

  `HEAD` of a signed link runs the same checks a render runs first (402, the site's caps, the
  brake, a remembered failure) and never renders or counts. Identical requests that wait for
  one render look at the ledger read-only and pay the site's `RL_KEY` once, as any uncached
  signed request; a paid PDF whose R2 object is missing is rendered again by one of them only
  (lock `pdfr:<cache key>`). On 2026-11-25 Cloudflare's
  pricing page listed Browser Run on Workers Paid as 10 browser hours a month included, then
  $0.09 per hour.
- **Starter templates** (`src/pdf/templates/`): invoice, receipt, quote, certificate of
  completion, report. There are deliberately no templates for bank statements, utility bills,
  identity documents, diplomas or any government document, and the terms forbid counterfeit
  documents.
- **Not built:** fonts uploaded in the dashboard are used for card images only, not embedded in
  PDFs; the dashboard's signed-URL builder makes card URLs only (signed PDF links are built on the
  customer's server, as `/docs/pdf` shows).

## Build v3 tools

Owner decision of 2026-11-26 ("Paddle pays, build all"): the five ranked tools and the free pages of
the tool opportunities report. No new Paddle product: every tool spends the existing image units.
Every number is in `src/config.ts` (`BATCH`, `PDF_TOOLKIT`, `LINK_CARDS`, `EMAIL_FIELDS`, `LOCAL_PDF`)
and reaches the site through `[[tokens]]` (`scripts/v3-site-tokens.ts`, `scripts/email-site-tokens.ts`,
`scripts/previews-site-tokens.ts`). Free-plan outputs carry the card watermark or the PDF free mark.

| Tool | Worker switch | Site feature | Docs |
| --- | --- | --- | --- |
| Bulk documents and certificate verification (in production with deploy 2 of the rollout, 2026-11-30) | `BATCH_ENABLED` (and PDFs) | `batch` | `/docs/bulk` |
| PDF toolkit (in production with deploy 2 of the rollout, 2026-11-30) | `PDF_TOOLKIT_ENABLED` | `toolkit` | `/docs/pdf-tools` |
| Cards from links | `LINK_CARDS_ENABLED` | `linkcards` | `/docs/link-cards` |
| Personalized email images (in production with deploy 2 of the rollout, 2026-11-30) | `EMAIL_FIELDS_ENABLED` | `email` | `/docs/email-images`, `/guides/personalized-email-images` |
| One-app link preview pages and `/tools` (approved for production on 2026-11-27) | none (they use `/api/tools/og-check`) | `previews` | |
| Merge PDF and Image to PDF, in the browser (approved for production on 2026-11-27) | none (nothing reaches the Worker) | `localpdf` | |
| The four docs pages above (bulk, PDF toolkit, link cards, email images) while their tool is off, with a notice (approved for production on 2026-11-27; `/docs/link-cards` loses it with deploy 1 of the rollout, the other three with deploy 2) | none | `apidocs` | |
| Zapier, Make and n8n connectors (the docs page goes to production with deploy 1 of the rollout, 2026-11-30; the connectors themselves are not published) | none | `integrations` (the page says "being prepared for listing") | `/docs/integrations`, `integrations/README.md` |
| AI images: the OG image generator, bulk blog covers and AI QR code art (`/tools/og-image-generator`, `/tools/bulk-blog-covers`, `/tools/ai-qr-code-art`), `POST /v1/ai/covers`, `POST /v1/ai/qr`, presets, batches and signed cover URLs (build request of 2026-11-28; on staging, pages `noindex` until `SITE_AI_INDEX=on`; in production since deploy 3 of the rollout, 2026-12-01, indexed there) | `AI_ENABLED` | `ai` | `/docs/ai-images`, [GO-LIVE-AI.md](GO-LIVE-AI.md), GO-LIVE.md section 12 |
| Office files to PDF: `/tools/word-to-pdf`, `/tools/excel-to-pdf` and `/tools/powerpoint-to-pdf`, `POST /api/office/convert` (round 3 of 2026-12-10; staging only, production only with the owner's OK) | `OFFICE_ENABLED` (and the `OFFICE` binding) | `office` | GO-LIVE.md section 21 |
| Chart images: signed `/v1/chart/...` URLs, `POST /v1/charts`, and the free `/tools/chart-maker`, `/tools/pie-chart-maker`, `/tools/bar-graph-maker` and `/tools/line-graph-maker` (owner decision of 2026-11-28; on staging, and in production with deploy 1 of the rollout, 2026-11-30) | `CHARTS_ENABLED` | `charts` | `/docs/charts` |

- **Bulk documents.** Rows are checked with `validatePdfData` before anything is stored; each row is
  rendered and charged exactly like `POST /v1/pdf` (ledger source `batch`) by the queue consumer,
  one after another, at least `BATCH.minRowMs` each, `max_concurrency` 5. Only Browser Run's own
  failures and a busy browser are retried, at most `BATCH.maxRowAttempts` renders; running out of
  images fails the remaining rows and the batch ends `partial`. Batch rows are exempt from
  `RL_PDF_FREE` (decision D12). Too many rows answer 403 `plan_required` while a higher plan takes
  them, else 400 (D1); the active-batch cap is 409 `conflict` (D2); an unknown template 404 (D3);
  default names `certificate-1.pdf` / `document-1.pdf` (D4). ZIP downloads come in parts of at most
  `BATCH.zipPartMaxEntries` files and `BATCH.zipPartMaxBytes`, sized up front and streamed with a
  `FixedLengthStream` (D9; the ZIP writer is our own, `src/lib/zip.ts`, store method only).
  `certificate_id`, `verify_url` and `verify_qr` are added after the row's data was validated, as
  trusted fields outside `PDF.maxDataValueChars` (D13). The daily cleanup fails rows stranded for
  `BATCH.staleAfterDays`, deletes finished batches after their last PDF expired, deletes revoked
  certificate records after `BATCH.revokedRetentionDays`, and deletes a deleted account's batches
  and records. The verification page states the domain of the issuing account's sign-in email
  (`src/batch/issuer.ts`; a curated list of public mailbox domains says "personal email address"),
  a fixed disclaimer and a report link; it is `noindex`, never cached and has its own strict CSP.
  Its footer is the static site's own, with that build's tool links: the site build publishes it as
  `/assets/partials/footer.html`, and the Worker reads it through `env.ASSETS` once per isolate,
  checks that it is one plain `<footer class="site-footer">` and prints it; when the asset is missing
  or fails the check, a stand-in footer with only the links every build has is printed. The header
  stays a checked copy of the site's.
- **PDF toolkit.** `url` inputs are downloaded under the image fetcher's rules (public addresses,
  every redirect checked, `LIMITS.imageFetchTimeoutMs` per file) and never from Link To Card's own
  hosts; encrypted and XFA files are refused; a structure budget is checked before pdf-lib parses a
  file. Units: one per started `PDF_TOOLKIT.pagesPerUnit` output pages (split: per file), charged as
  one block; `fields` is free. Results are stored like PDFs and every successful request counts
  (no cache). Split answers `{ op, files, pages, credits_used, created_at, expires_at, usage }` (D10).
- **Cards from links.** The OG checker's inspector reads the page (same SSRF rules, cache and daily
  page checks per key or per site); its metadata fills the template; one image unit per new card. A
  signed link reads its page again after `LINK_CARDS.refreshAfterMs`.
- **Email images.** `open` is signed; the open fields' values are left out of the signed message,
  normalised and restricted to short plain text the fonts draw, else the field's signed default.
  New renders per site and UTC day are capped by `EMAIL_FIELDS.maxUniqueRendersPerDay`, counting
  images, not requests: each image a site renders that day holds one `tool_usage` row
  `emailr:{site}:{day}:{cache key}` (taken in one atomic D1 statement, kept until the end of the next
  UTC day, removed by the daily clean-up), simultaneous requests for one image share it, and a
  request that rendered nothing (its render failed, or another request stored the image first)
  gives its hold back. Past the cap the default card is served with `no-store`. Charge once (owner decision of 2026-11-27): each unique
  email image (account, template and version, signed data, normalised open values, size, format,
  watermark) counts 1 image on its first render; repeat opens are served from the edge or R2 at no
  cost; when its stored copy expires it is rendered and stored again uncharged (a ledger row with
  `charged_to = 'none'`) for `EMAIL_FIELDS.chargeMemoryDays` from the charge, also with no images
  left. The record is a `tool_usage` row (`emailpaid:{user}:{cache key}`), written only inside the
  D1 batch that takes the image (guarded by the take's own condition, so it exists if and only if
  the image was charged; never from a ledger row, which says `plan` from its claim), deleted with
  the account and by the daily cleanup once expired. Such a re-render still
  takes one of the day's unique renders. Responses carry `x-ltc-credits-used` (1 only for the
  request that was charged).
- **Not behind a switch** (live with the next deploy of any kind): the `email` size preset (1200 x
  400, decision D7), which the five social starter templates refuse with 400 `invalid_request`
  (`details.reason` `size_not_supported`) on every path that renders or signs a card (`POST /v1/images`,
  signed `/v1/og` and `/v1/link` URLs, `POST /v1/cards/from-url`, `/api/sign`, `/api/preview`), owner
  decision of 2026-11-27; your own templates and inline HTML take every size; the charge-once code of
  email images, which does nothing while `EMAIL_FIELDS_ENABLED` is off and needs no migration (its
  records are `tool_usage` rows, migration `0005`); `/v/*` reaching the Worker (a 503 notice page while `BATCH_ENABLED` is off); and
  `/api/sign` refusing `open` as a data name whatever `EMAIL_FIELDS_ENABLED` says, so that no URL
  signed while it is off changes meaning when it is turned on. The two email starter templates are
  part of the email images tool: while `EMAIL_FIELDS_ENABLED` is off, `POST /v1/images`, signed
  URLs, `/api/sign`, the studio preview and link cards answer 404 for their ids, as for any unknown
  template, and the free playground never offers them.
- **Not built from the contract:** the OG checker's "Make this card" button (only the
  `/playground/from-check/...` endpoint exists, and the docs do not mention it); the dashboard's
  open-fields option is written but stays hidden until `GET /api/config` sends an `email_fields`
  block; the email starters are not listed in `GET /v1/templates` or the dashboard; the connectors
  have no toolkit step.

## Cloudflare spending cap

Cloudflare has no exact hard cap, so use three layers (details in GO-LIVE.md section 5):

1. A **Workers spending limit** with blocking, set in the Cloudflare dashboard under
   Billing. It stops the Worker when reached. It reacts with a delay and does not cover
   R2 or D1.
2. A **budget alert** by email, which does include R2 and D1.
3. In the code: a CPU ceiling per request (`limits.cpu_ms` in `wrangler.toml`), rate limits
   per IP, per API key, per site and per account, a hard monthly quota per customer, and
   size limits on every input.

The public playground is the one endpoint that renders without an account. It accepts only
the five starter templates with short text, is limited per IP, and repeats are served from
storage.

## How images are counted

- One image is one rendered size. The same card in two sizes is two images.
- A failed render is not counted.
- A stored image is served again without counting until its cache period ends (7, 30 or 90
  days by plan). An identical request during that time is a cache hit.
- Unused monthly quota does not roll over.
- At the limit, new renders answer HTTP 402 with a JSON error. There is no overage billing.
  Stored images keep being served.
- A top-up is 1,000 images for $8, bought by hand on any plan, the Free plan included (owner
  decision of 2026-11-28), never automatically. It adds images and does not change the plan: a Free
  account that buys one stays on Free, with the corner mark, the 7 cache days and the Free limits,
  except one since option B: while it holds top-up images, its API, signed-link and bulk PDFs are not
  paused by the free brake.
  Which plans can buy one is `topUps` in `src/billing/plans.ts`; the site, the 402 messages and
  the quota emails read that flag. A 402 or an email offers a top-up only while checkout is open
  on the deployment (`src/billing/offers.ts`).
- Dashboard previews and the share card builder's playground (`/tools/share-card-builder`, on the home page before 2026-11-30) are not counted.
- Emails go out once at 90% and once at 100% of the allowance in each period (once more after
  an upgrade inside the period, for the new allowance). The notice is claimed after the image is
  charged; if that claim fails on a database error, the error is logged (`quota_notice_claim_failed`)
  and the request still answers with its image. If the claim failed before it was written, the next
  image taken from the allowance past the threshold sends the notice (never twice); if it was written
  and only its answer was lost, that notice is not sent. A claim that fails on the allowance's last
  image has no such next image, so that period's notice is then not sent (always so for the 100%
  notice; the log line says which case it is); when both notices are due and the 100% claim fails,
  neither is sent (`src/lib/quota.ts` `claimNotice`, `claimNotices`).
- Build v3 (where switched on): each document of a batch counts like a PDF of its pages; a
  toolkit result one image per started block of `PDF_TOOLKIT.pagesPerUnit` pages (split: per
  file; `fields`: nothing), every request; a card from a link one image like any card; an email
  image one image per distinct set of open values, counted once: after its stored copy expires it is
  rendered again without counting for `EMAIL_FIELDS.chargeMemoryDays` (400 days) from that count.
- AI images (where switched on): `AI.creditsPerImage` (1) per cover, newsletter header, QR code, new
  background for the same text, finished batch cover and first view of a signed cover URL. On the Free
  plan only top-up images pay for them (`AI.freePlanAllowance` `false`). The credit is held before the
  first model call and taken with the hold in one batch, so parallel requests never reach the model more
  often than the account can pay for (a request whose credits are only held by the others answers 503
  `ai_busy`, `credits_held`, not 402). The paid work runs in `waitUntil`, so a client that goes away after
  the model call still has its image stored and charged. A hold whose request called the model ends
  through the charge or the request's own release; if its Worker stopped before either (killed, or still at
  work 30 s after the client went away), the credit stays held, not taken, until `AI.modelCreditHoldMs` (5
  minutes) after the request started: longer than any request may still run (`AI.modelRequestMs`, 3 minutes),
  so it cannot pay for another model call meanwhile. Until then the account's requests that need that credit
  answer 503 `credits_held` saying until when, and a bulk item waits for it and never fails for it (nor for a
  cover that another attempt is still making, `cover_in_progress`). A ledger
  row says `pending` from a charge's claim until the batch that takes the image labels it `plan` or `topup`;
  only those two say an image was paid for. The same batch marks the AI image paid (`markAsset`), and an AI
  cover or QR code is served from `/i/ai/` and listed in the dashboard only once it is paid (`servedSql` in
  `src/ai/storage.ts`): one whose charge did not complete costs nothing and is neither served nor listed; a
  later view of a signed cover URL, or the next delivery of a bulk item, charges it once, and otherwise it is
  kept, hidden, until the daily cleanup deletes it once it is `AI.unpaidImageKeepDays` (7) days old and still unpaid
  (`deleteUnpaidAiImages` in `src/ai/storage.ts`; prepared on 2026-12-01, not deployed: GO-LIVE.md section 15; until
  then production keeps it until the account is deleted). An AI charge takes a credit only while the exact image row
  it read is still stored (`AI_ASSET_STORED` in `src/lib/quota.ts`), so a deleted image is never charged; the next view
  or try makes a new cover, charged once. An image that is refused, fails or does not pass the checks is
  never charged.

The numbers live in two files, `src/billing/plans.ts` and `src/config.ts`. The pricing
page, the docs limits page and the Paddle catalog instructions are generated from or
checked against them.

## Security notes

- Signed URLs: HMAC-SHA256 over the path, the sorted parameter names and each
  `name=value`. A site secret is derived from the master secret, shown in the dashboard and
  can be rotated per site. Reference signers in Node, PHP and Python are in
  `examples/signing/` with a shared test vector.
- API keys and sessions are stored as hashes. A key's secret is shown once.
- Remote images in templates go through a guarded fetcher: http and https only, public
  addresses only (checked by DNS-over-HTTPS before connecting, and again on every
  redirect), size, pixel and type limits, a timeout. The renderer itself can never fetch.
- Paddle and Whop webhooks: signature and timestamp verified (Whop: Standard Webhooks, at most 5
  minutes off), every event id recorded (Whop: the `webhook-id`), replays ignored. Whop checkout
  metadata counts only with our own HMAC (`ltc_sig`), because a browser can set metadata and
  account ids are public.
- Dashboard writes need a same-origin JSON request; the session cookie is `HttpOnly`,
  `Secure` and `SameSite=Lax`.
- The site sends a Content-Security-Policy that allows scripts only from itself and
  Paddle's CDN. No inline scripts.

Known gaps, accepted for the MVP:

- **DNS rebinding.** The proxy checks a hostname's addresses and then lets the platform
  connect by name. A hostile DNS server could answer differently the second time. On
  Cloudflare a Worker cannot reach private networks of the account by default, which
  limits what this can hit, but it is not proven closed.
- **Quota boundary race.** Two different renders racing for the last image of a period can
  both be served. The account is never charged more than it used.
- **Renderer crashes.** A few inputs make resvg trap (for example clipped content far
  outside the canvas). These end as a 500 `render_failed` and are not counted. WebAssembly
  cannot be interrupted mid-render; the input limits are what bound the cost.
- **Edge copies outlive changes.** A signed URL already cached at Cloudflare's edge or in a
  browser keeps working for up to 24 hours after the account is suspended, the site secret is
  rotated or the site is deleted. New URLs are checked at once.
- **Billing edge cases.** Only a full refund or a chargeback removes a top-up; partial
  refunds do not (with Whop, partial refunds that add up to the whole payment do). A paid top-up whose event carries no known user id is recorded as
  `ignored:no_user` in `webhook_events` and needs handling by hand. A second subscription
  bought while one is running is recorded as `ignored:other_subscription` and must be
  cancelled and refunded by hand in Paddle (or Whop). Changing a price id orphans subscribers on the
  old price (or a Whop plan id, on the old plan).
- **Account ids are not secret.** They appear in hosted image URLs, so anyone can start a
  checkout that names someone else's account (a gift, in effect). It cannot replace or end a
  running subscription. A subscription that ends without a scheduled date still depends on
  Paddle's (or Whop's) final event arriving; there is no periodic reconciliation with either API.
- **Sign-in mail.** Each client (an IPv4 address or an IPv6 /64) can have at most 20 sign-in
  emails sent per hour, and each address receives at most 5. Someone with many addresses
  can still send unwanted sign-in emails; a challenge such as Turnstile is not built.
- The `/v1` API sends no CORS headers on purpose: API keys must not be used in browsers.
  `GET /v/{id}.json`, outside `/v1`, is a public record read without a key and sends
  `Access-Control-Allow-Origin: *`.
- **Build v3 gaps:** the DNS-rebinding gap above applies to the toolkit's `url` downloads and to
  cards from links too. A toolkit result's `url` (`/i/...pdf`) answers 503 while `PDF_ENABLED` is off,
  even with the toolkit on (`src/routes/images.ts` gates every stored PDF). In the dashboard, a
  revoked certificate shows its Revoke button again after a reload (the batch row JSON has no
  certificate status; revoking twice changes nothing). The five social starter templates are not
  laid out for the `email` size and look broken there.
- **Email signature tool, limits of the design** (spec 5.2): a pasted or opened signature is parsed by `htmlparser2`
  in the visitor's browser, never put into a live DOM, filtered by an allow-list and written back by our own
  serialiser (`site/src-browser/signature-html.ts`). The parser does not add implied elements such as `<tbody>` and
  does not apply every HTML5 repair rule, so badly broken markup can come out nested differently from how a browser
  shows the original, and content after an unclosed `<select>` is treated as inside it (then listed as lost words).
  The look check compares the cleaned copy with the reduced copy; it does not compare the cleaned copy with the
  untouched original. Security does not depend on the parser matching a browser: every `<` that came from the input
  is written as `&lt;`, and the preview is a frame with `sandbox="allow-same-origin"` (no scripts) whose links are `#`
  and whose pictures are `data:` or `blob:`, so it makes no request (`tests/node/signature-invariants.test.ts`).

## Assumptions to confirm

The build request did not decide these. Each is a default chosen during the build; change
it if it is wrong.

| Topic | What was assumed | Where |
| --- | --- | --- |
| Top-up validity | Used only after the monthly allowance, valid 365 days from purchase. Any plan can buy one, Free included (decided by the owner on 2026-11-28; it was paid plans only before) | `src/billing/plans.ts` |
| Custom fonts | Starter: 3 files up to 2 MB. Pro: 20 files up to 5 MB. TTF, OTF, WOFF (not WOFF2) | `src/billing/plans.ts` |
| Per-account caps | 50 templates, 10 sites, 10 API keys | `src/config.ts` |
| Rate limits | 300/min per IP, 120/min per key or site, 30/min playground, 60/min preview, 30/min list of AI images per account, 5/min sign-in, 20 sign-in emails per hour per client | `src/config.ts`, `wrangler.toml` |
| Output sizes | All four sizes on every plan | `src/config.ts` |
| Plan changes | Both take effect at once. An upgrade is charged prorated and adds the larger allowance only for the time left in the period. A downgrade is not credited (`do_not_bill`), keeps the period's allowance, and the lower price applies from the next renewal. An upgrade never raises the allowance beyond what the time left pays for, so switching down and up cannot re-sell it | `src/billing/paddle.ts`, `src/lib/quota.ts` |
| Cancellation | The plan stays until the paid period ends, then the account returns to Free | `src/billing/paddle.ts` |
| Refunds | Any payment is refunded on request within 30 days, no reason needed, including a top-up that was already used | `site/content/refund.md` |
| Free month | A Free account's allowance resets at the start of each calendar month (UTC); a paid plan follows its billing period at Paddle or Whop | `src/lib/quota.ts` |
| Governing law | Lebanon | `site/site.config.json`, `/terms` |
| Terms | Liability capped at 12 months of fees; price changes announced by email; pro-rata refund if the service is closed | `site/content/terms.md` |
| Privacy | Deletion on request by email to support, done by the operator with one command and completed by the daily cleanup (GO-LIVE.md section 8); the list of processors (Cloudflare, Resend, Paddle, or Whop instead of Paddle in a build with `whop`; add the support mailbox host) | `site/content/privacy.md` |
| Text coverage | Bundled fonts cover Latin, Latin Extended, Cyrillic and Greek. Arabic, Hebrew and CJK need an uploaded font, and right-to-left shaping is not tested | `src/render/fonts.ts` |
| Bulk documents | Rows per batch 25 / 500 / 2,000 by plan, 2 batches at once, 3 render attempts per row, revoked records kept 90 days, ZIP parts of 500 files and 2 GiB, public mailbox domains curated by hand | `src/config.ts` `BATCH`, `src/batch/issuer.ts` |
| PDF toolkit | One image per started 10 output pages; 20 files, 20 MB of input, 500 pages; every request counts | `src/config.ts` `PDF_TOOLKIT` |
| Email images | 3 open fields, 40 characters, 200 / 2,000 / 10,000 new renders per site per day, 30 days `max-age` | `src/config.ts` `EMAIL_FIELDS` |
| Cards from links | `blog` by default, a signed link reads its page again after 24 hours | `src/config.ts` `LINK_CARDS` |

## Not verified

- On Cloudflare: the edge cache (the Cache API does nothing on workers.dev, so it can only be
  seen on linktocard.com), the rate-limiting bindings under load, the hourly cron (the PDF cost
  alarm on every run; the daily jobs, which are the clean-up, including the unpaid AI image clean-up,
  and the Whop period-end retries, only on the 03:17 UTC run, the first one after the deploy),
  DNS-over-HTTPS and remote image fetches from the edge, and
  sign-in email (staging has no Resend key yet).
- Live Paddle: checkout, payouts, refunds and chargebacks (the sandbox flows are verified),
  and the return to Free when a cancelled period actually ends (covered by tests, not yet
  observed on staging).
- Whop: everything that needs Whop itself. Checkout, the webhook, the API key's permissions, the
  billing page link, refunds, disputes and payouts are covered by tests with Whop's documented
  formats and mocked answers only ("Billing provider switch").
- Real email delivery through Resend.
- Statements about Paddle, Bannerbear and Vercel on the site and in `research/` come from
  search-engine excerpts and published API specifications; the vendors' own websites could
  not be opened from the build environment. Check the comparison pages against the live
  sites before launch.
- Browsers other than Chromium.
- **PDF documents on Cloudflare Browser Run.** Checked on staging on 2026-11-25 with real
  renders: `allowRequestPattern: ['^data:']` does not block the document itself; every option
  we send (including `cacheTTL: 0`, `tagged: false`, `outline: false`) is accepted and the answer
  is `application/pdf`; the page counter read every PDF (1, 4, 14, 15, 27 and 41 pages, each equal
  to `pdfinfo`); the bundled fonts are embedded with JavaScript off; the Free line appears on Free
  and tool PDFs only; a `<script>` and an `onerror` handler had no effect. Browser Run sends
  `X-Browser-Ms-Used: 0` for PDF quick actions, so the alarm and the brake count the measured
  length of each call (about 0.23-1.2 s per PDF on staging); what Cloudflare actually bills is
  only visible in the dashboard. Also checked on 2026-11-26: remote images are fetched by the
  Worker and inlined (27 images, just under the 10 MB image cap, printed as 15 pages, so Browser
  Run takes a request that large); a print that cannot finish comes back from Browser Run as 422
  after about 61 s, mentions "timeout" and answers 504 `render_timeout`, recorded at its measured
  length and counted as a failed render (since 2026-11-26 also remembered for
  `PDF.failedRenderMemoryMs`); the daily alarm finds an over-budget day and calls
  Resend (run locally; the send itself could not leave the build container). Still not checked:
  that `allowRequestPattern: ['^data:']` blocks a browser request of its own. A PDF made
  through Link To Card cannot show it, because the sanitiser turns every address it sees into a
  data: URL first; GO-LIVE section 10 has a direct Browser Run call for it. Also not checked: the
  alarm email arriving in the SUPPORT_EMAIL inbox. Table header rows repeat on every page (the 60-item
  invoice shows them on pages 2 and 3), and the docs' page-number footer prints "Page 1 of 7" to
  "Page 7 of 7", above the Free line on a Free account. Chrome writes one classic
  cross-reference section, which is what the page counter reads.
  The changes of 2026-11-26 (changelog), checked on staging the same day with real renders: a
  Free footer is printed as plain text ("Footer ... Page 7 of 7") above the free mark, with the
  warning, and markup that used to hide the mark has no effect; 10 identical requests sent at
  once give one render and one charge, the other nine are served the stored PDF; a 60-page
  document renders once (refused at 51 pages) and the next identical requests are answered from
  the failure memory without a render. Not reached on staging: the `PDF.maxPdfBytes` cap (an
  image that makes local Chromium write a 54 MB PDF came back from Browser Run as 1.25 MB, so
  its Chrome compresses images more; whether it sends `Content-Length` is not known, and the cap
  holds either way), the failed-render caps and the brake (tested against the mocked binding).
- **Build v3, on Cloudflare: nothing.** It was built and tested locally (the Workers pool with a
  mocked Browser Run, `wrangler dev`, offline `wrangler deploy --dry-run`) and has not been deployed
  to staging. Not checked: Queues on Cloudflare (delivery, retries, `max_concurrency`, the real
  pacing against Browser Run's 30 quick actions per second, the send-error text), batch PDFs from
  the real Browser Run, the toolkit's memory and CPU inside a real isolate (its memory budget was
  calibrated in Node; the pool does not enforce the 128 MB limit), Worker startup time with
  pdf-lib, link cards from real pages (the local Worker could not resolve outside host names, so
  only refusals and 422 `page_fetch_failed` were seen), and the edge cache of email images.
- **Build v3, by hand:** a printed certificate's QR code scanned with a phone; a Free-plan verified
  certificate with the free mark and the QR code together; the in-browser Merge PDF and Image to PDF
  in Firefox, Safari or on phones (checked in Chromium only); Turnstile on the Bulk tab's preview;
  the 409 active-batch cap, the 403 for too many rows and a real multi-part ZIP in the dashboard
  (unit and route tests only); ZIPs in Windows Explorer and macOS Archive Utility (checked with
  Info-ZIP `unzip`, Python `zipfile` and Java `ZipFile`).
- **Build v3, vendor facts:** the connectors on Zapier, Make and n8n (nothing registered or
  published; `integrations/README.md` lists what each platform's runtime may do differently); the
  email platforms' merge tags (taken from documentation and code each vendor publishes on GitHub,
  not from their help pages; mail clients' image caching not checked); the link-preview platform
  facts on the one-app preview pages beyond the sources their code comments cite.

## Changelog

- **2026-12-18: The email signature tool live in production** (Worker `linktocard-production`, version
  `c6ad2286-6bd4-45fd-99ce-5bb5d278c6cc`, from a clean git worktree at `22d05f6`; records only in this entry: docs and
  the test that pins them, no code).
  - **Staging first:** version `ec1b8747-edeb-4e34-afb2-47b789946203`, deployed 2026-12-18 at 16:13:51 UTC from
    `22d05f6`. The home page, the tool page and the 13 signature scripts byte-identical to the build; the "Featured"
    column holds `email-signature`; 22 sampled icon and flag pins match; invalid icon addresses answer 404 with
    `no-store`; in Chromium at 1280 and 390 px the "Made with Link To Card" line is on by default, unticking it removes
    it from the code and the plain text (the meter: 1,975 to 1,551 characters for the example), ticking it again gives
    byte-identical output, the preview shows the line, with 0 console errors, 0 Content-Security-Policy violations, 0
    requests to other origins and no overflow.
  - **The branch:** `claude/link-to-card-mvp-a5yy3s` fast-forwarded `54a87c3..22d05f6` and pushed (no force, no
    rebase).
  - **Deployed** with `npm run deploy:production` from a clean git worktree at `22d05f6`, after
    `npm ci --prefer-offline`; the version was created at 16:17:40 UTC; the container reported no changes; the cron is
    still `17 * * * *`. The version before it is `af044845-434d-428d-bdf9-8329beab335d` (2026-12-12 12:08:57 UTC), from
    before the tool: a rollback to it would take the icons and flags offline, and from now on they must stay online
    (GO-LIVE.md section 22, "The way back").
  - **Checks** (GO-LIVE.md section 22, "Done on 2026-12-18"): `/`, `/tools`, `/tools/email-signature-generator`,
    `/terms`, `/privacy`, `/pricing` and the signature scripts (19 files in all) byte-identical to the worktree's
    `site/dist`; the sitemap lists the tool; 22 sampled icon and flag pins match, with the immutable cache rule; invalid
    icon addresses answer 404 with `no-store`; an unknown flag (`v1/zz-20.png`) answers 404 with the flags' immutable
    cache rule (harmless in practice: the tool writes only addresses of flags that exist); the Content-Security-Policy header of `/`, `/tools`, `/pricing`,
    `/terms` and `/privacy` unchanged from before the deploy; Chromium against production at 1280 and 390 px, the same
    results as on staging, with 0 console errors and 0 policy violations, the only request to another origin being the
    site-wide cookieless Cloudflare Web Analytics beacon (owner decision of 2026-11-27);
    `npm run check:deploy -- https://linktocard.com --checkout open --office on`: OK.
  - **Not done before the release:** the owner's test of Google Drive and Dropbox share links and the owner's tests in
    Gmail, Outlook, Apple Mail and on an iPhone; W-X1 and W-X2 left out, NOT APPROVED; the four `SIGNATURE` lists
    unchanged; LinkedIn's clear space not confirmed.
  - The docs say so: GO-LIVE.md section 22 (state line, steps 5 and 6, "Done on 2026-12-18", "The way back"), the
    status above and `reports/email-signature-tool/wording.md` (top); `tests/node/signature-site.test.ts` pins this
    production record in all three, and that none of them still says the tool is going to production. Before the
    commit: `npm run typecheck` passed; the 22 Node test files that read README.md, GO-LIVE.md or `wording.md` (963
    tests) passed, and so did the whole Node suite (71 files, 2,082 tests).

- **2026-12-18: The featured tool and the "Made with Link To Card" line (branch `signature-1216`, after the release
  commits up to `bae000c`; not deployed by those commits: production got it with the release, live since 2026-12-18 as
  `c6ad2286` from `22d05f6`, GO-LIVE.md section 22, steps 5 and 6).** Two
  owner decisions of 2026-12-18, both carried out before the release is deployed. The owner wrote, verbatim: "Make the
  signature the featured tool". To the proposal of a small "Made with Link To Card" line, switched on by default, easy
  to untick, one short grey line at the bottom, no logo or banner, linking to linktocard.com, followed by both copy
  buttons, the .htm download and the plain-text version, with the wording that says signatures carry no branding
  updated, and Shrink left out, the owner answered, verbatim: "Ok add it as you said". Spec:
  `reports/email-signature-tool/spec-round6.md` 2.14.
  - **The featured tool.** `featuredTool` in `site/site.config.json` is `email-signature`: the home page's "Featured"
    column of both deploy builds shows the "Email signature maker" tile (the same tile as in PDF & documents) instead
    of the share card builder; the rest of the home page is byte for byte the same (the production build compared with
    `bae000c`'s). `DEFAULT_FEATURED_TOOL` stays `card-builder`: the plain build (`npm run build:site`, `npm test`,
    `npm run dev`), which has no `signature` feature, shows it and prints its note; a deploy build would stop.
  - **The line.** Every signature the tool builds ends, by default, with one short grey line, "Made with Link To Card"
    (W-B99), a link to `https://linktocard.com/` and nothing else (no query string, no tracking, no picture), in the
    tool's grey `#666666` set on the cell, the link and its span, at the disclaimer's 11 px, below everything, the
    disclaimer included, in all five layouts; the plain-text version ends with "Made with Link To Card:
    https://linktocard.com/". The address has its "/" because the tool's HTML engine writes addresses so (as the builder
    writes every other one); without it the tool's own signature pasted into SHRINK would not come back byte for byte.
    A tick box at the end of the Look group, "Add a "Made with Link To Card" line" (W-B98), ticked by default, takes it
    out of the preview, both copy buttons, the .htm file, the plain text and the meter at once. "Clear the form" ticks it
    again; the page keeps no form state, so every visit starts ticked. SHRINK adds no line (W-A7b, which now names the
    shrink step: "Shrinking adds no link to us, ...").
    `site/public/assets/js/signature-core.js` (`MADE_WITH`, the option `madeWith`, the field `made_with`),
    `signature.js` (the tick box; with a disclaimer, the meter's held paragraph is the disclaimer above the line,
    `signature-look.js` `cellAboveMadeWith`), the page file. No CSS, no `src/` change.
  - **What it costs.** The meter measures the line, as it measures everything the buttons copy. At Arial it adds 424
    bytes of HTML to a layout of one column and to any layout with a disclaimer, 643 to a layout of several columns
    without a disclaimer (the one-column wrapper that keeps it out of the layout's columns), and 49 bytes of plain text;
    the tool's example (side) goes from 1,551 to 1,975 bytes of HTML and from about 1.7 KB to 2.2 KB in each email. It
    does not change the width of a signature at least as wide as the line (115 px at Arial): in Chromium the meter's
    natural width and the .htm file's width were the same with and without it for 32 signatures of the existing tests;
    only the height grew (23 to 27 px). A narrower signature becomes 115 px wide: in the release review's 50 cases, all
    18 narrower than 115 px grew to 115 px, among them a short name with a phone number or a title (side: 73 and 36 px
    to 115), not only a name alone. The meter and the .htm file agree, and the review saw no visual change. No mail-safe
    markup keeps the line from setting the width (`spec-round6.md` 2.14), so this is open for the owner. No size figure
    of the wording rests on the default signature's size (`wording.md`, the release section); the recorded browser run
    of 2026-12-16 below is a record of that day's output, before rounds 2 to 6 and before the line.
  - **Wording** (`reports/email-signature-tool/wording.md`, "Release, 2026-12-18: the featured tool and the "Made with
    Link To Card" line"): W-A7 (changed), W-A7b (changed), W-F11 (changed) and W-B98 were added at release on
    2026-12-18 on the owner's go-ahead "Ok add it as you said"; their text was not shown to the owner before release.
    W-B99 is the proposal's own words; its plain-text form and the address were not shown to the owner before release.
    W-A7 now starts: "The signature ends with a small "Made with Link To Card" line that links to our website; to leave
    it out, untick the last box under Look. It has no tracking picture." W-A7b, in SHRINK, now reads: "Shrinking adds
    no link to us, no "made with" line and no tracking picture. What your signature already had stays." W-F11 now
    starts: "Only the "Made with Link To Card" line links to our website, and you can untick it. There is no tracker. A
    signature you build here holds what you typed, that line if you keep it, and, ...". The meta description, "Is it
    free?", the tile, the hub block and the Terms and Privacy drafts claim nothing about a line or a link and are
    unchanged.
  - **Tests:** the stored fixtures of the builder are unchanged (their inputs pass the line off); new tests in
    `signature-core`, `signature-alignment` (the checker knows the line), `signature-page`, `signature-shrink`,
    `signature-look` and `signature-meter`; the featured tool pinned in `home-tools`, `signature-site` and
    `production-site` (all in `tests/node/`).
  - **Release review fixes (same day, before the deploy; `spec-round6.md` 2.14, "Release review").** W-A7 says where the
    box is; W-A7b names the shrink step instead of the page; `wording.md` marks W-B99's plain-text form and address as
    not shown to the owner; GO-LIVE.md section 22, step 5, says the plain build's note about the featured tool is
    expected; the width is described as measured (above). New tests in `signature-page` and `signature-site`, each
    failed before. No code change. Before the commit, `npm run typecheck` and the Node tests (71 files, 2,080 tests)
    passed.
  - Checks run on 2026-12-18: `npm run typecheck` passed; the signature Node tests, `page-scripts-safari15` and the
    moved pins (21 files, 742 tests) passed; `npm test` once passed (Workers: 125 files, 3,462 tests passed and 1
    skipped; Node: 71 files, 2,079 tests); `npm run check:golive` passed; `npm run build:dry` passed (27 pages with the
    default features; Total Upload 9,693.69 KiB, gzip 3,568.54 KiB); the site built with `deploy:production`'s SITE_*
    values has 65 pages, and its home page's "Featured" column holds the email signature maker's tile and nothing else.

- **2026-12-18: The email signature tool in production (branch `signature-1216`; not deployed by this commit: live in
  production since 2026-12-18 as `c6ad2286` from `22d05f6`, on staging first as `ec1b8747`; GO-LIVE.md section 22).**
  On 2026-12-18 at 12:54 UTC,
  after looking at the tool on staging (version `d7e595e0`), the owner wrote, verbatim: "Everything looks ok, deploy
  it". Before that, the owner's main chat had told the owner it would take the defaults of round 6's decisions except
  decision 5, where it would refuse Dropbox addresses that are not share links, and keep the grey `#666666` (the
  default of decision 8 of the approval page).
  - **What the owner's words approve, as the lead reads them:** the wording of the tool as the staging page shows it,
    that is the approval page's steps 2 (36 sentences), 17 (round 6's sentences) and 18 (round 6's decisions, at their
    defaults but decision 5). The owner did not tick those steps on the approval page. Step 19, the Terms and Privacy
    drafts W-X1 and W-X2, is not covered: the owner has not seen them on any page. The tool's files already held every
    approved sentence verbatim; `reports/email-signature-tool/wording.md` records the approval ("Production release,
    2026-12-18").
  - **Decision 5, carried out at release** (commit `d476641`, `reports/email-signature-tool/spec-round6.md` 2.13): a
    Dropbox address that is not a share link (a page of Dropbox's website such as `/home/...`, `/preview/...` or
    `/work/...`, or the short-lived `uc....dl.dropboxusercontent.com/cd/0/...` address a link redirects to) is refused
    with the new sentence W-B97: "This Dropbox address is not a share link, so the picture may not show in emails. Open
    the picture itself in Dropbox and copy its share link." W-B97 was not shown to the owner (the release review
    changed its first text, "so it can stop working", untrue for a page of Dropbox's website, which never shows the
    picture). `dl.dropboxusercontent.com/scl/fi/...` and `/s/...` addresses, which served the picture in the live
    tests, stay as typed, as does every other address.
  - **Production's switches** (GO-LIVE.md section 22, steps 1 and 2, as commit `4446539` did for Office):
    `deploy:production` builds `signature` (65 pages, the page among them); `SIGNATURE_ICONS_ENABLED = "true"` in
    `[env.production.vars]`; `STAGING_ONLY_*` are empty; the tests that pinned "production has no signature tool"
    (`signature-site`, `production-site`, `home-tools`, `site-features`, `whop-site`, `v3-site`) pin that it has it,
    and that production's build before this release (`BEFORE_SIGNATURE_BUILD_ENV`) did not. The tool adds to old pages
    only the home page's tile, plus the `/tools` block, the sitemap entry and the flags' cache rule in `_headers`; the
    OpenAPI file, the Terms, the Privacy Policy, the pricing page and the footer are unchanged. Nothing else in
    production changes.
  - **Not done, said plainly:** the owner's own tests in Gmail, Outlook, Apple Mail and on an iPhone were not done (on
    2026-12-17 the owner had said production waits for them), so none of the manual checks of GO-LIVE.md section 22 has
    passed. Hence: the four `SIGNATURE` lists in `src/config.ts` are unchanged (`verifiedGuides`, `keepsLinkedPictures`
    and `inlinePictureApps` hold Thunderbird only), so every other mail app shows the general install steps and the
    careful "we have not confirmed" wording; Gmail's limit stays worded "is reported to" (W-M40, decision 6) and every
    other sentence marked VERIFY AT SOURCE goes live as worded, its mark kept (decision 12, although it had them wait
    for the owner's mail tests); the grey `#666666` goes live without the dark-mode test (decision 8, check 14), and
    the clean-up without the Outlook test that decision 9 asked for before production (check 8; W-S32 says the result
    is untested); W-X1 and W-X2 stay NOT APPROVED and are not in the Terms or the Privacy Policy; the Drive address
    form (`lh3.googleusercontent.com/d/ID`) is still untested with a real shared file in a mail app (check 18);
    LinkedIn's clear space is applied as found by search, not confirmed on LinkedIn's brand page.
  - Checks run on 2026-12-18 before the release commit: `npm run typecheck` passed; the signature Node tests,
    `page-scripts-safari15` and the moved pins (23 files, 828 tests) passed; `npm test` once passed (Workers: 125 files,
    3,462 tests passed and 1 skipped; Node: 71 files, 2,059 tests); `npm run check:golive` passed; `npm run build:dry`
    passed (27 pages with the default features; Total Upload 9,693.68 KiB, gzip 3,569.65 KiB); a
    `wrangler deploy --dry-run --env production` lists `SIGNATURE_ICONS_ENABLED ("true")`; the site built with
    `deploy:production`'s SITE_* values has 65 pages, `tools/email-signature-generator.html` among them, with the
    tool's home page tile, its sitemap entry, its 504 flags and their `_headers` rule.

- **2026-12-16: The email signature tool (branch `signature-1216`, from `3d04b4c`; not deployed: staging after the
  review, production only with the owner's OK; GO-LIVE.md section 22; proposal
  `docs/proposals/2026-12-email-signature-tool.md`).** A free page, `/tools/email-signature-generator`, behind the new
  site feature `signature`: BUILD a signature (five layouts, social links as words or names in boxes, one picture, a
  call to action, a disclaimer; copy it, its HTML, a plain-text version, or download an `.htm` file), SIZE (a meter that
  is always on screen) and SHRINK (paste or open an existing signature; the page cleans it, lists what makes it heavy
  and what the clean-up removed, and gives a lighter copy). Built from the spec `reports/email-signature-tool/spec.md`
  (repository root) in steps: the scaffold `87e902d`, the owner's decision `88df63c`, lane 1 (builder, meter, findings),
  lane 2a (the HTML engine), lane 2b (pictures, the rendered look check, the pipeline), lane 3 (the page), `fe6f05b`
  (L30 no longer fires on the tool's own signatures) and the finishing step (`tests/node/signature-invariants.test.ts`,
  the proposal, GO-LIVE.md section 22, this entry).
  - **The owner's decision of 2026-12-16:** the signature carries no "made with Link To Card" line, no link to us and
    no tracking picture ("No need for "made with link to card" if this gives us an edge over competitors"). This gives
    up the November plan's paid "remove the made-with line" step. (Replaced on 2026-12-18: the signature ends with a
    "Made with Link To Card" line, on by default, that the visitor can untick; changelog, 2026-12-18 "The featured tool
    and the "Made with Link To Card" line".)
  - **Everything runs in the visitor's browser.** No account, no upload, no Worker route, binding, variable, secret,
    migration, cron or Content-Security-Policy change, no `localStorage`. The two engines are fetched from our own site
    only when needed: `signature-html.js` (89,971 bytes, 36,013 gzipped) on the first use of SHRINK, `signature-png.js`
    (74,591 bytes, 25,081 gzipped) when a PNG picture is first made. `@pdf-lib/upng` 1.0.1 is declared as a development
    dependency (it was already installed through `pdf-lib`). Limits are `SIGNATURE` in `src/config.ts`.
  - **Every visible sentence of the tool was NOT APPROVED in this build** (for what the owner approved since, on
    2026-12-17 and 2026-12-18, see the next item). The page uses the drafts of
    `reports/email-signature-tool/wording.md` by id, unchanged; the thirty to read first are in `wording-key.md`. Drafts
    the builders added are listed at the end of `wording.md` under "Added during the build" (W-B42b, W-H4, W-A14,
    W-B82, W-B83, W-B84, W-F0, W-S59c, W-S59d, W-S70 to W-S79). The Terms and Privacy drafts W-X1 and W-X2 are not
    applied in this build.
  - **Wording approved since (2026-12-17):** round 5's four changed sentences (W-D3 item 5, W-F7, W-I71, W-I96) and
    its seven retirements (W-I81, W-I81s, W-I82, W-I83, W-I84, W-I85, W-I85s), at their text in `wording.md`, "Round
    5"; the owner declined the optional sentence under the logo slider saying that small logos do not follow
    Instagram's and LinkedIn's guidelines. **On 2026-12-18** the owner approved on their approval page, with no
    change asked, steps 1 and 3 to 16: 343 sentences at the text the page showed (W-B61, W-B62, W-B62b, W-G13, W-D3
    item 1, W-D5 and W-D8 only in the text round 6 then replaced), the lines with no id, and the twelve decisions as
    defaults (GO-LIVE.md section 22). **Still NOT APPROVED:** the page's step 2 ("Preview, mail app, your details and
    contact", 36 sentences), every round 6 sentence, the Terms and Privacy drafts W-X1 and W-X2 (redrafted on
    2026-12-18) and W-G1 to W-G11 (`wording.md`, "Approval page, 2026-12-18"). VERIFY AT SOURCE marks stay. Production
    waits for the owner's go-ahead after their own tests in Gmail, Outlook and Apple Mail. (Later on 2026-12-18 the
    owner gave the go-ahead without those tests, which the lead reads as approving steps 2, 17 and 18 too: the entry
    of 2026-12-18 above.)
  - Tests: `tests/node/signature-core.test.ts`, `signature-meter.test.ts`, `signature-lint.test.ts`,
    `signature-html.test.ts`, `signature-images.test.ts`, `signature-look.test.ts`, `signature-shrink.test.ts`,
    `signature-page.test.ts`, `signature-own-output.test.ts`, `signature-site.test.ts`, and
    `signature-invariants.test.ts`, the checks that need more than one lane: `serialize(sanitize(buildSignature(...)))`
    gives back the builder's output for every layout, both social styles, both call-to-action styles and every
    picture delivery; `lint` finds nothing above "info" in the example with the picture on a website or added in the
    mail app, and exactly L4 with the picture inside the code; `previewDocument(buildPreview(...))` holds no `http`
    address whatever the fields and the picture hold; the page has a sentence for every rule, step, refusal, reason,
    picture error and picture note the other lanes can produce; and no published file of the tool still says
    "signature: not built yet".
  - **The recorded browser run (spec 8.5), 2026-12-16.** Chromium 157.0.8103.78 driven by Playwright from a scratch
    script outside the repository, on the build of `SITE_FEATURES=previews,signature npm run build:site`, served by a
    local HTTP server that sent the `/*` headers of `site/public/_headers`, the Content-Security-Policy included, with
    every response. Pictures and signatures were generated for the run (no real logo, photo or person); the details
    were Alex Example, Sales Manager, Example Co, +1 555 0100, alex@example.com, https://example.com.
    - Byte counts of the built signature (layout "side"): without a picture 996 characters, 996 bytes (plain text 90
      bytes; "About 1.1 KB in each email"); with the picture added in the mail app (the marker in its place) 1,176
      characters, the picture 722 bytes; with the picture on a website (https://example.com/logo.png) 1,408 characters.
    - Requests: **zero to another host and zero blocked** across the whole run (no `securitypolicyviolation` event, no
      policy message in the console, no failed request), at every width. The one console error of each page load is
      a 404 for `/auth/session`, the site's sign-in check, which the Worker answers on a real deploy and the static
      server did not.
    - The preview frame: `getAttribute('sandbox') === 'allow-same-origin'` (true), title "Preview of your signature",
      `tabindex="-1"`, no script element inside, every link `#`, no `http` address in its `srcdoc`.
    - **JavaScript off:** the page's 16 buttons all have `type="button"`; a name and an email typed, Enter pressed in
      both fields, each of the 8 visible buttons clicked: **zero requests, and the address did not change**
      (`/tools/email-signature-generator`). JavaScript on: Enter in the name and email fields, a click on each visible
      button of the build panel (the example, the three copy buttons, the `.htm` download, the picture's download),
      then "Clear the form": zero requests, the address unchanged.
    - Copy by button: "Copy the HTML" put exactly the 996 characters on the clipboard; "Copy the signature" wrote the
      same 996-character string as `text/html` in its `copy` event, and an unsanitised clipboard read gave it back
      unchanged; "Copy the plain text" 90 characters, equal to the page's plain-text block.
    - Pictures (80 px wide, added in the mail app, so made at 1x): a flat 600 x 200 PNG logo, 2,178 bytes, became
      722 bytes, 80 x 27, PNG; a photo-like 1,200 x 800 JPEG, 360,050 bytes, became 1,494 bytes, 80 x 53, JPEG; **the
      orientation file**, a 1,600 x 1,200 JPEG with Exif orientation 6 and a GPS block (680,262 bytes), became 2,424
      bytes, 80 x 107, JPEG, **upright** (the red block stored at its top left is at the top right, as orientation 6
      shows it) **and without Exif bytes**, with the note W-B40b; a small 80 x 60 JPEG with orientation 1 and a GPS
      block (960 bytes) was kept as the original (W-B40) and came out at 846 bytes **without its Exif bytes**; a
      see-through photo-like PNG, 400 x 300 (310,644 bytes), stayed a PNG: 12,973 bytes, 80 x 60, with the note W-B81.
    - SHRINK, a Word-style signature pasted as rich text (Word's style block and Office comments, Outlook's picture
      instructions, `mso-` settings, `rgb()` colours, copy residue, a `data:` PNG logo and a `file:` picture): 6,018
      characters (5.9 KB) in, 3.1 KB out ("That is 2.8 KB less (47%)"); steps applied: copy residue 49, colours 19,
      extra spaces 28, class names 23 and pictures 1,488 characters less; empty wrappers had nothing to do. With "Remove
      settings that Word uses only while editing" ticked: 2.7 KB out (54% less; that step 349 characters, empty
      wrappers 48). The clean-up's list: the hidden data from Word or Outlook, 479 bytes, removed with Outlook's picture
      instructions (with the sentence that this is untested in Outlook for Windows), `meta` and `style` removed, and
      one picture lost, the `file:` picture `clip_image002.png`, marked "[Put your picture here]"; no words and no links
      were lost. The result gave **no "before" figure per email** (W-S62b, 479 bytes of hidden data) and the pictures
      inside each email as about 3.2 KB before and 1.7 KB after.
    - SHRINK, the tool's own HTML pasted as source: 996 characters read, "Nothing to report", every step "nothing to
      do", 996 bytes out.
    - SHRINK, the hostile sample (`reports/email-signature-tool/scripts/spec/hostile.html`, 2,984 characters) pasted
      as rich text: nothing ran (none of its scripts, handlers or `javascript:` links set its marker; no script element
      in either preview frame), zero requests to its `/hit` addresses and zero to other hosts; the clean-up listed the
      removed parts (17 kinds), four links (`javascript:` twice, `data:`, `vbscript:`), three unusable pictures and
      one `file:` picture; 712 bytes out.
    - The look check (`renderSnapshot` and `compare` of `signature-look.js`, 600 px frames) reported all nine cases of
      experiment 9, among them the wrong minifier (glued words: `text`, `block-box` 4 px), and none of the four
      controls.
    - No sideways scrolling at 320, 375, 390, 1280 and 1366 x 768 on either tab (scroll width equal to the window),
      with the example, the logo and a shrink. Keyboard: Tab from "Build a signature" reaches the example and clear
      buttons, the mail app, the details, the preview's background switch, the contact fields, the picture and the
      social links in that order; the right arrow on the tabs moves to "Shrink a signature you have" and shows it.
    - Not checked here: Firefox, Safari and every real mail app (the manual checks of GO-LIVE.md section 22).

- **2026-12-12: Home page tiles: "Roblox shirt" on phones, and Word, Excel and PowerPoint to PDF (branch `tiles-1212`,
  from `382e954`; live in production since 2026-12-12 as `bfb62c43` from `b2d1c09`).** The owner's report of 2026-12-12: "The website
  icon shows shirt template instead of roblox shirt. I care that roblox name shows. Also office to pdf includes only
  word and not excel". Only `site/tools.catalog.ts` and the dashboard's clothing labels change what the site prints (`site/tool-icons.ts`
  and `scripts/build-site.ts`: comments only; no CSS, no page, no server code):
  - The tile of `/tools/roblox-shirt-template` showed "Shirt template" on phones (its `short` name; "Roblox shirt
    template" only on wide screens). Its phone name is now "Roblox shirt", the owner's words. Every Roblox tile says
    "Roblox" on phones too (`tests/node/home-tools.test.ts`).
  - The one tile "Office to PDF" ("Word, Excel, slides to PDF") linked to `/tools/word-to-pdf` only; the Excel and
    PowerPoint pages had no tile (its `pages`). It is replaced, in the same place of PDF & documents, by three tiles
    named as their pages, each `credits` with the feature `office`: `word-to-pdf` "Word to PDF", `excel-to-pdf` "Excel
    to PDF" and `powerpoint-to-pdf` "PowerPoint to PDF" (phone name "PowerPoint PDF": the catalogue's test allows 16
    characters on phones). They share the old tile's pictogram `convert` (the rule "one pictogram per tool" now names
    them as its one exception), keep its search words for their own file type plus "office", and the chips' counts,
    the ItemList and the search follow from the catalogue. The descriptions ".docx file to PDF", ".xlsx workbook to
    PDF" and ".pptx slides to PDF" and the phone name "PowerPoint PDF" were approved by the owner on 2026-12-12, with
    the shared pictogram ("Shared Office icon is fine for now, no new icons").
  - The dashboard's AI images tab named a clothing design "Shirt template" or "Pants template"; it now says "Roblox
    shirt" or "Roblox pants" (`CLOTHING_LABELS` in `site/public/assets/js/dashboard/ai.js`). "Roblox pants" was
    approved by the owner on 2026-12-12.
  - Tests: `tests/node/home-tools.test.ts`, `tests/node/office-site.test.ts`, `tests/node/production-site.test.ts`,
    `tests/node/roblox-clothing-site.test.ts`.
  - **Then a Roblox pants tile** (branch `pants-1212`, from `fc0d1ef`; live in production since 2026-12-12 as `af044845`
    from `338537e`). The owner, 2026-12-12, after seeing that longer phone names get cut: "make separate tab for roblox
    pants, and keep powerpoint pdf", then "let both tabs point to same page that have shirts and pants". The tile name
    is "Roblox pants", the owner's words, on every screen (no phone name: it fits from 321 px wide up, and in the
    three-column layout): `roblox-pants-template` in `site/tools.catalog.ts`, right
    after the shirt tile in Images & previews, `free` with the feature `ai`, linking to
    `/tools/roblox-shirt-template#pants`, the same page as the shirt tile, opened at its pants template (the page's one
    change: `id="pants"` on the pants figure). It keeps the shirt tile's description "Blank shirt and pants PNGs" (the
    page has both) and its pictogram `shirt-template` (no new icon: the rule "one pictogram per tool" names the two
    template tiles as its second exception), with search words of its own ("pants", "trousers", "legs"). The shirt
    tile and "PowerPoint PDF" are unchanged. The rule "one tile per page under `/tools/`" names the template page as its
    one page with two tiles; the chips' counts follow from the catalogue (Images & previews 12, All 31, Free only one
    more). The ItemList lists each page once (`toolItemListHtml()` in `scripts/tools-site.ts`: no two ListItems share a
    url), so the template page stays one ListItem, "Roblox shirt template". No CSS, no new icon, no server code. Tests:
    `tests/node/home-tools.test.ts`, `tests/node/production-site.test.ts`, `tests/node/roblox-clothing-site.test.ts`.
    "Roblox pants" is the owner's wording (approved on 2026-12-12 for the dashboard label too); a first draft named it
    "Roblox pants template", which was cut at 704-705 px wide and was not the owner's words. Below 321 px the name is
    cut, as the shirt tile's is below 309 px.

- **2026-12-10: The Roblox clothing maker, round 2 (branch `roblox-clothing`, from `bc10ce3`, the code production runs as
  `ebe42ca6`; on staging since 2026-12-10 as `c223760d` from `a27bde2`, merged with Office to PDF, and as `7c6ed9c8`
  from `0b444f6` (branch `round2-fixes`) with the owner's decisions of that day; production only with the owner's
  OK).** Owner-approved scope: "Roblox clothing
  maker (shirt/pants on the 585x559 template), same credit rules, brand-name blocking on"; "Free template page: blank
  585x559 shirt + pants download, no sign-in, linking to the maker". Every new or changed visible sentence is NOT
  APPROVED yet (the round's report lists each one verbatim). No migration, binding, Durable Object, container, secret or
  variable; the cron is unchanged.
  - `AI_CLOTHING` and `AI_CLOTHING_PATTERNS` in `src/config.ts`: Roblox's classic clothing template, 585 x 559, one layout
    for a shirt and for pants (`src/ai/clothing-template.ts`: its 18 regions, the sizes Roblox documents and the positions
    of its published template; create.roblox.com could not be opened from the build machine, so they were checked against
    what a web search of 2026-12-10 showed of Roblox's page and of guides that quote it). One design costs
    `AI.creditsPerImage`, like every AI image; there is no number of its own.
  - `POST /api/ai/clothing` (session, same origin; `src/ai/service.ts` `createClothingImage`) runs the game images' paid
    path: the one-use `request_ref` and replay, the run row with the type as its tool (`RUN_TOOLS` gains `shirt` and
    `pants`, each with the cover's 409 sentence and the noun "shirt template" or "pants template"), the credit hold, the
    model, one charge. `AI.blockedNames` refuses a theme that names a game, brand or character with 400 `invalid_request`
    (`details.reason` `blocked_name`) before the run row, the hold or any model call. The prompt is `AI.clothingPrompt`
    with the patterns of the fixed table that the theme's words name (`src/ai/prompt.ts` `resolveClothingPatterns`, the
    rule of the game scenes); the theme is never drawn and never sent to the model. `src/ai/compose.ts`
    `composeClothing` lays the print (asked at 1024 x 976) once over the canvas, clipped to the regions, on a transparent
    background: an RGBA PNG, every region pixel opaque, every other pixel alpha 0; on the Free plan the plan's badge is
    drawn inside the back of the torso (`src/render/watermark.ts` `watermarkMarkupIn`), not in the template's corner,
    which never shows on the avatar; the JPEG display copy is the same pixels on a light grey. Stored as kind `cover` with
    `meta.tool` (no migration); the dashboard names it "Roblox shirt" or "Roblox pants" (until 2026-12-12: "Shirt template" or "Pants template").
  - Pages (site feature `ai`, `noindex: no-ai-index` like the other AI pages): `/tools/roblox-clothing-maker`
    (`site/public/assets/js/ai-clothing.js`, on the game pages' machinery and sentences) and `/tools/roblox-shirt-template`,
    the free page of blank templates: no script, no form, no paid call; two PNGs drawn by
    `scripts/draw-roblox-templates.ts` (`npm run draw:roblox-templates`) from the layout, labelled, transparent outside the
    regions, not copied from Roblox's files. Both say "Not affiliated with Roblox." and carry the note on Roblox's ID rule
    since July 2026 with a link to Roblox's marketplace policy (`site/partials/roblox-upload-note.html`; no fees stated).
    Home page tiles (the maker in AI images, the template in Images & previews), `/tools`, `sitemap.xml` where AI pages are
    indexed, `/docs/ai-images`; the Terms: the rule for paid features under 18 in section 3 (every build) and the clothing
    template in the AI paragraph. The legal date is not moved: it is set on the ship day once the wording is approved.
  - Tests: `tests/ai-roblox-clothing.test.ts`, `tests/ai-clothing-compose.test.ts` (Workers),
    `tests/node/roblox-clothing-site.test.ts` (Node), and the pins of the pages, the hub and the Terms in the Node suite.
  - Review of round 2: the maker's intro says, before its button, that on the Free plan a design carries a small
    linktocard.com mark on the back of the torso (until then only the line after a paid design said so). Whether a
    Free-plan design keeps that mark at all (Roblox's rules on off-platform links) is the owner's decision. Section 3 of
    the Terms sets a minimum age of 13 (or older where the law requires it), and section 10 of the privacy policy now
    matches it instead of saying the service is made for developers and businesses and is not directed at children.
    The age is the owner's decision too; every one of these sentences is NOT APPROVED yet, and the legal dates are moved
    on the ship day.
  - Owner decisions of 2026-12-10, applied (branch `r2fix-clothing`; on staging as `7c6ed9c8` from `0b444f6`, branch
    `round2-fixes`): no mark on a clothing template on any plan
    (`composeClothing` draws nothing over the print; `watermarkMarkupIn` and `MARK_REGION` are gone), the maker's mark
    sentence and the result line's mark clause removed, and every sentence that said Free-plan or AI images carry the
    mark kept true (the Terms' Free line and AI paragraph, `/docs/ai-images`, `topup.keepsPlan` on `/pricing` and
    `/docs/limits`, the OG image generator, the chart pages, `/docs/charts`, `/docs/email-images` and the email guide);
    the minimum age and privacy section 10 approved as written; the under-18 rule and the Roblox ID note in the owner's
    words; "draws only the background" now names a clothing template's pattern (D6); the comments name
    `tests/node/roblox-clothing-site.test.ts` (D7). The owner's rule "theme words must show in the pattern ("denim" =
    denim texture)" (`src/ai/prompt.ts` `resolveClothingTheme`): `AI_CLOTHING_MATERIALS` holds the fabrics (denim,
    leather, knit and new ones); one fabric and up to two patterns of the theme's words show: the first material word
    is the fabric, the first two different patterns the words name are printed on it, and two-word phrases match first,
    so "Urban Camo Denim" is a grey, black and white urban camouflage on denim. A second material word and a third
    pattern word are still dropped ("denim leather" is denim, "galaxy flames lava" is galaxy and flames;
    `AI.clothingPrompt.maxPatterns` is 2). The owner approved all other wording of round 2 on 2026-12-10 ("All other
    wording approved"); the sentences this branch changed, other than those in the owner's own words, were approved by
    the owner on 2026-12-12 ("The 10 sentences are approved, except #3"), and #3, the `/docs/ai-images` "What counts"
    line, is now the owner's own sentence: "On the Free plan, a full-size AI image carries the corner mark. A clothing
    template carries no mark."

- **2026-12-10: Office files to PDF (branch `office-pdf`, from `aad1858`, with production's `bc10ce3` merged in; not
  deployed: staging next, production only with the owner's OK).** Owner-approved scope (round 3): `.docx`, `.xlsx` and
  `.pptx` to PDF with LibreOffice in Gotenberg on a Cloudflare Container, 1 credit per file from any plan's monthly
  images (Free included) or a top-up, 25 MB per file, 100 pages per PDF, the PDF answered directly and nothing stored.
  Every new visible sentence was approved by the owner on 2026-12-10 ("All other wording approved"), and the daily cap
  of 20 uncharged files with it ("20 a day approved"); the pages' lead, the sign-in line and the daily-count lines were
  then reworded in the owner's words (D3 and D4, below).
  - `OFFICE` in `src/config.ts`; `POST /api/office/convert` (`src/routes/office.ts`, `src/office/service.ts`): the
    request's checks, one running conversion per account (409), a credit pre-check (402), the upload streamed to the
    container (its first bytes must be a ZIP file's), the PDF read back into one buffer and its pages counted, refused
    over `OFFICE.maxPages` or `OFFICE.maxPdfBytes`, then one charge (`chargeRender` with a new ledger key, format `pdf`,
    no R2 object), and a daily cap of `OFFICE.maxUnchargedPerDay` conversions that reached the container and were not
    charged (429). The ledger row holds no file, name or text and is deleted after `OFFICE.ledgerTtlMs`.
  - The container (`src/office/container.ts`, the Durable Object class `OfficeConverter`): Gotenberg's
    `docker.io/gotenberg/gotenberg:9.13.0-libreoffice` image as it is (no Chromium; it already has Carlito, Caladea and
    Liberation), started without internet access, its settings passed as environment variables (`GOTENBERG_ENV`). In
    `wrangler.toml` for staging only: `OFFICE_ENABLED = "true"`, the `OFFICE` binding, `[env.staging.exports.OfficeConverter]`
    and `[[env.staging.containers]]`. Production: `OFFICE_ENABLED = "false"` and nothing else; GO-LIVE.md section 21 says
    why (a Durable Object class blocks a rollback to versions from before it), how production would get it, and that its
    way back is the off switch and a redeploy.
  - Site feature `office` (in `deploy:staging`, not in `deploy:production`): the three tool pages with one page script
    (`site/public/assets/js/office-pdf.js`), a home page tile (its own pictogram, `convert`; since the owner's report of
    2026-12-12 three tiles, one per page, sharing it: changelog, 2026-12-12 "Home page tiles"), a Terms paragraph, two
    privacy rows and a counting rule. The page never says "Nothing was charged" itself: only the server's error answers
    do, and a 200 whose PDF does not download whole says the credit was used.
  - Tests: `tests/office.test.ts` (Workers, the container mocked: one charge after success, nothing charged on a failure,
    a timeout, over 100 pages, over 25 MB or a file that is not a ZIP file, the Free plan pays, nothing stored, the off
    switch) and `tests/node/office-site.test.ts` (the pages, the page script on the fake DOM, Safari 15, the off switch,
    the staging-only container, the production build without a trace). The Node tests that compare staging with
    production leave the staging-only feature out (`STAGING_ONLY_*` and `stagingAsProduction` in
    `tests/node/helpers/production-switches.ts`).
  - Owner decisions of 2026-12-10, applied (branch `r2fix-office`, from `8b456d6`; on staging as `7c6ed9c8` from
    `0b444f6`, branch `round2-fixes`): the wording approved
    (above); the charge takes `OFFICE.creditsPerFile` as one block (D1, `RenderCharge.credits`; it took 1 whatever the
    number), and the credit check before the container asks for that block in one place, the allowance left or one
    top-up (`pdfCapacity().largestBlock`), as the charge does; the time budgets add up on a cold start (D2: Gotenberg's
    own timeout is `OFFICE.gotenbergTimeoutMs`, 110 s, counted from before the upload is read; the Worker waits
    `OFFICE.convertTimeoutMs`, 185 s = the 60 s start, plus 110 s, plus 5 s for Gotenberg to stop LibreOffice at its
    timeout, plus 10 s; the run row lasts 215 s; each health check of the start ends at the start's deadline;
    Gotenberg's hard timeout starts only after the upload is read, so the budget does not count on it); the pages' lead
    and the sign-in line name top-ups (D3), and the privacy rows and the pages count the files whose PDF was refused
    (D4), in the owner's words; the `#office-chosen` rule moved from `site.css` to `assets/css/office-pdf.css`, which
    only the feature publishes (D5). Excel's wide sheets: left as they are (Gotenberg 9.13.0 has no fit-to-width field,
    and its single-page option for spreadsheets puts every sheet, hidden ones included, on one page whatever its print
    ranges).

- **2026-12-10: Game images, round 1 (branch `game-thumbs`, from `aad1858`; live in production since 2026-12-10
  19:16 UTC as `ebe42ca6` from `bc10ce3`, way back `38a8ce5e`).** Owner-approved scope: a Roblox game icon and thumbnail maker
  (`/tools/roblox-thumbnail-maker`) and Fortnite island thumbnails (`/tools/fortnite-thumbnail-maker`), original AI art
  on the cover's pipeline; "Credits as you proposed: icon 1, 1080p 2"; "Original art only, block brand and character
  names". Every new visible sentence was NOT APPROVED until the owner approved the round's wording on 2026-12-10, with
  one change: "Drift" and "Raven" were taken off the blocked names.
  - `AI_GAME_SIZES` and `AI_GAMES` in `src/config.ts`: icon 512 x 512 at 1 credit, thumbnail 1920 x 1080 (drawn at
    1920 x 1088, cropped) at 2 credits; Roblox makes both, Fortnite the thumbnail (Epic's island thumbnail is 1920 x 1080,
    16:9, at most 5 MB, per its creator docs as a web search showed them on 2026-12-10; dev.epicgames.com itself was not
    reachable from the build machine).
  - `POST /api/ai/game-images` (session, same origin; `src/ai/service.ts` `createGameImage`) runs the cover's paid path:
    the one-use `request_ref` and replay, the run row with the size as its tool (`RUN_TOOLS` gains `icon` and
    `thumbnail`, each with the cover's 409 sentence and its own noun), the credit hold of the size's credits, the model,
    the cover's renderer (no title: the picture alone), the display copy, one charge. A size of more than one credit is
    held and taken as one block, whole from the allowance or from one top-up (`src/lib/quota.ts` `HOLD_BLOCK_SQL`,
    `takeSqlFor`; a charge of one image runs the statements of before unchanged); 402 with `details.credits_needed`
    when no place has the block. No migration: a game image is stored as kind `cover` with `meta.tool` (the size),
    `size`, `game`; `GET /api/ai/assets` lists its `tool`, and the dashboard names it "Icon" or "Thumbnail".
  - `AI.blockedNames` (`src/config.ts`, matched by `src/ai/names.ts`: case-insensitive whole words, accents and
    look-alike digits folded): a title naming a game, brand or character is 400 `invalid_request`
    (`details.reason` `blocked_name`) before the run row, the credit hold or any model call.
  - Pages: `site/pages/tools/roblox-thumbnail-maker.html`, `site/pages/tools/fortnite-thumbnail-maker.html` and
    `site/public/assets/js/ai-game.js` (the cover page's machinery from `ai-tools.js`), under the site feature `ai`, in
    the home page's tool hub and the sitemap where AI pages are indexed; "Not affiliated with Roblox." / "Not
    affiliated with Epic Games."; no logo.
  - Tests: `tests/ai-game-images.test.ts` (Workers), `tests/node/ai-game-site.test.ts` (Node), and the counting
    sentences of `tests/node/ai-site.test.ts`.
  - Review of round 1, fixed (each new or changed sentence NOT APPROVED yet): the name block also reads format and
    default-ignorable characters (zero-width space, soft hyphen, joiners) both left out and as a word break, and "1" as
    i or l, so "Rob<U+200B>lox" is refused; a thumbnail refused while only part of the credits that pay for it is held
    says how many are not held (`details.credits_needed`, `details.free_credits`; the hold batch of a block reads the
    credits held) instead of "Your remaining credits are held"; the game pages' paid button says "Make one (2
    credits)", "Sign in to make one" and "Making it…", which fit the form card at 320 px (a Node test measures each
    label with Inter's advance widths); `/docs/ai-images` names game icons and thumbnails and the two game pages.
  - Owner's change of 2026-12-10 ("Game pages get their own prompt: vivid, saturated, high-contrast game-style scene,
    dynamic angle, bold lighting, blocky/stylised 3D look. No calm gradients."; "The picture must use the title's
    keywords"; "Same credits, no new wording"): a game image's prompt is `AI.gamePrompt` (`src/config.ts`), with the
    scenes of the fixed table `AI_GAME_SCENES` that the title's words name (`src/ai/prompt.ts` `resolveGameScenes`:
    longest stem, a stem of three letters or fewer only as the whole word, each scene once, at most 4; unknown words are
    ignored, and a title with none gets `fallbackScene`). Only scene ids go on and only the table's phrases reach the
    model; the empty area of a titled image stays where the layout puts it, and an untitled one fills the frame. Cover
    and QR prompts are byte-identical (`tests/ai-prompt.test.ts` pins their SHA-256). The game pages lose their Style and
    Motif controls (the prompt would ignore them) and the words that named them ("Choose a size and up to 3 colours.",
    "in the colours you choose"); `POST /api/ai/game-images` no longer takes `style` or `motif` (400), and the game page
    drops "Try another style or motif." from a refusal's sentence. No new visible wording; the background's meta holds
    `scenes` instead of `style` and `motif`.
  - Owner's fixes of 2026-12-10 ("Zombie Escape: brighter. Moonlight plus warm fire or street lights, not all green.";
    "Icons: remove the hard left seam. Use a soft, even shadow behind the text, or none on icons."; "Fix the one line in
    /docs/ai-images"): the zombie, horror, escape, monster and ghost scenes of `AI_GAME_SCENES` name bright moonlight and
    warm lamps, fire or candlelight instead of green fog and dark tunnels; every game prompt has the rule
    `AI.gamePrompt.lighting` (bright, readable light with warm and cool accents, no wash of one colour), and the style
    says "crisp shadows" instead of "deep shadows". A titled icon's composition is a full-frame scene, evenly lit (no
    "left half ... darker distant scenery", which drew the dark half and its seam), and `src/ai/compose.ts` draws no
    scrim on an icon: its text has a soft shadow all round the letters (`ICON_TEXT_SHADOW`). Thumbnails, covers and
    headers keep their scrim; cover and QR prompts are unchanged. `/docs/ai-images` says a game image's prompt has scenes
    from title keywords instead of a style and a motif. Tests: `tests/ai-prompt.test.ts`, `tests/ai-game-compose.test.ts`.

- **2026-12-05: The next change built: one running request per tool and a one-use request reference on the cover and
  QR pages, the bulk page's batch start, the image frame and its display copy, the header's session check, printed
  prices, and the owner's small items (branch `next-change`, from `e32ed0f`; not deployed: staging first, production
  only with Ahmad's explicit OK, GO-LIVE.md section 20).**
  - **Approved** by the owner on 2026-12-05: `docs/proposals/2026-12-live-hold.md` ("Owner decisions of 2026-12-05",
    option C), `docs/proposals/2026-12-request-ref.md` (no migration, the 24-hour window) and
    `docs/proposals/2026-12-next-change-plan.md` ("Plan accepted", with the answers recorded there under "Owner's
    answers of 2026-12-05": the bulk design 1 to 9, the findings plan 10 to 17, the sentences of sections 3 to 5 and
    choice 5.2 (b)). Their words: "Go ahead and write the code to staging. No production deploy until Ahmad approves."
  - **Server** (`25f7c40`, `23ecbd7`, `6195975`, merged in `d5aba60`; `src/` 13 files, 1213 lines added and 113 removed
    since `e32ed0f`; GO-LIVE.md section 20 lists each one):
    - The cover and QR session routes: one running paid request per account and tool (the run row
      `ai-run:{account}:{tool}:{ref}` in `tool_usage`, 5 minutes at most, released in a `finally`), so a second one gets
      409 `conflict` `request_in_progress` with `Retry-After` 10 before anything is checked, held or charged; a request
      reference pays for one image at most (a repeat gets that image with `"replayed": true`; a reference that paid for
      another image gets 409 `request_ref_used`), for 24 hours (`AI.requestRefKeepMs`); `ai_running` in `GET /api/me`
      and `running` in `GET /api/ai/assets`; the `credits_held` message for stopped requests in the owner's wording, with
      `holds`, `stopped_requests` and `running` in its details. The owner's clock-jump case is refused by the server
      (`tests/ai-running-requests.test.ts`).
    - The bulk page's start (`POST /api/ai/batches` with the session): the job id derived from the account and the
      request reference (no time limit); the same reference and body again answers 200 with that job (`replayed_by`
      `request_ref`), another body 409 `request_ref_used`; one start per account (409 `request_in_progress`, run row of
      tool `bulk`); an unfinished batch the bulk page started with the same covers answers 200 (`replayed_by`
      `same_covers`), with C10 and C11; the 402, the cap and the feed fetch after the match; the insert guarded by the run
      row, in `waitUntil`; `GET /api/ai/batches?request_ref=` answers `{ batches, running, matched }`; `POST
      /api/ai/uploads` answers the account's upload of the same bytes, with nothing checked or counted.
      `/v1/ai/batches` is unchanged.
    - The display copy: a baseline JPEG beside each paid cover and QR code (`{key}-display.jpg`, `meta.display`; the QR
      code's at 1024 px, kept only when it still decodes to its URL; quality 85, 70 above 300 KB), served at
      `GET /i/ai/{id}-display.jpg` under the PNG's checks and deleted wherever the PNG is; named as `preview_url` only by
      `POST /api/ai/covers`, `POST /api/ai/qr` and `GET /api/ai/assets` (not `/v1`, not `openapi.yaml`). Local CPU
      (`tests/probes/display-copy.probe.ts`, median of 7): about +98 ms per cover and +130 to +228 ms per QR code.
    - No migration, no secret, no variable, no binding; `wrangler.toml` unchanged; the cron stays `17 * * * *`.
  - **Pages** (`6240aa1`, `8aa82ea`, `708b555`, `3b3175c`, merged in `15d3439` and `f9367e8`):
    - The header (`session.js`, new, a classic script in `<head>` with a preload of `GET /auth/session`): "Sign in" and
      "Start free" invisible for at most 3 s while the answer is pending (their space kept), then shown as built; the
      request aborted at 10 s; without JavaScript the links show at once (`noscript.css`); the footer is never hidden;
      `site.js` no longer asks. The `/v/` pages are unchanged.
    - The image frame (`imageFrame` in `ai-tools.js`): the image shows while it arrives, the line laid over it; a first
      error retries after 1.5 s, a second fails at once; at 8 s "The image is slow to load." with "Load it again" and
      "Open the image"; at 30 s the download is cancelled; both use a fresh query. The frame shows `preview_url` and its
      "Open the image" opens the PNG. Dashboard thumbnails show the display copy, decode asynchronously and give up 30 s
      after they come into view, showing the card's kind name.
    - The cover and QR pages: the takeover of a running request of their tool when they open, the 409 of a refused
      tap, sentence 8, the early stop of the lookup, `"replayed": true` shown as found, the paid POST aborted at the end
      of its window, `credits_held` held only by stopped requests worded with no title and in the visitor's time.
    - The bulk page (Part 2, items 1 to 9 and 11 to 13; item 10 left out): a request reference per tap, the record
      `{ tool: "bulk", ref, at }` in `history.state`, up to six sends of the same body and reference while the answers
      are lost or unclear (at 0, 3, 5, 7, 10 and 15 s after the tap, each send waited for 15 s plus 1 s per 32 KB of its body), then the look by reference
      until `paidRequestEnd` (5:10 to 6:10, rounded up), also after a reload; no takeover when the page opens.
    - Printed labels "Make the cover (1 credit)" and "Make the code (1 credit)" (production's build, from
      `AI.creditsPerImage` through `ai.creditsPerImageText`); the daily limit's title said once; the unreadable-reply
      sentence (WORD-1); P6 (the ZIP button's label may wrap at 320 px: 45 px of sideways scroll before, 0 after).
  - **The approved text, word for word** ({time} is the visitor's local time as the pages format it; "1 credit" comes
    from the configured number):
    - Server, 409 `request_in_progress`, cover: "Your earlier cover request may still be in progress. Nothing was charged
      for this one. If the cover is made, it is listed under Recent AI images in your dashboard."; QR: "Your earlier QR
      code request may still be in progress. Nothing was charged for this one. If the QR code is made, it is listed
      under Recent AI images in your dashboard."; bulk (S1): "Your earlier request to start a batch still counts as
      running, for at most 5 minutes after it arrived. Nothing was created or charged for this one. See Batches in the AI
      images tab of your dashboard."
    - Server, 409 `request_ref_used`, cover and QR: "This request reference was already used for another image. Nothing
      was charged. See Recent AI images in your dashboard."; bulk (S2): "This request reference was already used for
      another batch. Nothing was created or charged for this request. See Batches in the AI images tab of your
      dashboard."
    - Server, `credits_held` (UTC kept): "Your remaining credits are held until {HH:MM} UTC by an AI image request that
      stopped before it finished. Nothing was charged." / "…by AI image requests that stopped before they finished.
      Nothing was charged."
    - Server, a bulk item's `ENQUEUE_FAILED` (item 13): "This cover could not be queued. Nothing was charged for it; send
      it again in a new job once this one has finished."
    - Cover page: "A cover you asked for earlier may still be in progress. Looking in your account for it." (it opens
      while a cover request runs); "A cover you asked for earlier may still be in progress, so nothing was made or
      charged just now. Looking in your account for that cover." (a tap refused by that 409). QR page: "A QR code you
      asked for earlier may still be in progress. Looking in your account for it."; "A QR code you asked for earlier may
      still be in progress, so nothing was made or charged just now. Looking in your account for that QR code."
    - While the time is ahead, those four notes and the existing looking note end: " It can still be made until {time}
      (your time), and this page keeps looking until then at the latest."
    - Sentence 8, after a refused tap or a takeover: "We looked in your account for the cover you asked for earlier: it
      was made and charged once (1 credit)."; "We looked in your account for the QR code you asked for earlier: it was
      made and charged once (1 credit, for the PNG and SVG together)."
    - `credits_held` on the page (no title): "Your remaining credits are held by an AI image request that stopped before
      it finished. Nothing was charged." / "Your remaining credits are held by AI image requests that stopped before
      they finished. Nothing was charged.", then " Held until {time} (your time) at the latest."
    - The daily limit: the title "AI images have reached their limit for today." once, then "Try again after 00:00 UTC.
      Nothing was charged."
    - A 2xx reply a page cannot read: "The server sent a reply this page could not read." and "Reload the page and try
      again." (not for the bulk start, which looks).
    - The image frame: "Load it again" (new); "Loading the image…", "The image is slow to load." (at 8 s), "The image
      did not load." (second error, and at the 30 s cancel), "Open the image" (reused).
    - Printed labels: "Make the cover (1 credit)", "Make the code (1 credit)".
    - Bulk page: "Looking for it…"; "Looking in your account for a batch from your last request."; " This page keeps
      looking until {time} (your time) at the latest."; "Checking whether the batch was created."; "We looked in your
      account for the batch of your last request: this is it, and it was created once."; "A batch you asked for
      earlier, with the same feed address, site name, size, style, motif, text layout, colours and logo, had not
      finished. So no new batch was created, and nothing was charged for this request. Each finished cover of that batch
      costs 1 credit, taken when it is stored." (for a CSV file, "the same posts" in place of "the same feed address");
      "We could not tell whether your batch was created."; "If it was, leaving this page does not stop it, and each
      finished cover costs 1 credit, taken when it is stored. Look under Batches in the AI images tab of your dashboard
      before you try again."; " The batch shown on this page is from an earlier request."; "Open your batches"; and,
      reused, "This request was refused." with "Reload the page and try again.", "That did not work." with S1, "Make
      the covers", "Starting…" and "Signed in as {email}. Each finished cover costs 1 credit, taken when it is stored."
    - A dashboard thumbnail that does not load in 30 s: its card's kind name ("Cover", "QR code", …), no new words.
  - **Not approved yet** (shown to the owner with the final report): `/docs/ai-images` says "Sending the request again
    with an API key makes and charges another cover." and "…another code." ("with an API key" added: since this change a
    session request sent again while the first runs gets 409, so the old sentence was no longer true of the session
    routes); and a cover found for a request the page did not send itself (taken over when the page opens, or after a
    refused tap), whose record has no title, gets the alt text "Your cover" (the result's existing heading), and its
    meta tags block leaves out the `og:image:alt` line.
  - **Docs** (this entry's commit): GO-LIVE.md section 20 (state, the server's changes, the steps, the way back to
    `ce64ab9d-ad4b-4ad5-b705-1c2b9e29e0a2` and what it leaves); section 19's "Known open item" says this release closes
    it once deployed; "Status, stated plainly"; the status lines of the two proposals and the plan, and the owner's
    answers in the plan; `/docs/ai-images` (above) and its pin in `tests/node/ai-site.test.ts`, which fails on the old
    sentences. `openapi.yaml` is unchanged (it documents no session route).
  - **Tests** (each part's own counts are in its commit message): typecheck clean; `npm test` (without the proxy
    variable): Workers 119 files, 3313 passed and 1 skipped, Node 54 files, 1508 passed. New:
    `tests/ai-bulk-start.test.ts` (28), `tests/ai-display-copy.test.ts` (25), `tests/ai-request-ref.test.ts` (23), `tests/ai-running-requests.test.ts` (28)
    and `tests/node/ai-bulk-start.test.ts` (59), with `tests/ai-run-helpers.ts` and the probe
    `tests/probes/display-copy.probe.ts` (run only by `npm run probes`). Changed: `tests/node/ai-paid-flow.test.ts`
    (175), `tests/node/header-session.test.ts` (44, rewritten from 27), `tests/node/ai-unclear-answers.test.ts` (106;
    RR1-2 now checks the bulk page's record, by design), `tests/node/ai-prelock.test.ts` (35),
    `tests/node/ai-site.test.ts` (83), `tests/node/dashboard-ai-images.test.ts` (17),
    `tests/node/dashboard-bulk.test.ts` (23), `tests/node/page-scripts-safari15.test.ts` (12), `tests/node/site.test.ts`,
    `tests/node/helpers/fake-dom.ts`, and Workers tests that now give each job other posts and each upload other bytes,
    or send parallel requests through `/v1` (`ai-batches`, `ai-paid-items`, `ai-uploads-retry`, `ai-credit-hold`,
    `ai-stopped-requests`, `auth-session`, `dashboard-api`, `review-ai`, `verify-page`). Written first where they could
    be: on the code before each part, all 28 bulk start server cases, 35 of the 67 live hold and request reference
    cases (with the `credits_held` ones), 19 of the first 23 display copy cases, 44 of the 60 new cover and QR page
    cases and 43 of the 59 bulk page cases failed; deliberate mutants (10 bulk start, 14 display copy, 22 header, 19
    cover and QR pages, 22 bulk page) each failed at least one test. `npm run check:golive`: "Go-live check passed: no
    placeholders remain on the site." A production-mode build (`deploy:production`'s `SITE_*` variables): 57 pages
    ("ai-index on, webrisk off, ai-free-previews off"), every page starting `<html lang="en" data-session="pending">`
    with the preload and `session.js`, the two printed labels as above, and `/docs/ai-images` with "with an API key".
    `npm run smoke`: OK, 115 checks (`NODE_USE_ENV_PROXY=1 WRANGLER_SEND_METRICS=false`, local `wrangler dev` only).
  - **Approved by the owner on 2026-12-05, word for word:** the six "may still be in progress" sentences, the
    re-send times and the send limit, the two `/docs/ai-images` lines, and the sentence for a `credits_held` answer that
    may come from a request still running that the page does not look for (a QR code, a bulk batch or an API request
    holding the credits while the visitor is on the cover page, for example), now used with no title: "Your remaining
    credits are held by another AI image request that may still be in progress. Nothing was charged." then "Held until …
    (your time) at the latest." Known open item: not tested on real Safari, iOS or Firefox yet. Left as they are, by the
    owner's decision: a paid request with no answer is looked up only at the end of its window; without a record, three
    failed account checks show "Sign in to make …"; no time limit on the preset save.

- **2026-12-05: The `header-topup` release live in production** (Worker `linktocard-production`, version
  `ce64ab9d-ad4b-4ad5-b705-1c2b9e29e0a2`, from a clean checkout of `e32ed0fa65926c3b1ed79816118698bb2bc1189a`; docs
  only in this entry).
  - **Ahmad's OK**, in the owner's message of 2026-12-05: "Ahmad approves deploying
    e32ed0fa65926c3b1ed79816118698bb2bc1189a to production, following GO-LIVE section 19. Use a clean checkout of that
    exact commit, keep the cron at "17 * * * *", and roll back to 9a11e570 if any check fails."
  - **Deployed** 2026-12-05 09:44 UTC with `npm run deploy:production` (check:golive passed; 57 pages; 70 of 3855
    assets uploaded; `schedule: 17 * * * *`). The way back is `9a11e570-5523-4449-95c7-7d22e4c23c80` (GO-LIVE.md
    section 19, step 4); it was not needed.
  - **Checks** (GO-LIVE.md section 19, "Done on 2026-12-05"): the new version at 100%; the cron `17 * * * *` (Cloudflare
    API); `check:deploy --checkout open` OK (36 ok, 0 failed); `GET /api/config` with `ai.free_previews` false;
    `GET /auth/session` `{"signed_in":false}`; signed out, "Sign in to make the cover" and "Sign in to make the code";
    the footer's `/pricing` link on all 57 pages and no sideways scroll at 320 px on the five pages the runbook names;
    every page, page script and stylesheet byte-identical to the deployed build; the first minute-17 run at 10:17:44 UTC,
    outcome `ok`, logging `pdf budget:`. An independent read-only check in Chromium found the same.
  - **Known gaps, as reported to the owner:** not tested on real Safari, iOS or Firefox (Gate C waived: not done, not
    passed); the bulk page's lost start (GO-LIVE.md section 19, "Known open item"), accepted by the owner and first in
    the next server change.
  - **The next server change**, decided by the owner the same day: `docs/proposals/2026-12-live-hold.md`, "Owner
    decisions of 2026-12-05".

- **2026-12-05: The review of 869adf6: the bulk page's lost start named in the release's runbook, with draft sentences
  for the owner (branch `header-topup`; not deployed; tests and docs only, no page or server code, no stylesheet and no
  new or changed sentence).**
  - **The bulk page's lost start (RR2-1, RR1-2; pre-existing as in production; not changed).** Reproduced again at
    `869adf6`: a lost or unclear answer to `POST /api/ai/batches` (no answer, a proxy's 408 page, a 502 page of
    Cloudflare's edge or a plain "error code: 502", our `internal_error`, a 2xx without a batch) offers "Make the
    covers" again at once and keeps no record in `history.state`, and a reload while that POST runs offers it too; a
    second tap starts a second batch of the same posts, each of its covers made and charged. Closing it needs a new
    sentence or the server's idempotency, so the page is not changed. GO-LIVE.md section 19 listed "one batch per tap on
    the bulk page" without this limit: it now names it in a paragraph of its own ("Known open item"), with a connection
    that never answers (the button stays on "Starting…" until a reload), and names this entry as the release's last.
  - **Draft sentences for the owner (not applied; the "draft in the final report" of the entry below).** The page would
    keep a record of the start in `history.state` (as the cover and QR pages do) and, after a lost or unclear answer or
    on a reload of that entry, keep "Make the covers" locked until the request cannot be running any more and look for
    the batch in `GET /api/ai/batches`. While it looks: the button "Looking for it…" (the cover and QR pages' words,
    reused) and the note "Looking in your account for a batch from your last request. It can still be started until
    {time} (your time), and this page keeps looking until then." A batch found is followed, in the page's own words
    ("Progress", the batch's state line). None found by then: the title "We could not tell whether your batch was
    started.", the message "If it was, it is listed under Batches in the AI images tab of your dashboard. Look there
    before you start it again." and the link "Open your batches" (`/dashboard#ai`). The page can match a batch only by
    its preset and the server's `created_at`, whose clock is not the browser's; the server's idempotency (a
    `request_ref` on `POST /api/ai/batches`, as the approved later server change does for covers and QR codes) closes it
    without that guess.
  - Tests: `tests/node/ai-unclear-answers.test.ts` (103; 1 new): GO-LIVE.md section 19 names the lost start while
    `ai-bulk.js` keeps no record of a batch start and looks none up. It fails on `869adf6`'s runbook.

- **2026-12-05: The review of 52cccc1: the bulk page's one-start test checks its second phase, and the status bullet
  says what follows `7c09065` on its branch (branch `header-topup`; not deployed; tests and docs only, no page or
  server code, no stylesheet and no new or changed sentence).**
  - **The one-start test (RR1-1).** In the CHG-1 test, the second submit while the batch's `POST /api/ai/batches` was
    unanswered went to the saved preset's `PATCH /api/ai/presets/aip_1`, which had no answer: the fake's 404 stopped
    that start at its save, before any batch POST, so the test passed with the guard released right after the save (the
    review's mutant M20). The PATCH is now answered 200 before that phase, and the test counts the preset's saves (the
    POST, then each PATCH), so that phase checks that no second save and no second batch POST are sent. The test fails
    on M20 (2 batch POSTs) and passes on the page as it is.
  - **Docs (RR1-3).** "Status, stated plainly" said `daf042b` was "the one commit after" `7c09065` on
    `claude/link-to-card-mvp-a5yy3s`; that branch also holds the `header-topup` commits up to `2e45073`. The bullet now
    says `daf042b` is the next commit there, and that the commits after it (the `header-topup` release: on that branch
    too, up to `2e45073`, and on branch `header-topup` since) change server code and are not deployed. The same words in
    the entry below now say "the next commit".
  - Not changed: CHG-1 parts b and c (RR1-2, pre-existing as in production): a lost or unclear answer to
    `POST /api/ai/batches`, or a reload while it runs, still offers "Make the covers" again, and a second tap starts a
    second batch. Closing it needs owner-approved sentences for a batch whose start the page cannot tell (draft in the
    final report), or the server's idempotency on that route.
  - Tests: `tests/node/ai-unclear-answers.test.ts` (102; 1 changed).

- **2026-12-05: The review of the final head (05ae6a4): one batch per tap on the bulk page, a paid POST that never
  answers, the record carried while the page opens, a failing `GET /api/me` not taken as signed out, a tap time ahead
  of the clock (branch `header-topup`; not deployed; no server code, no stylesheet and no new or changed sentence).**
  - **The bulk page's start (CHG-1, part a).** "Make the covers" is disabled by its own tap, but a form sent by a
    script (`form.requestSubmit()`, which ignores a disabled button) while a start ran saved the preset again and sent a
    second `POST /api/ai/batches`, which the server starts and charges as a second batch of the same posts. Now a
    submit while a start runs (the preset saved, then the batch's POST) does nothing (`ai-bulk.js`). Not changed, and
    pre-existing as in production: a lost or unclear answer to that POST, or a reload while it runs, still offers "Make
    the covers" again, and a second tap starts a second batch. Closing it needs a new sentence for a batch whose start
    the page cannot tell, or the server's idempotency on that route; a draft is with the owner.
  - **A paid POST that never answers (CHG-2, LK-2).** `paidRequest` had no time limit: a connection held open without
    an answer kept "Making the cover…" / "Making the code…" and every paid control locked for good, with no lookup, so
    the image the server made and charged was never shown. Now an answer that has not come once the request cannot be
    running any more (`paidRequestEnd`: the tap, `AI.modelCreditHoldMs` and 10 s, to the minute) is taken as no answer:
    the page makes its one look then and shows the image found, as after a 200, or the existing "could not tell"
    problem with the paid button back. Until then nothing changes (the lock, the button's words, no look). The request
    is not stopped, and an answer after that is not read; no legitimate answer comes that late, since the request can
    no longer be running.
  - **The record carried while the page opens (LK-1).** The carry of the record into an entry made by a link within the
    page (`popstate` and `hashchange`) was installed by the first `pendingPaid.get`, which came only after
    `GET /api/config` and `GET /api/me` had answered, and never when the page could not be used. The skip link
    (`#content`) followed meanwhile made an entry with no record, which then offered the paid button while the first
    request could still run. `start()` on both pages now calls `pendingPaid.get` first thing, so the record is carried
    while the page opens and on a page that cannot be used (`notReached`, `switchedOff`). A link followed before the
    module script has run at all is still not covered (named in `pendingPaid`'s comment).
  - **`GET /api/me` failing while a request is looked up (PAGE-1).** With a record pending, signed in is not known
    (`accountUnknown`); when every try of the account read failed (no 401), the page took the visitor as signed out and
    production's button said "Sign in to make the cover" / "Sign in to make the code" under the line saying the image
    was found and charged once (with free previews, the next preview's line would have said the full cover needs an
    account). Now only a 401 is signed out there; reads that fail leave it not known, so the page keeps what it offers a
    signed-in visitor, with no balance, asks again where it next needs a balance, and a paid request's 401 decides.
    Without a record nothing changes: signed out after three failed tries (the review leaves that trade-off to the
    owner).
  - **A tap time ahead of the clock (LK-4, part a).** A record whose tap time is ahead of this browser's clock (the
    clock set back since the tap) is taken as tapped now, and written back so: the lock and the time the note names
    end with the window from now, not as far ahead as the clock was wrong (a day fast gave a day's lock and a time a
    day ahead).
  - **Docs (DOC-1, DOC-2).** "Status, stated plainly": the production bullet's "later commits change only tests,
    comments and docs" now says `daf042b` (the next commit after `7c09065` on that branch), and a new bullet says the
    `header-topup` release is not deployed, what it changes on the server and that GO-LIVE.md section 19 is its
    runbook; section 19 lists this round's fixes. The runbook entry below names `docs/proposals/2026-12-request-ref.md`
    as the one other `.md` file with a cron expression.
  - Not changed, with the reasons in the final report: CHG-1 parts b and c (above); CHG-3 and LK-4 part b, a clock set
    forward by minutes during a lookup ends the window early (a guard on the monotonic clock would hold the lock past
    the time the note names after a sleep, in which that clock pauses on most systems; a known limit); WORD-1, the
    existing sentences `notReached` can show when the page opens are listed for the owner, with the choice for a 2xx
    answer that is not JSON.
  - Tests: `tests/node/ai-unclear-answers.test.ts` (102; 26 new, 2 changed): the P2 test with `GET /api/me` failing
    throughout (on each page) now checks the lock at every step to the end of the window and that the button stays
    the signed-in one (LK-3, PAGE-1); `GET /api/me` failing at the open and 401 while the page looks, locked to the end
    all the same
    (LK-3); the image found at the first look with `GET /api/me` failing for 6 s, in both modes (PAGE-1); a
    `GET /api/config` that never answers, given up at 15 s each try, on the cover, QR and bulk pages (TEST-1); the
    skip link followed while the config is on its way, after `notReached` and after `switchedOff`, then a reload of
    that entry (LK-1); a record a day ahead (LK-4); a second submit while the bulk page starts a batch (CHG-1); a paid
    POST that never answers, on both pages, in both modes, the image listed or not, the fake clock moved a second at a
    time past the window (CHG-2). `tests/node/ai-paid-flow.test.ts` (114; 1 changed: the bulk handler's guard). 24 of
    the new or changed tests fail on 05ae6a4's page files; the other 5 cover test gaps (LK-3, TEST-1) and each kills
    the mutant the review named. 13 mutants, each killed.

- **2026-12-05: The runbook says the cron production runs, GO-LIVE.md section 19 for this release, and the two
  approved proposals in the repository (branch `header-topup`; not deployed; docs only, no code).**
  - **The cron.** The owner's words: "Update the runbook and rollback notes so they say '17 * * * *', not
    '17 3 * * *'." Production runs `17 * * * *` since 2026-12-04 (`9a11e570`, from `7c09065`); the daily jobs run on
    the 03:17 UTC run only (`src/index.ts` `scheduled()`, `DAILY_JOBS_UTC_HOUR`). The `17 3 * * *` passages of
    GO-LIVE.md (section 17's cost alarm bullet and step 6, and section 18's way back, which points to step 6) describe
    the rollback to option B (`a1d5479d`, from `1d56d0b`, whose `wrangler.toml` has `17 3 * * *`), so they stay as
    they are, each with a dated note: production and `9a11e570`, the rollback target of the next release, run
    `17 * * * *`; a rollback from that release to `9a11e570` needs no trigger change; `17 3 * * *` applies only to a
    rollback all the way back to option B; and set on the current code it would stop the hourly cost alarm. Two lines
    of this README that dated the hourly cron "since 2026-12-01" (the PDF cost tracking and the maintenance notes) now
    say "in production since 2026-12-04". No other `.md` file gives a cron expression but
    `docs/proposals/2026-12-request-ref.md` (section 6, its rollback plan), whose `17 * * * *` is the cron production
    runs (DOC-2, the review of this entry).
  - **GO-LIVE.md section 19**, the runbook of this release, on the model of section 18: its state (not deployed;
    production runs `9a11e570`; deploy only with Ahmad's explicit OK, from a clean checkout of the commit named in the
    final report to Ahmad); what changes on the server since `7c09065` (`GET /auth/session`, `created_at` and
    `purchases` in `GET /api/me`, `request_ref` on the two session paid routes, `RL_AI_LIST` on `GET /api/ai/assets`
    with the one new binding, namespace `3010` in production; no migration, secret or variable; the cron unchanged;
    no legal text); the known gap (not tested on real Safari, iOS or Firefox: Ahmad waived the phone checklist, so it
    is not done, not passed); and the steps, each with its command: the preflight, `npm run deploy:production`, the
    checks, and the way back to `9a11e570` with what it leaves (images made meanwhile stay; the pending-request record
    lives only in `history.state`, which `7c09065`'s page scripts never read; a page still open from before sends
    `request_ref`, which `7c09065` refuses with a 400 before anything is charged).
  - **The two approved proposals** in `docs/proposals/`: `2026-12-live-hold.md` (option C: one tool-page paid request
    per account and tool, announced) and `2026-12-request-ref.md` (one image per request reference), as written but
    for their status lines (approved by the owner on 2026-12-05 as one paid-path change after the `header-topup`
    deploy, not part of it; not built yet) and dated notes where the code at `8015283` has changed since, or differs
    from what they say of today (the paid button printed disabled since `37d0722`; `outcomeUnknown`, under which a 409
    `conflict` is still definite, and `GET /api/me` asked again since `c3e42b4`; two matches give the "several"
    problem; the lookup counts against `RL_AI_LIST`, not `RL_KEY`). Neither
    held a private email, a secret, a scratch path or a model identifier. Nothing builds or publishes `docs/`: the
    site build reads `site/`, and no test reads every Markdown file of the repository (those that read Markdown read
    named files or `site/content/`).
  - Tests: `npm run typecheck`; the Node suite (`npx vitest run -c vitest.node.config.ts`: 53 files, 1328 passed); four
    Workers files about the runbook's commands (`tests/ai-unpaid-cleanup.test.ts` and `tests/verify-deletion.test.ts`,
    which read GO-LIVE.md, `tests/cleanup.test.ts`, `tests/whop-alert.test.ts`: 4 files, 83 passed).

- **2026-12-05: Final round: the owner's P1 test (a 408 or 502 page that is not ours), and the owner's wording W1, W2
  and W3 (branch `header-topup`; not deployed; no server code, no stylesheet; three texts as the owner wrote them).**
  - **The owner's P1 test.** `tests/node/ai-unclear-answers.test.ts` gets the test the owner asked for: "a 408 or 502
    page that isn't ours sends the page to the lookup and never re-offers the paid button". Three answers to the paid
    POST that the Worker never writes (every error it answers on `POST /api/ai/covers` and `POST /api/ai/qr`, 5xx
    included, is our error JSON with one of its codes: 500 `render_failed` or `internal_error`, 502 `ai_unavailable`,
    503 `ai_busy` or `not_configured`, 504 `ai_timeout`): a proxy's 408 page in HTML, a 502 page of Cloudflare's edge in
    HTML, and a 502 with the plain text "error code: 502". Each on the cover page and the QR page, in production mode
    ("Make the cover (1 credit)", "Make the code (1 credit)") and with free previews ("Get the cover (1 credit)", "Get
    the code (1 credit)"), and each twice: the image listed by its `request_ref` 150 s after the tap, or never. The fake
    clock moves a second at a time across the whole window (the tap, `AI.modelCreditHoldMs` and 10 s, to the whole
    minute, worked out in the test from the rule), with a tap and an Enter now and then, and at every second and every
    look: one paid POST, the record in `history.state`, the tapped button saying "Looking for it…", every control of the
    lock disabled, no paid button on offer and no paid button's words from before a request on screen. Found: the image
    and the existing found line, and the page's buttons exactly as after a 200 ("Make another (1 credit)" in production,
    "New cover (1 credit)" for the cover with free previews, none on the QR page there), to a minute past the window.
    Not found: locked until the window is over, then the existing "We could not tell whether your … was made." problem
    and the paid button back. Guards: our own 502 `ai_unavailable` and 503 `ai_busy` unlock at once with their
    sentences, our 500 `internal_error` is looked up (it may follow a taken credit), our 402 `quota_exceeded` unlocks at
    once. The fake page's fetch can now answer a body as text (`helpers/fake-dom.ts`), parsed as a browser would, so
    the HTML and plain-text bodies go through `request()`'s own `response.json()`.
  - **W1: the batch question.** The dashboard's batch cancel confirmation (`dashboard/bulk.js` `cancelBatch`) asks
    "Stop the documents still waiting in this batch?" in every browser (it was "Cancel the rest of this batch?"). Its
    body, its confirm button "Cancel the rest" and its toast are unchanged.
  - **W2: the browser's confirm without the OK line.** Where `showModal` is missing (iOS and Safari 15.0 to 15.3),
    `confirmDialog` (`dashboard/dom.js`) asks `window.confirm` with the title and the body only, for every
    confirmation: fix-r2's last line ("OK: <the confirm button's label>.") is dropped. The `<dialog>` of every browser
    with `showModal` is unchanged.
  - **W3: the cover page's 401 problem (P4).** When the paid request finds the visitor signed out, production mode says
    "Sign in again to get the cover." (it makes no preview); with free previews it keeps "Sign in again to get the full
    cover.". The title "You are signed out." and the "Sign in" link are unchanged; the QR page's 401 problem too.
  - Kept as approved (W4): the QR Link field printed disabled until the page script runs; the browser's confirm boxes
    on Safari 15.0 to 15.3.
  - Tests: `tests/node/ai-unclear-answers.test.ts` (76; 33 new: the three answers are not ours and the window is the
    rule's, 24 scenarios, 8 guards); `tests/node/page-scripts-safari15.test.ts` (11; 4 changed: the fallback's text is
    the title and the body for a delete and for the batch question, the batch question's title, body, label and toast,
    a per-call check that each of the 13 confirmations passes its own non-empty confirm label, which the `<dialog>`'s
    button shows, with the cases it must see, and the `<dialog>` as before, element by element, for four
    confirmations); `tests/node/ai-paid-flow.test.ts` (114; 1 new: W3 in both modes, on "Make the cover", "Make
    another", "Get the cover" and "New cover", the QR page's unchanged). Mutants, each killed: c3e42b4's
    `outcomeUnknown` put back (the 408 tests fail; the old code already looked up a 5xx without our JSON), any HTTP
    answer taken as definite, the window without its 10 s or not rounded up, a lookup that ends after 40 s or after its
    first look, a paid button enabled from 2 minutes in, the lock released 200 s in, the record dropped 100 s in, a found
    cover that offers the first cover's button, W1, W2 and W3 reverted, a confirmation with an empty or no label, and
    two changes to the `<dialog>`. Chromium (fresh builds of `deploy:production` and with free previews, served with
    their CSP, API mocked, 320 px): the batch question and an AI image's Delete as `<dialog>` (title, body, Cancel
    focused, the confirm button) and with `showModal` removed (the browser's confirm says the title and the body, nothing
    else; dismissed, nothing sent), and the cover's 401 problem in both builds.

- **2026-12-05: Pre-existing items P1, P2, P3 and P5 seen in the review of 2e45073: answers that do not say, and the
  lock's buttons on Firefox (branch `header-topup`; not deployed; no server code, no stylesheet and no new sentence).**
  - **A paid POST answered by a 4xx that is not ours (P1).** `outcomeUnknown` (`ai-tools.js`) took any 4xx without our
    error JSON as a definite answer: a proxy's 408 or a page of Cloudflare's edge cleared the record and offered the
    paid button again, although the Worker may have made and charged the image. Now only an answer that carries one of
    our API's error codes says what happened (`API_ERROR_CODES`, the codes of `src/lib/errors.ts`, held to them by a
    test); any other non-2xx answer goes to the lookup, as no answer at all does (rule 3). Every error the Worker
    answers on `POST /api/ai/covers` and `POST /api/ai/qr` is an `ApiError` written by `errorResponse` (the routes, the
    session and same-origin checks, the app's `notFound` and `onError`), so its refusals (400, 401, 402, 403, 404, 413,
    422, 429, and its 5xx codes but `internal_error`) still unlock at once.
  - **`GET /api/me` with no answer when the page opens (P2).** A network failure, a time limit or a 5xx (not a 401)
    was taken as signed out: a reload with a pending record skipped the lookup, and production offered "Sign in to make
    the cover" ("the code") to a signed-in visitor. Now, with a record in the history entry, signed in is "not known"
    (`accountUnknown` in `ai-cover.js` and `ai-qr.js`): the record is looked up all the same with every paid control
    locked, the page offers meanwhile what it offers a signed-in visitor whose balance it does not know (never the
    sign-in label; a paid request is the server's to refuse, 401), and the account is asked again a few times once the
    lookup ends, then known: signed in, or signed out after a 401 or no answer to the tries (since the review of
    05ae6a4, PAGE-1, only a 401: every try failing leaves it not known). Without a record, the page
    asks again twice (after 1 s and 3 s, `OPEN_RETRY_WAITS_MS`) before it takes the visitor to be signed out; the bulk
    page too. A 401 is signed out at once, as before. The first read now gives up after 15 s (`LOOK_TIMEOUT_MS`) instead
    of waiting for good. A paid answer that comes while signed in is not known drops an account read asked before it,
    which could give the balance from before its charge.
  - **`GET /api/config` with no answer (P3).** The page showed "The AI image tools are not switched on here yet." It now
    asks twice more (same waits, 15 s each), and if no try gets an answer, keeps every control disabled and shows the
    last answer's problem in `#ai-error`, in words the pages already use for any request ("The server could not be
    reached. Check your connection and try again.", "The server had a problem (HTTP 503). Wait a minute, then try
    again."), not the switched-off notice (`notReached`); the cover, QR and bulk pages. An answer with `ai.enabled`
    false is switched off at once, as before.
  - **"Get the cover", "New cover", "Another preview", "Get the code" and "Another picture" on Firefox (P5).** Printed
    `autocomplete="off"` (attribute only, both builds), as the submit buttons are, so that Firefox does not bring back
    the disabled state the lock left them in on a reload, where no lock releases it ("Get the cover" stuck disabled on
    a page opened again with `?resume=1` and its kept preview).
  - Not changed: P4 (the cover page's 401 problem says "Sign in again to get the full cover." in production too; a
    draft for production's variant is with the owner; applied on the owner's wording in the next entry, W3) and P6 (the
    bulk ZIP button at 320 px, on the owner's list).
  - Tests: `tests/node/ai-unclear-answers.test.ts` (43, new: `outcomeUnknown` against every code and status of
    `ERROR_STATUS` and foreign bodies, the list of codes, what the Worker writes on the paid routes; a 408, 403 or 429
    not ours to the paid POST on both pages is looked up and the image found shown; every refusal of ours unlocks at
    once; `GET /api/me` failing with a record (looked up, locked, never the sign-in label, found; a first read that never
    answers; failing throughout; a paid answer while not known, 200 and 401; the read after the lookup asked again),
    without a record (once, every try, a 401) and on the bulk page; `GET /api/config` failing once, every try, switched
    off, with a record), `tests/node/ai-prelock.test.ts` (31; 5 new: the five buttons carry `autocomplete="off"` in
    every build, and they are exactly the printed buttons the lock disables, in both modes),
    `tests/node/ai-paid-flow.test.ts` (113; 2 changed: a 4xx not ours is open now, and the buttons' markup) and
    `tests/node/ai-site.test.ts` (1 changed: the production button's handler reads `signedIn()`). The 40 new tests fail
    on 2e45073's page files; 33 mutants, each killed (3 survived a first run and got tests of their own). Chromium (fresh
    builds of `deploy:production` and with free previews, served locally with their `_headers`, API mocked, 320 px):
    a 408, 403 and 429 not ours to the paid POST on both pages and with "Get the cover" / "Get the code" (locked,
    looking, record kept, the image found shown, one POST, nothing in storage); a 402 of ours unlocks at once; a reload
    with a record while `GET /api/me` fails (looked up, never the sign-in label, found), an old record with it failing
    once or every read (the dashboard problem, then signed in, or signed out after the tries); no record (signed in
    after one 503, signed out after three); `GET /api/config` failing once and every try on the cover, QR and bulk
    pages; the five buttons' attribute. No sideways scrolling.

- **2026-12-05: The review of 480de3f (fix-r2): what OK does in the dashboard's confirmations on Safari before 15.4,
  and a Safari 15 check that ties each `showModal()` to its own guard (branch `header-topup`; not deployed; no server
  code, no stylesheet; one new line, built from each confirmation's own button label).**
  - **"Cancel the rest of this batch?" under the browser's confirm (R2-FIX-1).** Where `showModal` is missing (iOS and
    Safari 15.0 to 15.3), fix-r1's fallback asked `window.confirm` with the title and body only. Its buttons are the
    browser's, OK and Cancel, and cannot be relabelled, so for the batch question the one called Cancel kept the batch
    going and nothing said which button stopped it. The text now ends with a line that names what OK does, with the
    confirm button's own label: "OK: Cancel the rest." (and "OK: Delete.", "OK: Switch to Pro.", "OK: Discard
    changes." and so on for the other confirmations). The title, the body, the dialog of Safari 15.4 and later and the
    answer (true for OK only) are unchanged. The line is new wording, listed for the owner's approval with the other
    options (a line for Cancel too, or a batch question that OK answers). The owner chose the last: since the entry of
    the final round (W1, W2) the batch asks "Stop the documents still waiting in this batch?" in every browser, and the
    browser's confirm shows the title and the body only, with no line naming what OK does.
  - **One guard per call in the Safari 15 test (R2-FIX-2).** fix-r1's check let one `typeof X.showModal !== "function"`
    anywhere in a script allow every `.showModal(` in it, so a second dialog with no test of its own passed in
    `dashboard/dom.js`, where `confirmDialog` holds one. `tests/node/page-scripts-safari15.test.ts` now checks each
    call with esbuild itself (`unguardedCalls`): for each object called, its tests are replaced with what they give when
    the method is missing, each of its calls gets a mark, and esbuild's syntax minifier drops the code that can then no
    longer run; a mark that is left is a call no guard of its own keeps back (before the test, in another function, past
    a test whose branch goes on, outside the branch that holds the test, behind a test of another object, or on an
    expression no test can name). A return, throw or continue after the test, its else branch, `=== "function"` around
    the call and the other arm of a `?:` all count. No page script changed for this; `confirmDialog` still passes.
  - Tests: `tests/node/page-scripts-safari15.test.ts` (11; 3 new, 1 changed: the review's mutant on the real
    `dashboard/dom.js` and seven more places a call is seen, eight it is allowed; the batch question read from
    `bulk.js`'s `cancelBatch` under the browser's confirm, OK and Cancel; every confirmation names a confirm label; the
    Delete fallback text). 8 mutants, each killed (the fallback reverted or without the label, fix-r1's check put back,
    a test of any object taken as the guard, calls looked for by their object after esbuild, an unnamed receiver let
    through, the review's mutant in `dom.js`, a confirmation without a label); the review's mutant still passes the
    test file of 480de3f. Chromium (fresh `deploy:production` build served with its CSP, API mocked, 320 px): the
    batch's "Cancel the rest" and an AI image's Delete with `showModal` removed and with `<dialog>` as an unknown
    element (the browser's confirm ends "OK: Cancel the rest." / "OK: Delete."; OK sends the cancel or the DELETE,
    Cancel sends nothing; no element left), and the dialog as before with `showModal`. (That last line is gone again
    since the final round, W2.)
  - Seen, not changed: on a running batch at 320 px, "Download the PDFs made so far (.zip)" is wider than the screen
    (45 px of sideways scrolling; `.btn` does not wrap), there since cce33b0 and in production. A fix needs a stylesheet
    change or shorter words, neither of which this round may make.

- **2026-12-05: The review of 4c7fc4f and 37d0722 (fix-r1): no balance while the paid request runs, the dashboard's
  confirmations on Safari before 15.4, Enter in the QR Link field on Safari 15 (branch `header-topup`; not deployed; no
  server code, no stylesheet and no new sentence).**
  - **No balance while the paid request itself runs (R1-PAID-1).** Round 2 dropped the balance only once a lookup
    started. With free previews and a preview on screen, "Get the cover", "Make it now" or "Get the code" whose answer
    was held up (a stalled mobile connection; the paid request has no time limit) kept "You have 5 credits for AI
    images." beside the locked paid button while the server had already charged it (4 left). Now `balanceKnown` turns
    false the moment the request is sent (right after the record is written), and the preview's line on screen keeps
    "1 credit is used once the full cover is made. Opening or downloading it is free." (on the QR page "1 credit is used
    once the PNG and SVG are made, for both together. Downloading them is free.") without the balance. No account read
    while the lock holds; a clear answer gives the balance back from its `usage`, a refusal (nothing charged) by the
    account read once the lock is released, a lost answer by the read once its lookup ends. Redrawing the line no longer
    sets "Get the cover" / "Get the code" back to its label while the lock holds it, so the tapped button keeps saying
    "Making the cover…" / "Making the code…". Production's note is left as it is during the request: it states a balance
    only when the account cannot pay, and then the server charges nothing.
  - **The dashboard's confirmations on iOS and Safari 15.0 to 15.3 (R1-PAID-2, R1-PAGE-2, there since before this
    branch).** `confirmDialog` (`dashboard/dom.js`) called `dialog.showModal()` with no guard; Safari has
    `HTMLDialogElement` only from 15.4, so every confirmation threw there and nothing went ahead: Delete on an AI image
    or a preset, "Switch to …", Whop's "Upgrade to Pro?", the template, font, key, site and batch actions, and "Leave
    without saving?". Where `showModal` is missing, the browser's own confirm now asks the same title and body (OK goes
    ahead, Cancel does not; fix-r2 added a last line saying what OK does, R2-FIX-1, which the final round drops again
    on the owner's decision, W2), and the `<dialog>` is not put in the page. The Safari 15 test lists `showModal`
    (allowed only after a `typeof … !== 'function'` test in the same script; since fix-r2, only a test that keeps that
    call from running, R2-FIX-2), `crypto.randomUUID`,
    `BroadcastChannel`, `requestSubmit`, `AbortSignal.timeout` and `.any`, `Array.prototype.with`, `CompressionStream`
    and `URL.canParse`; it checks the built-ins it lists, not every one. The round-2 entry's "no known exception" is
    narrowed to match.
  - **Enter or Go in the QR Link field on Safari 15 (R1-PAGE-1).** WebKit before 16.0 (Safari 15, all of iOS 15) skips
    a disabled submit button and sends a form that has exactly one text field when Enter or Go is pressed in it. The
    QR paid form has one (the Link), so the prelock of 37d0722 did not hold there: before the module ran, Go sent the
    native GET to a new history entry without the record, whose page offered the paid button while the first request
    could still run. The Link field is now printed `disabled` too (both builds) and enabled in `start` right after the
    form's submit is stopped; switched off, it is disabled with the rest of the paid form. The cover (3 text fields),
    report (2) and bulk (4) forms are not affected. The 37d0722 entry's sentence on implicit submission now names
    Safari 15 as the exception. WebKit's rule is from its source (WebKit 612 `isSuccessfulSubmitButton` and
    `submitImplicitly`), not run in Safari: check on an iPhone with iOS 15 before the deploy if one is at hand.
  - **"Send the report" when switched off (R1-PAID-3, docs only).** The 37d0722 entry (and its commit message) said
    every button stays disabled when the AI tools are switched off; "Send the report" is enabled once its handler is in
    place, whatever the switch, as before that commit. The entry now says so, and a test holds it.
  - **The bulk page's newest cover (R1-PAGE-3, test only).** No test ran `follow()` with more than one finished cover,
    so taking the oldest went unseen. A fake-dom test now follows a batch to two finished covers and expects the newer.
  - Tests: `tests/node/ai-paid-flow.test.ts` (113; 3 new: the held-up answer with a refusal and with a made image on
    both pages, "Make it now", production's note), `tests/node/page-scripts-safari15.test.ts` (8; 3 new: the check sees
    `showModal` and the other new entries and takes the guard; `confirmDialog` without `showModal` asks
    `window.confirm` and puts nothing in the page; with it, the dialog as before), `tests/node/ai-prelock.test.ts` (26;
    6 new: no form Safari 15 sends by Enter in its only text field, in every build; the check itself on the QR form as
    37d0722 printed it; the Link field enabled only once the submit is stopped, in both modes; typing and a submit
    event during a pending lookup send nothing; switched off; the bulk page's newest cover). Each fix reverted or broken
    on its own in a scratch copy fails at least one test (17 mutants); the 8 new tests that cover a fix fail on
    37d0722's page files. Chromium (fresh builds of `deploy:production` and `deploy:staging`, served with their CSP,
    API mocked, 320 px): the held-up answer on both pages (no balance from the tap on, back after a refusal, the busy
    label kept); the dashboard's Delete with `showModal` removed and with `<dialog>` as an unknown element (the
    browser's confirm with the same title and body, DELETE on OK only, no element left) and as before with it; the QR
    page reloaded during a pending request with the module held back (the Link field cannot be typed in, Enter does
    nothing), then with the module (the field works; Enter and a submission with no submitter send nothing).

- **2026-12-05: Gate B, before the page script runs: every submit button of the AI tool pages is printed disabled
  (branch `header-topup`; not deployed; no server code, no stylesheet and no new sentence).**
  - **The failure (staging, production mode).** After a reload during a pending paid request, the static "Make the
    cover" was enabled until the page module had run. A tap, or Enter in a field, sent the form natively as a GET to
    `/tools/og-image-generator?title=&…`: a new history entry with no record of the request, whose page then offered
    "Make the cover (1 credit)" while the first request could still be running. The QR page (its paid form and its
    report form) and the bulk page did the same. The CSP has no `'unsafe-inline'`, so no inline guard can run first.
  - **The fix.** On the cover, QR and bulk pages every submit button is printed `disabled`, in both modes and every
    build: "Make the cover" / "Make a free preview", "Make the QR code" / "Make a free preview", "Send the report" and
    "Make the covers". In Chromium, Firefox and Safari 16 and later, a disabled default button also stops implicit
    submission, so Enter in a field sends nothing. Safari 15 (WebKit before 16.0, all of iOS 15) does not: it sends a
    form with exactly one text field when Enter or Go is pressed in it, which the QR form was until the next entry
    printed its Link field disabled too (R1-PAGE-1).
    Each also carries `autocomplete="off"`: Firefox otherwise brings back, on a reload, the enabled state a script left
    a button in (it persists a button's dynamic disabled state), which would undo the printed `disabled` exactly on a
    reload. The scripts enable the buttons: the cover and QR form's button at the end of `start`, once the record has
    been looked for (at once without one; with one, by the lock's release when the lookup ends, so it goes straight
    from printed-disabled to "Looking for it…"); "Send the report" once its handler is in place; "Make the covers"
    once the bulk page's submit handler is (after the saved presets load). Switched off (`#ai-off`), the paid forms'
    buttons stay disabled, as before; "Send the report" is enabled once its handler is in place, whatever the switch
    (R1-PAID-3: this sentence first said all of them stayed disabled). While the script waits for `GET /api/config` and `GET /api/me`, the button now shows
    disabled instead of enabled and doing nothing.
  - **If the page module never runs** (a browser that cannot run it, a failed download, a blocked script, with
    JavaScript on): the buttons stay disabled and faded, and nothing says why (the `<noscript>` note shows only with
    JavaScript off). Before, a tap sent the form as a GET to the same page, with the typed title, link, feed address or
    report email in the address bar, the history and the server's request logs, and the page came back with the form
    empty. Neither makes an image or a paid request.
  - Tests: `tests/node/ai-prelock.test.ts` (new, 20): every submit-capable control of every form on the AI tool pages
    (wherever it stands, by form owner; hidden or not; an untyped button too) is disabled with `autocomplete="off"`
    in the builds of `deploy:production` and `deploy:staging` and with every feature on, free previews on and off;
    no form is left that Enter in its only field would send; the cover and QR buttons stay disabled while the config
    and account load, are enabled with no record, and with a pending record are never enabled until the lookup ends,
    in both modes; "Send the report" is enabled only once its handler is in place; "Make the covers" only once the
    presets have loaded and its handler is in place; all stay disabled when switched off. `tests/node/ai-site.test.ts`
    (2 assertions: the new markup). Each part reverted or broken alone in a scratch copy fails a test (21 mutants).
    Chromium (iPhone 13 profile, fresh production-mode and free-preview builds served locally with their CSP, the API
    mocked, the page module held back): load and reload with `waitUntil: 'commit'`, then taps on the button and Enter
    in the text fields (and on "Send the report" and in its fields): no navigation, no new history entry, the URL
    unchanged; once the module runs, the normal button with no record and the lookup lock with one. The same run on
    builds of 4c7fc4f navigates to `?title=&…` and offers "Make the cover (1 credit)" without the record.

- **2026-12-04: The review of c5ed42e (delta round 2): no balance while the page looks, the Free plan's rule with the
  balance, focus after a 401, the dashboard's 100 rows, Safari 15 for the link preview pages (branch `header-topup`;
  not deployed; no server code, no stylesheet and no new sentence).**
  - **No balance while the page looks (D2-PAID-1, D2-PAGE-1).** With free previews and a preview on screen, "Make it
    now" whose answer was lost looked for the cover for up to about 6 minutes while the line beside the disabled "Get
    the cover (1 credit)" kept saying "You have 5 credits for AI images.", read before the request, which the server may
    meanwhile have charged (4 left). A page opened again with `?resume=1` and its kept preview did the same. Now every
    lookup, on both pages, starts by treating the balance as not known (`balanceKnown`), and the preview's line on
    screen keeps "1 credit is used once the full cover is made. Opening or downloading it is free." without the
    balance. The account is not read while a request holds the lock (a read then could answer from before the charge);
    the read once the lookup ends (`refreshAccount`) brings the balance back, as before. Production mode has no preview
    line and is unchanged.
  - **The Free plan's rule goes with the balance (D2-PAGE-2).** While the balance was left out, "On the Free plan,
    top-up images pay for them; the monthly images do not." still followed "Opening or downloading it is free.", where
    "them" pointed to nothing. It is now left out with the balance, as production's note already did.
  - **Focus after a 401 (D2-PAGE-3, there since before this branch).** "Get the cover" or "Get the code" pressed from
    the keyboard and answered 401 is hidden, and "Sign in to get the cover" / "Sign in to get the code" takes its place;
    focus went back to the hidden button, which left it on the page itself. It now goes to the sign-in. Production's
    form button stays where it is and keeps the focus.
  - **Recent AI images reads 100 rows (D2-PAID-2).** The pages' looks read the 100 newest rows, and their problems
    ("They are listed under Recent AI images in your dashboard.", "… it is listed under Recent AI images in your
    dashboard.") send the visitor there, but the dashboard asked for no number and the server gave 50. It now asks
    `GET /api/ai/assets?limit=100` (`LOOKUP_LIMIT`, the most the server gives), in both modes. Still not covered: an
    image beyond the 100 newest rows, or pushed out of them by images made after the page's last look.
  - **Safari 15 for the link preview pages (D2-PAGE-4, there since before this branch).** `og-checker.js` had a
    lookbehind (`LONE_SURROGATE`), so it and `og-platform.js`, which imports it, failed on Safari before 16.4: the link
    preview checker and the Discord, LinkedIn, Slack, WhatsApp and X preview pages, not only the checker's own page as
    round 1 said. It now matches a pair first and a lone half after (`SURROGATES`, with the same output as the old
    expression on every string of up to 4 code units of highs, lows, a letter and a space). `ai-bulk.js` called
    `Array.prototype.at`, which Safari has only from 15.4; it now takes the last item by index. The Safari 15 test has
    no known syntax exception any more, and also fails on a call of a built-in method Safari added after 15.0 that it
    lists (`.at(`, `structuredClone`, `Object.hasOwn`, `findLast`, `toSorted` and the like), which esbuild does not
    see. The list missed `showModal`, which the dashboard's confirmations called with no guard (R1-PAGE-2, fixed on
    2026-12-05).
  - **Tests for parts of round 1 that no test held (D2-PAGE-5).** Production: a failed account read asked again after
    a definite refusal, so the note states "You have 0 credits …" (M5, M6); the QR form's button described by the
    lookup's words on a page opened again with free previews (M7); a paid answer's balance stated at once while a read
    is still on its way (M9, M10); no "See top-ups and plans" while the balance is not known (M20, M21); a read that a
    later lookup's read superseded is dropped (M3, M4).
  - Not changed: the mixed time styles of the `credits_held` alert (D2-PAGE-6, D1-PAGE-5) wait for the owner's choice
    of words.
  - Tests: `tests/node/ai-paid-flow.test.ts` (110; 7 new, 1 helper changed), `tests/node/page-scripts-safari15.test.ts`
    (5; rewritten), `tests/node/dashboard-ai-images.test.ts` (13; 1 new), `tests/node/og-checker.test.ts` (1 new).
    `fake-dom.ts`: `focus()` does nothing on an element that is hidden or inside a hidden one, and an element with the
    focus that becomes hidden loses it, as in a browser. Each fix, and each part of round 1 the review named, reverted
    on its own in a scratch copy, fails at least one test (23 mutants). Chromium at 320 px (fresh builds, mocked API,
    Playwright's clock): "Make it now" lost, found and not found; the reload with the kept preview; the line while the
    balance is not known; the 401 focus on both pages; the dashboard's 61 covers; the six link preview pages; the
    production cover lookup.

- **2026-12-04: The review of a725d25 (delta round 1): the balance after a lookup, Safari 15, "Make it now", focus,
  the batches table at 320 px (branch `header-topup`; not deployed; no server code, no stylesheet and no new
  sentence).**
  - **The balance once a lookup ends (D1-PAID-1, D1-PAGE-1, D1-PAGE-2).** After an image found in the account, the
    account read was dropped when any request started meanwhile, a free preview too, whose answer carries no account:
    the next preview's line said "You have 5 credits" with 4 left. After a lookup that found nothing, or two images,
    the page never read the account again: "Your last request made 2 covers. … 2 credits in all." stood under "You have
    5 credits" with 3 left. Now every lookup, found or not, ends with a read of the account (`refreshAccount`, not
    awaited, 15 s at most), and until it answers no sentence states the balance: the line beside "Get the cover" or
    "Get the code" leaves out "You have N credits for AI images." (and "See top-ups and plans"), and production's note
    beside the paid button leaves out its balance. The read's answer is dropped only when a paid answer set the account
    meanwhile (`setAccount`: its usage, or a 401) or a later read was asked, and is shown at once on the form's note
    and the preview's line, or when the lock is released. A read that failed is asked again the next time a balance
    is to be shown. This replaces "dropped if a new request started meanwhile" in the entry below.
  - **Safari 15 (D1-PAID-2).** `linkParts` split with a regular expression with a lookbehind, which Safari before 16.4
    (all of iOS 15) cannot parse: `ai-tools.js` and every module that imports it failed there (the cover, QR and bulk
    pages, the dashboard's AI tab), and the paid button sent the form as a plain GET. It is now a loop over the
    characters, with the same parts (checked against the old expression on 2,016 addresses). A new test runs esbuild
    on every page script for `safari15` and `ios15` and fails on any syntax they lack; `og-checker.js` (a lookbehind
    since e5a8c34, the free checker's own page) is listed there as the one known exception.
  - **"Make it now" (D1-PAGE-4).** Its outcome went to the end of the result card, below the preview, while the alert
    under the form still said "Limit reached." with the button enabled again. Now its problem replaces that alert, as
    for the form's button, and focus goes to the form's button. While the page looks, the control that was tapped is
    described by the lookup's words (`aria-describedby`), "Make it now" and the form's button with free previews too.
  - **Focus (D1-PAGE-6).** A tapped control that has the focus is no longer disabled by the lock but marked
    `aria-disabled`, which `site.css` already shows exactly as disabled: a keyboard or screen reader stays on it for
    the request and the lookup (up to about 6 minutes) instead of being left on the page itself. A tap or Enter on it
    reaches its handlers, which do nothing while the lock is held (one POST in every test and in Chromium). A tap that
    does not focus (a phone) disables it as before.
  - **The batches table at 320 px (D1-PAGE-3, there since before this branch).** "Download the ZIP" (147 px) stuck out
    9 px past the row of a finished batch. Its cell is now an action cell (`cell-action`, as the other tabs' tables
    have), which `dashboard.css` already gives the row's whole width on a narrow screen; on a wide screen nothing
    moves. The read-only table (AI paused) the same.
  - Not changed: the mixed time styles of the `credits_held` alert ("16:23 UTC … Held until Nov 30, 2026, 4:23 PM",
    D1-PAGE-5) wait for the owner's choice of words.
  - Tests: `tests/node/ai-paid-flow.test.ts` (103; 11 new, 2 changed), `tests/node/page-scripts-safari15.test.ts` (4,
    new), `tests/node/dashboard-ai-images.test.ts` (12; 2 new). `fake-dom.ts`: `document.activeElement`, and a
    control that becomes disabled loses the focus, as in a browser. Each fix, reverted on its own in a scratch copy,
    fails at least one test (14 mutants); with the page scripts of a725d25, 16 of the 119 fail. Chromium at 320 px
    (fresh builds, mocked API, Playwright's clock): the balance after a found image, two images and production; "Make
    it now" lost; focus through a lookup in both modes; the batches table at 320 and 1280 px; the QR address.

- **2026-12-04: The independent review of commit 821a2de (gate A): fixes to the lookup after a lost answer, on the
  cover and QR pages only (branch `header-topup`; not deployed; no server code, CSS or approved-wording change, two
  new sentences for the owner).**
  - **What the record covers, and what it does not (CHARGING-1, LOOKUP-1).** The record of a paid request lives in the
    history entry it was sent from, and in the entries that document moves to by a link within the page (`#report`,
    `#content`) or Back and Forward between them. So a reload of such an entry, or Back or Forward to it from another
    page, looks for the request's image before the paid button is offered. It does not cover any other entry of the tool
    page: an earlier entry reached by Back from another page, a new one opened from a link (the logo, then the tool on
    the home page; the dashboard's "Make a cover"), or another tab. Those open with the paid button while the first
    request may still be running, and with credits for two images both are made and charged (reproduced against the
    local server: top-up 5 → 3). No entry can read another's state and the record may live nowhere else (no cookie or
    web storage), so closing it needs the server to tell the page of the account's running paid requests: a separate
    proposal, like the one-use reference. The earlier entries above that say "a reload, or Back to the page" mean that
    same entry; the code comments now say so.
  - **The lookup runs by the clock (HOLD-1, LOOKUP-2).** `findMadeImage` worked out its pauses once and slept through
    each: a page whose timers stopped (a locked phone, another app, a laptop asleep) stayed locked up to about 8 minutes
    past the time it named, still saying "It can still be made until 12:06 (your time), and this page keeps looking
    until then." at 12:10. Now each look is at its time by the clock (`lookupWaits` as times), a look missed while the
    page slept is not made up, the page looks at once when shown again (`visibilitychange`, `pageshow`; at most one
    such look every 3 s), and once the end has passed it makes one last look and stops. A clock set back during the
    lookup does not make it wait longer (at most the one wait in which it was set back). Before each look the note is
    written again, so it drops the time once that has passed ("Looking in your account for a cover from your last
    request." alone, approved words).
  - **Nothing the lookup asks can hold it for good (HOLD-4).** A look with no answer within 15 s
    (`LOOK_TIMEOUT_MS`, `requestWithin`) is a failed look, so a dead connection ends at the time named plus 15 s at
    most. A found image is shown first and its record goes; the account is then read again without holding the lock
    (given up after 15 s; a late answer only updates the balance beside the button, and is dropped if a new request
    started meanwhile). Before, a `GET /api/me` with no answer kept the image off the page and the lock held, with the
    record already gone.
  - **Each look reads 100 rows (LOOKUP-5, CHARGING-2).** `GET /api/ai/assets?limit=100`, the most the server gives,
    instead of 20: twenty images of the account started after the request (another tab, the API, a bulk job, uploads)
    hid it. It is still one request per look for `RL_AI_LIST`.
  - **Two images of one request (CHARGING-3, LOOKUP-4).** When the last look sees two or more paid images with the
    request's reference (the same body delivered twice; the server does not refuse a reference it has stored), the
    page no longer says "We could not tell whether your cover was made. If it was, 1 credit was used". New words, for
    the owner's approval: "Your last request made 2 covers. Each was charged once: 2 credits in all. They are listed
    under Recent AI images in your dashboard." and "Your last request made 2 QR codes. Each was charged once, for its
    PNG and SVG together: 2 credits in all. They are listed under Recent AI images in your dashboard." The page keeps
    looking to the end first, as another may still be on its way. The opposite order (one image seen while a second
    delivery is still being made, so "charged once") is left to the one-use reference.
  - **The found line after a new request (HOLD-3).** "We looked in your account for the cover (QR code) of your last
    request: it was made and charged once" stayed over that image when the next request started, though "your last
    request" was then the new one, whose outcome was open or refused. From the tap of any new request (paid or a free
    preview) the line keeps only the image's size and how long it is kept.
  - **A cleared record does not come back (LOOKUP-6).** The references of cleared records are kept in the entry's
    state too (`ltcPaidCleared`, the newest 10), and the page listens for `popstate` from its first `get()`. A record
    cleared while the page was on `#report` no longer comes back from the entry before it once that entry opens in a
    new document and the visitor goes Back to it (a 6-minute lock, then "could not tell", for a request answered 402).
    A page loaded directly on that earlier entry still has the record (accepted).
  - **The window and the server's hold (HOLD-5).** The server's hold starts when the request arrives. The page's end is
    now the tap plus 5 minutes plus 10 s for the way there (`PAID_REQUEST_REACH_MS`), up to the whole minute: the lock
    lasts 5 min 10 s to 6 min 10 s.
  - **The problem box (LOOKUP-3).** Chosen when the problem is shown, not at the tap: the result card's alert only
    while that card is on screen. "Another preview" and "Another picture" were already in the lock from the paid tap
    (the owner's review above); a test now pins it while the POST itself runs.
  - Tests: `tests/node/ai-paid-flow.test.ts` (92; 16 new, 5 changed): the clock moved with the timers held or set
    back, the page shown again, a look and an account read that never answer, 99 newer rows, two matches, the found
    line after a lost, refused or preview request, a cleared record across documents, the window against the hold, the
    problem box, and the labels at `AI.creditsPerImage` (HOLD-7). `fake-dom.ts`: fetch honours an abort signal,
    `document.visibilityState`, and a page loaded again on an entry can keep the entries of the same document.
    `tests/ai-assets-listing.test.ts` (11; 1 new): the request's cover behind 20 later covers is in `?limit=100`. Each
    fix, reverted on its own in a scratch copy, fails at least one test (33 mutants); with the page scripts of `ec1ef33`
    40 of the 92 fail. Chromium at 320 px (fresh builds, mocked API, Playwright's clock): the two-image problem, the
    found line after a second lost request, a page shown again 10 minutes on, a silent look, and a refusal in the
    free-preview result card, with no sideways scroll.

- **2026-12-04: The owner's review of the cover and QR tools (staging f0e29ae8, commit 821a2de): the approved changes
  (branch `header-topup`; not deployed, production stays on 9a11e570 until the owner's gates are met).**
  - **Words.** The problem after a lookup that found nothing says "The cover shown on this page is from an earlier
    request." and "The QR code shown on this page is from an earlier request." (before: "shown below", not true where
    the problem stands above the image, under the form's button or "Make it now").
  - **Free previews: nothing takes the lookup off the page** (`ai-cover.js`, `ai-qr.js`). "Another preview" and
    "Another picture" (`#ai-again`) are in the page's lock: while the page looks for the image of a paid request they
    are disabled (and their listener does nothing), so the result card with the button that says "Looking for it…" and
    the words beside it stays for the whole lookup. Before, a tap hid the card and both with it (staging check e2). On
    the cover page a problem of the check that you are a person that comes while a request holds the lock is shown
    once the lock is released, as `#ai-error` then holds "Make it now" saying "Looking for it…". Both only matter with
    free previews (staging); production's paid-only pages have no result card before an image.
  - **Lookup traffic** (`src/routes/ai.ts`, `src/config.ts`, `wrangler.toml`). `GET /api/ai/assets` needs a session
    (401 without one) and lists only the caller's own rows (`owner_id`), now pinned by tests. It is limited per account
    by a new limiter, `RL_AI_LIST`: 30 requests per 60 seconds, keyed by the account id, 429 `rate_limited` with
    `Retry-After: 60` through `enforceRateLimit`. Bindings: namespace 1010 (development), 2010 (staging), 3010
    (production); the first deploy of each environment creates its namespace. A lookup makes at most 6 requests in its
    first 40 s and 3 a minute after, so one tab stays far below it. The tool pages take a 429 as a failed look: the lock
    stays and they look again on their schedule (a refused last look ends like any lookup that found nothing: the
    dashboard problem, no claim either way). The dashboard's AI tab shows its own problem box ("Limit reached. …") in
    Recent AI images. `/docs/limits` and `/docs/api` list the limiter with the AI tools only: "Per account, the list of
    AI images in the dashboard and the cover and QR tools", "30 requests per minute".
  - **Footer.** Every page of the production build, of a build with every feature and of the plain `npm run build:site`
    prints the one footer, which links to `/pricing` twice (`tests/node/header-session.test.ts`): the condition of
    hiding "Pricing" from the signed-in header below 340px. No page needed a change.
  - **Dates.** The dashboard's AI tab used "4 Dec 2026, 19:27" where every other tab says "Dec 4, 2026, 7:27 PM"
    (`dashboard/helpers.js` `formatDateTime`); it now uses that helper. The tool pages' times (`ai-tools.js`
    `localTime`: the lookup note's "It can still be made until …", a preview's "Kept until …", "Held until … (your
    time) at the latest.", the bulk page's preview) use the same style, with the date: "Dec 4, 2026, 7:27 PM" (was
    "4 Dec, 19:27"). The server's own `credits_held` message keeps its "19:27 UTC" (API words, unchanged).
  - **Long links** (`linkParts` in `ai-tools.js`). The address in "Read back by our server: the code opens …" and a
    feed's host in the AI tab's batches table get a `<wbr>` after each run of "/" or "-" (a browser breaks after a
    hyphen anyway) and before ". ? # & = _ ~ % + , ;", built as elements (never HTML), so the text and a copy of it are the address exactly. `ai-tools.css` gives code in
    the QR result's hint lines `word-break: break-all`, which breaks anywhere whatever a `<wbr>` says (Chromium at
    320 px: "menu|s"); no stylesheet was edited: `ai-qr.js` sets `word-break: normal` on that one element through the
    CSSOM, so `overflow-wrap: anywhere` of `site.css` stays the fallback for a part wider than its line.
  - Tests: `tests/node/ai-paid-flow.test.ts` (76; 10 new), `tests/node/dashboard-ai-images.test.ts` (10; 3 new),
    `tests/ai-assets-listing.test.ts` (10; 4 new), `tests/node/header-session.test.ts` (4 new),
    `tests/node/forbidden-deps.test.ts` (namespaces), `tests/node/site-features.test.ts` (the published row);
    `fake-dom.ts` elements keep an inline style. Chromium at 320 px on the built pages (mocked API): see the round's
    log.

- **2026-12-04: The cover and QR tools say when the credit is used, take one tap per request, and never show a blank
  frame; the dashboard's AI images say the credit each used (branch `header-topup`; not deployed, the wording waits for
  Ahmad's approval).** From their production test (one cover and one QR code, each charged 1 credit once): after "The
  cover is ready" the form still offered "Make the full cover (1 credit)", which makes a new cover and takes a new
  credit, "Your cover" looked blank on an iPhone although the PNG was served, and Recent AI images in the dashboard
  showed no credit and no way to the tools.
  - **Words** (`site/public/assets/js/ai-cover.js`, `ai-qr.js`; one `<p class="hint">` per page beside the button, one
    in the result): signed in, a note beside the paid button says the credit is used once the image is made (it is
    taken after the image is stored, in the batch that marks it paid) and that opening or downloading is free. The
    button reads "Make the cover (1 credit)" or "Make the code (1 credit)", and once an image is made "Make another
    (1 credit)", with the note saying each new cover or QR code uses one more credit; signed out, "Sign in to make the
    cover" or "Sign in to make the code". Every one of these labels, and the busy ones ("Making the cover…", "Making the
    code…", "Looking for it…"), fits the form card on a 320 px phone: before, "Make the PNG and SVG (1 credit)" (292 px
    in a 236 px content box) and "Drawing a new background…" pushed the fields and the note past the card and the page
    scrolled sideways (Chromium at 320 px, the self-hosted Inter). Without free previews (production) "New cover"
    is not shown: it made the same request as the form's button. With free previews the same facts stand beside "Get
    the cover", "Get the code" and "New cover"; under a QR code's downloads the note says previews stay
    free. The count is `credits_per_image` from `/api/config`, singular or plural.
  - **One lock** (`pageLock` in `ai-tools.js`): from the first tap until its request ends, every make, preview and paid
    control is disabled and the form's submit handler (Enter in a text field too) does nothing. `ai-bulk.js` is
    unchanged: its one paid start control is disabled by its own tap before any await, and no other control starts a batch.
  - **A lost answer** (`outcomeUnknown`, `newRequestRef`, `findMadeImage`): every paid POST carries a new random
    `request_ref` (32 hex characters). `POST /api/ai/covers` and `/api/ai/qr` take it out of the body (session routes
    only; `/v1/ai/*` does not take it, `src/routes/ai.ts` `takeRequestRef`), keep it in the image's meta, and
    `GET /api/ai/assets` lists it (`request_ref`, null for every other image). After no answer, an answer that is not
    ours (a 502, 503 or 504 of the network in front), `internal_error` (the one error that can follow a taken credit: a
    database error out of the charge batch) or an unreadable 2xx, the page does not offer the request again. It looks
    in `GET /api/ai/assets` (at once, five more times within 40 s, then every 20 s until the whole minute after 5
    minutes from the tap: `lookupWaits`, see the review fixes below) for the paid image of that kind with that
    `request_ref`, and shows it, "made and charged once"; else it sends the visitor to Recent AI images in the
    dashboard, without saying that nothing was charged. Meanwhile the tapped button reads "Looking for it…" and the
    note beside it "Looking in your account for a cover (a QR code) from your last request." with the time until
    which it can still be made. A bulk cover, a signed cover URL's cover, one made with an API key or from another
    tab can no longer be taken for this request's (before, any one paid image of the kind made in the window was),
    and the lookup needs no `Date` header (`wrangler dev` sends none).
  - **A reload, or Back to the page, while a paid request runs** (`pendingPaid`): before, the server still made and
    charged the image (`untilSettled`), but the page opened again with the paid button and the "before" note, so one
    more tap took a second credit; a resumed preview (`?resume=1`) was offered again for a second purchase of the same
    background. Now the page records `{ tool, ref, at, title }` in its history entry (`history.replaceState`, no URL
    change, no cookie or web storage) just before the POST, and clears it on an answer that says what happened, when
    the image is found, or once the request cannot be running any more (5 minutes, `AI.modelCreditHoldMs`). Signed in,
    a page that opens with a record runs the same lookup first, with every paid control locked, and shows the image or
    the dashboard problem; while the request may still be running a record that finds nothing stays, so the next
    reload looks again. A preview being bought leaves the tab's memory when its POST starts and comes back only on an
    answer that says nothing was made. Chromium (production's build and the free-preview build, mocked API that makes
    and charges each POST): a reload 1.5 s into the request, Back from another page, and the QR tool each gave one
    POST and showed the image found, where the previous commit gave two POSTs.
  - **Review fixes of the lookup and the words** (`ai-tools.js`, `ai-cover.js`, `ai-qr.js`, the two tool pages;
    no CSS change):
    - A link to another part of the page while a paid request runs ("Report a QR code", `#report`, in the QR result;
      the skip link, `#content`) made a new history entry with no record, so a reload offered the paid button again.
      Now the page keeps its record in memory from the POST until it is cleared (or from the record it opened with)
      and writes it into the entry that is current after each `popstate` and `hashchange`; a record it has cleared
      leaves an entry it finds it in when the page goes Back or Forward to it. The line over a found image is true
      however the page got there: "We looked in your account for the cover (the QR code) of your last request: it was
      made and charged once (1 credit…)."
    - The lookup no longer gives up after 40 s and offers the paid button while the request can still run (a
      request can run for minutes and is charged at its end, `untilSettled`): it looks every 20 s until 5 minutes
      after the tap (`PAID_REQUEST_MAX_MS`, `AI.modelCreditHoldMs`), rounded up to the minute the note names
      (`paidRequestEnd`), with every paid control locked, shows the image as soon as it is listed, and only then
      shows the dashboard problem (no longer "which can take a few minutes") and the paid button. A reload in that
      time runs the rest of the same lookup. While it looks, the words stand beside the tapped control (the form's
      note, the line beside "Get the cover"/"Get the code", or the note under "New cover") and no note says an image
      "is made"; after a lookup that found nothing the notes no longer say so
      either, and when an earlier image is still shown the problem says "The cover (QR code) shown on this page is from
      an earlier request." (the words of the owner's review of 2026-12-04; "below" was not true under the form's button).
    - Two paid images with the same `request_ref` (the same body delivered twice by the network; the server does
      not refuse a reference it has stored) are no match again, so the page never says "charged once" of either.
    - The result's paid buttons fit the result card at 320 px: "Get the cover (1 credit)", "New cover (1 credit)",
      "Get the code (1 credit)", "Sign in to get the cover", "Sign in to get the code", and in the rate-limited alert
      "Make it now (1 credit)" (before, the QR result ran past its border and the page scrolled sideways).
    - Production's cover page says "cover", not "full cover", where there is no preview (the note, the status line,
      the button's words before the script runs, the empty-title problem). An account that cannot pay for an AI
      image sees its balance beside the paid button (the same words as beside a preview's paid button). After a
      problem focus goes back to the tapped control; the problem is no longer copied into the `role=status` line
      (the `role=alert` box says it); "Get the cover"/"Get the code" and "New cover" are described by the note beside
      them; the status line says the credit used once an image is ready.
    - Tests: `tests/node/ai-paid-flow.test.ts` 66 cases (24 more; `fake-dom.ts` now has same-document fragment
      navigation, Back and Forward, and `isConnected`; each page drops the timers of the page before it, and the
      clock starts on a whole minute), and the bad `request_ref` values and `/v1/ai/covers` in
      `tests/ai-assets-listing.test.ts`. Each of the fixes above, reverted, fails at least one test, and so does each
      mutant the review listed for the gaps it found (68 mutants in all). Chromium at 320 px (fresh builds, mocked
      API, Playwright's clock): a reload after "Report a QR code" or the skip link looks first; an answer on `#report`
      then Back leaves no record; 45 s into a lost answer the button is still "Looking for it…" and a tap sends
      nothing; the lookup ends on the minute named; every result button fits and the page does not scroll sideways.
  - **The frame** (`imageFrame`): "Loading the image…" from the moment the result shows; one more try 1.5 s after an
    error (with `?retry=1`, which `/i/ai/` ignores); then, or after 20 s without an answer, a direct link to the file,
    and the same words in the page's `role=status` line, so a screen reader hears them. Previews too. No CSS change.
    Before, the image stayed hidden with nothing in the frame until it loaded, and a load error went to the alert at
    the end of the result card, below the meta tags.
  - With free previews and no Turnstile site key (a local server only), the empty box of the check stays hidden: the
    page shows the free-preview parts before the widget hides that box, not after.
  - A problem of the form's own button now shows under it (`#ai-error`), not at the end of the result card.
  - Tests: `tests/node/ai-paid-flow.test.ts` (42 cases, the built pages run in `tests/node/helpers/fake-dom.ts`, which
    now has form controls, element listeners, `#id`, and a history entry and sessionStorage that a reload keeps); with
    the previous commit's page scripts 29 of them fail, and each of 36 reverted fixes fails at least one.
    `tests/ai-assets-listing.test.ts` gains 2 (the real routes: `request_ref` kept and listed, null for an API or
    signed cover and a QR code's SVG; a malformed one is refused, `/v1` does not take it). A Chromium run at phone width
    (mocked API, no server) gave the same: one POST for two clicks, a tap and Enter.
  - **Dashboard, AI tab** (`site/public/assets/js/dashboard/ai.js` `creditLine`; no CSS change): each card in Recent AI
    images keeps its date and, for a cover or a QR code, gets a line from the row's `credits_used` and `charged_to` in
    `GET /api/ai/assets` (written in the batch that takes the credit): "1 credit used, from top-up images." or "…, from
    the plan’s monthly images." ('plan': the period's allowance); a QR code reads "1 credit used for the PNG and the
    SVG, from …" (the SVG is charged with its PNG; its own row, 0 and null, is the card's SVG link, not a card). A
    cover or QR code listed with `charged_to` null was paid in a way the listing does not tell (a ledger row written
    before the mark, or a signed cover drawn again in the plan's new mark under the charge-once rule, which took no
    credit of its own), so its card has no credit line rather than a guess. A logo or reference upload says "No credit
    used: uploads cost nothing." The same lines in the read-only mode used while AI is paused. While AI is on, "Make a
    cover" (`/tools/og-image-generator`) and "Make a QR code" (`/tools/ai-qr-code-art`) sit beside the "Recent AI
    images" heading (`ai-dash-head`, `btn btn-secondary btn-sm`), so they also stand above "No AI images yet."; the
    intro sentence keeps its links. Not in the read-only mode, where new AI images are paused. Tests:
    `tests/node/dashboard-ai-images.test.ts` (7; each of 5 reverted changes fails at least two) and
    `tests/ai-assets-listing.test.ts` (4 here, 6 with the `request_ref` cases above; the real route: the owner's case
    on Free with a top-up, a Starter plan's 'plan', a signed cover drawn again in the new mark listed with `charged_to`
    null and 0 credits, a logo with none).
    Chromium at 390 and 1280 px (production's build, mocked API): the lines as above, no horizontal scroll.

- **2026-12-04: Signed-in header and the top-up on the plan card (branch `header-topup`; not deployed, the wording waits
  for Ahmad's approval).** Their request: the homepage, `/pricing` and `/docs` should show the signed-in state when a
  valid session exists, and the plan card should show the top-up as its own row, a purchase history without card data,
  and which images are used first.
  - **Header** (`site/partials/header.html`, `site/public/assets/js/site.js`): every page stays one static, cached HTML
    for everyone. The header ships "Dashboard" and "Sign out" hidden (`data-signed-in`); `site.js` asks the new
    `GET /auth/session` (`src/routes/auth.ts`: `{ signed_in }`, `Cache-Control: no-store`, no D1 read without the
    `ltc_session` cookie, a suspended account counts as signed in, the cookie is never cleared there) and swaps them for
    "Sign in" and "Start free" (the footer's two `/login` links are hidden too, as the dashboard always did). Without
    JavaScript or without a clear answer the page stays signed out. "Sign out" is the dashboard's: `POST /auth/logout`,
    then `/`. The dashboard shows that "Sign out" at once instead of adding its own button, and keeps "Dashboard"
    hidden (it is the page itself; `site.js` leaves a signed-in link to the current page hidden too), so its header is
    Docs, Pricing, Sign out as before. On phones narrower than 340px the four signed-in items do not fit, so one rule
    in `site.css` (`max-width: 21.24rem`) hides the header's "Pricing" while "Dashboard" shows; the footer still links
    to it. The verification pages (`/v/...`, no script) keep the signed-out header (`src/batch/verify-page.ts`,
    unchanged output). No cookie and no browser storage is added. Each page view of a static page now makes one Worker
    request (`/auth/session`).
  - **Plan card** (`site/public/assets/js/dashboard/billing.js`, helpers in `dashboard/helpers.js`): one row per usable
    top-up ("Top-up: 1,000 images left, bought on Dec 4, 2026, valid until Dec 4, 2027"), a line saying which images
    pay first in words that hold for every image (PDF blocks and, on Free, AI images named), and "Top-up purchases"
    (plan payments are not listed) with one row per top-up bought (day, images, amount when held, the provider's payment reference, "Used up",
    "Expired" or "Refunded"). The old "used only after the monthly allowance" sentence, not true on Free for AI images
    nor for a PDF bigger than what is left, is gone from the dashboard (`/pricing` and `/docs/limits` still print their
    approved sentence). `GET /api/me` adds `created_at` to `topups` and a `purchases` list
    (`src/routes/dashboard.ts`); a Whop amount comes from the `ltc:whop_payment` note, so it shows for 90 days (the
    cleanup of `webhook_events`), and a Paddle top-up has none.
  - Tests: `tests/auth-session.test.ts`, `tests/node/header-session.test.ts` (the built header, and the built `site.js`
    run against a small fake document with the built pages' header and footer: the swap for true, false, a 500, a
    failed request and a back/forward-cache return, and "Sign out"), new cases in `tests/dashboard-api.test.ts` and
    `tests/node/dashboard.test.ts`; `tests/node/site.test.ts`, `tests/node/og-checker.test.ts` and
    `tests/verify-page.test.ts` follow the header.

- **2026-12-04: Sections 14 to 17 live in production, with the approvals of 2026-12-04 ("live in production").** Worker
  `linktocard-production`, version `9a11e570-5523-4449-95c7-7d22e4c23c80` at 100%, deployed at 10:33 UTC with
  `npm run deploy:production` from commit `7c09065` (a clean checkout; `check:golive` passed inside the script);
  trigger `17 * * * *`. Before it, at 10:32 UTC, production ran `a1d5479d` (option B) and section 15's read-only counts
  were 0 unpaid images and 0 paid only by their ledger row (production holds no full-size AI image), with no alarm row;
  the deploy was after 08:20 UTC (section 17). The same commit ran on staging first: version
  `1b827ff0-9c01-4f69-8d96-efcff84225f5`, `check:deploy --checkout closed` OK, the 21 live checks as expected, a free
  HTML-to-PDF render with a remote image. On `7c09065`, in a clean checkout: `npm run typecheck`; `npm test` (Workers
  113 files, 3188 passed and 1 skipped; Node 47 files, 1050 passed); `npm run smoke` (115 checks); `npm run
  check:golive` (no `FAILED` line). After it: `check:deploy --checkout open` ended `check:deploy OK
  (https://linktocard.com)`; the 21 live checks of sections 14 to 18 (the approved texts once each, "Last updated: 4
  December 2026" once on `/terms` and on `/privacy`, the top-up sentence once on `/pricing` and on `/docs/limits`, the
  old one gone) all as expected; `/api/config` identical to its copy from before the deploy. The cost alarm went
  through five rounds of two independent checkers each before this commit (entry below); the last round found no
  defect in the code, only an untested guard and wording, fixed after the deploy in tests, comments and docs only.
  The way back: `npx wrangler rollback a1d5479d-152a-4ebb-a910-f9864a3e1cad --env production -m "<why>"`, then the
  cron triggers as section 17 step 6 says.
- **2026-12-04: Ahmad's approvals of the staging results, in the same release.** Their words: "Approved: the /pricing
  and /docs/limits wording as drafted (with the "Preview row 1" exception), then full tests and a staging redeploy.
  Keep the 60-second image download limit. Privacy: no change. Alarm email: cap at one per 6 hours instead of hourly,
  and keep the hourly check and the top-5 list."
  - **Top-up sentence** (`topup.keepsPlan`, `scripts/build-site.ts`, printed on `/pricing` and `/docs/limits`): in
    builds with bulk documents the exception now ends ", apart from the "Preview row 1" check in the Bulk documents tab
    of your dashboard, which the free PDF tool makes", as approved and as the terms' Top-up line says; a PDF build
    without bulk documents prints option B's sentence. Pinned in `tests/node/topup-site.test.ts`.
  - **Cost alarm** (`src/pdf/alarm.ts`): still checked every hour and still naming the top 5 accounts, it now emails at
    most once every `PDF.budgetAlarmEveryHours` (6) hours: one `tool_usage` row `pdf-budget-alarm` lasts until the hour
    the next email may go, taken over atomically once expired. At most 4 a day per environment. The email's last line
    says so.
  - **ALARM-1 (serious, found by the review of this change, two skeptics).** A send that failed in any way removed the
    row, so after a send Resend took but answered late (the 10 s timeout) or with a 5xx, the next hourly run sent
    again under the next hour's Resend key: two emails an hour apart. A first fix (`dd3428f`) kept the row after such
    a send; two further checkers found that this loses the alert when Resend never took it and the over-budget period
    ends within the 6 hours (serious), and that a sentence on the transition from the old code assumed a deploy that
    day. A second design (`cd4a8ed`, retry under the claim's key) was checked by two more checkers, who found that a
    retry that went out without a clear answer did not start the 6 hours, and that a 409
    `concurrent_idempotent_requests` was taken for "sent" (both serious). Now each claim has its own Resend
    `Idempotency-Key` (`pdf-budget-<env>-<claim time in ms>`, the claim time kept in the row, negative while the email
    is not known to have gone out). A try without a clear answer (timeout, network error, 5xx, 409
    `concurrent_idempotent_requests`), or a Worker stopped mid-send, is retried by each next hourly run still over the
    budget under the same key until the row expires; a retry first moves the row to 6 hours past its own hour, only
    if the row still holds what that run read, so every attempt that may have gone out starts the 6 hours. Resend keeps a key 24 hours and answers 409
    `invalid_idempotent_request` to a repeated key with another payload, which marks it sent: nothing arrives twice. A
    clear refusal of a first try (a 4xx other than 409, or no `RESEND_API_KEY`) frees the row; a refused retry stays
    pending. A third pair of checkers (of `e2ae936`) found that a retry answered 409 kept the hour it took though it sent
    nothing, holding a due alert up to 5 hours past the 6 after hours under the budget (serious; the cap itself held in
    their 60-trial fuzz): a retry that clearly did not go out (409, or a clear refusal) now gives its hour back, so the
    next email waits 6 hours from the last attempt that went out or may have. A fourth pair (of `bf58dde`) found a
    race of two runs in one hour (a run that read the row while another's retry was in flight could give back that
    retry's hour; serious, needs a second run in the hour, e.g. a manual trigger): a retry now moves the row only if
    it still holds what that run read. Nits of that round: tests for the give-back guard and a first try answered 409,
    and these sentences (no "one retry an hour"; "nothing arrives twice" holds within Resend's 24 hours). `sendEmail` (`src/lib/email.ts`) returns the HTTP status of a failed answer. `tests/pdf-alarm.test.ts`
    runs these against a Resend stand-in with its idempotency keys and in-flight keys: took but answered unclearly
    (retry, 409, one email), never reached Resend (the retry sends), a retry that went out unclearly (no fresh email
    within 6 hours of it), two retriers in one hour, an in-flight 409 (first try and retry), a Worker stopped mid-send,
    refusals (422, 429, no key), a refused retry, a 409 retry after hours under the budget, a refused retry then a
    409, a first try answered 409, an earlier retry in flight across the next hour's, a run that read the row during
    another's retry of the same hour. Each of eleven mutations (a key per run, no retry, every failure freeing the row,
    no hour taken by a retry, any 409 taken for sent, an in-flight 409 taken for a refusal, no hour given back after a
    409, none after a refusal, the retry not checking what it read, the give-back not checking what it set, the
    confirm not keeping the hold) fails at least one of them. The fifth pair (of `7c09065`, the deployed commit) found
    no defect in the code (fuzz of about 16,000 runs and 4 x 120 trials of 72 hours, with 1 to 3 runs an hour and
    injected interleavings); after the deploy a test pins the `?4 < ?3` guard of the retry (a second run of the same
    hour reading the row after the first run's retry moved it), and the retry's comment, GO-LIVE.md section 10's
    optional check and the SCOPE-0-1 line below are corrected. GO-LIVE.md section 17 (the rule, per environment, the old code's rows, deploy at 08:20 UTC or
    later, the rollback), section 18 step 6 (that time) and step 8 (the top-up sentence), and section 10 (the
    optional check) are updated.
  - **Not changed:** the 60-second limit on a PDF's images, and the privacy policy.
- **2026-12-04: Integration of the four rounds prepared on 2026-12-01, review fixes, rounds 3 and 4; staging.** Round
  3 (`4556fe6`) fixed what round 2's review left open: one serious finding (a gap in the tests) and four nits. Round 4
  (`8ae7c25`) fixed the six nits of an independent review of round 3 (two lenses, two skeptics per finding; nothing
  serious). No legal text changed; no migration.
  - **SCOPE-2-1 (serious, tests only).** No test pinned the order inside the reservation batch (`src/pdf/guard.ts`
    `reserveFailedRender`: failed-render places, then the place among the renders at once, then the browser-time
    hold). New test in `tests/pdf-inflight.test.ts`: with the renders at once full and the browser time held by a
    render still running, the answer is the renders-at-once 429, and no time hold and no failed-render place is left
    behind. Moving the renders-at-once statement out of the batch, after the time hold, makes it fail.
  - **MONEY-PDF-2-1, TEXT-2-1, CT-3-1.** Round 2 had also given the free PDF tools and the dashboard's Bulk preview the
    60 s deadline on all of a PDF's images (from the start of their downloads), which nobody asked for and whose
    reason (a place presumed alive for 180 s) does not apply to them: they hold no place. `inlineRemoteAssets` again
    has no such deadline when its caller passes none (`src/pdf/assets.ts`), as in production; only `reserveAndPrint`
    passes the reservation time plus `PDF.maxAssetDownloadMs`. Test in `tests/pdf-render.test.ts` (it fails with the
    round-2 default). `/docs/pdf` scopes its sentence to `POST /v1/pdf`, bulk documents (in builds that publish them)
    and signed PDF links, pinned in `tests/node/pdf-inflight-site.test.ts` for builds with and without bulk documents.
    GO-LIVE.md section 14 lists that sentence and both new API messages (the renders-at-once 429 and the 422 timeout;
    TEXT-3-2).
  - **MONEY-AI-2-1, TEXT-3-1.** The `deleteUnpaidAiImages` docstring (`src/ai/storage.ts`) now says which `pending`
    ledger rows go (those already older than `AI.creditHoldMs` at the run that deletes the image) and what happens to
    a younger one: for a signed cover the next view makes the cover again and answers 503 (a new cover's charge takes
    over no pending row), and a view after that charges the stored cover and takes the row over; for a bulk item the
    next delivery's charge takes it over. Comment only: such a row needs a charge claimed in the 5 minutes before the
    03:17 UTC run on an image at least 7 days old.
  - **TEXT-2-2, CT-3-3, TEXT-3-3, CT-3-4.** The round-2 entry below says what counts from the reservation and what from
    the claim, and that round 2 also gave the free tools the deadline and round 3 removed it; the free-tool test's
    comment says which download trips a default deadline.
  - **Checked** on a clean checkout of `8ae7c25`: `npm run typecheck`; `npm test` (the site build, then Workers 113
    files, 3171 passed and 1 skipped; Node 47 files, 1050 passed); `npm run smoke` (115 checks); `npm run
    check:golive` (no `FAILED` line); no change to `package.json`, the lockfile or the CSS since `1d56d0b`.
  - **Staging** (GO-LIVE.md section 18, steps 2 to 5): section 15's read-only counts before the deploy, staging and
    production: 0 unpaid images and 0 paid only by their ledger row in both (neither database holds a full-size AI
    image). `npm run deploy:staging` from `8ae7c25`: version `5955d2b9-6603-4bd9-8773-517d15111b0e`, trigger
    `17 * * * *`; `check:deploy --checkout closed` OK; the live checks of sections 14 to 17 (18 sentences and counts,
    "Last updated: 4 December 2026" once on `/terms` and on `/privacy`) all as expected; a free HTML-to-PDF render with
    a remote image gave a 1-page PDF in 1.3 s. The 07:17 UTC cron run on that version ended `ok` and logged only
    `pdf budget:` (no `cleanup:`), over the budget `false`, nothing sent. (`4556fe6` was on staging first, version
    `7ed709be-9aa7-4bf0-bc7d-4c2d43d713f5`, with the same checks.)
- **2026-12-04: Integration of the four rounds prepared on 2026-12-01, review fixes, round 2 (branch `integrate-dec4`,
  prepared, not deployed).** The review of round 1 found one serious finding and three nits; each nit was reproduced
  before it was fixed. Nothing was pushed, deployed or run against a remote database or bucket; no legal text changed.
  - **MONEY-PDF-1-1 (serious).** A render's place among the renders at once is presumed alive for
    `PDF_PENDING_STALE_MS` (180 s) after its reservation, its claim and failed-render places (and its browser-time
    hold) for that long after its claim, a few D1 round trips earlier, but a render could still be running
    after that: its images had no deadline together, and images too large for a shared slot are downloaded again one
    at a time (up to 30 x 4 s), then the browser call can take 75 s. Its place then stopped counting, so a Free account
    could have more than 3 browser calls in flight. All of a PDF's images must now be downloaded within
    `PDF.maxAssetDownloadMs` (60 s, `src/config.ts`) of the reservation (`src/pdf/assets.ts`: each download stops at its
    own 4 s or at that deadline, whichever comes first, and one that ends after it fails the request; `src/pdf/service.ts`
    passes the reservation time). The 30 s to spare that `tests/pdf-inflight.test.ts` pins covers the round trips
    between the claim and the reservation and after the call. Round 2 also gave the free tools and the dashboard's Bulk
    preview this deadline, counted from the start of their downloads; round 3 (above) removed it again. Past the
    deadline the request answers 422 `image_fetch_failed` with reason `timeout` and the
    message "The images in this document did not finish downloading within 60 s together. Use faster hosts, or fewer or
    smaller images.", before the browser; its places are freed and its browser time is given back. With the 75 s of the
    browser call that leaves 45 s of the 180 s for the rest. `/docs/pdf` says so (`[[pdf.maxAssetDownloadSeconds]]`), as
    do the comment on `PDF_PENDING_STALE_MS` (`src/lib/quota.ts`, whose old figure of "about 30-50 s" for the images left
    out the one-at-a-time pass), GO-LIVE.md section 14 and the "renders at once" entry above. Tests:
    `tests/pdf-inflight.test.ts` (the sum pinned; the review's case, a render whose download ends 181 s after its
    reservation, is refused before the browser and frees its place, and a fourth request is refused; time spent before
    the downloads counts) and `tests/pdf-render.test.ts` (the one-at-a-time pass and a download still running both stop
    at the deadline). With the deadline removed, or counted from the start of the downloads, they fail.
  - **MONEY-PDF-1-2 and TEXT-1-1.** The round-1 entry below said an answer this code cannot read is `render_failed`
    "as before"; before round 1 it was 500 `internal_error`. It now says "HTTP 500 as before, now `render_failed`
    instead of `internal_error`".
  - **TEXT-1-2.** GO-LIVE.md section 17's worst case named 12 Free timeouts at once, which the limit on renders at once
    rules out for one account. It now says that at most 3 such renders run at the same time on Free and 10 on Starter
    and Pro, and keeps the 2 s as what pdf-timecap's review measured before that limit.
  - **Checked locally:** `npm run typecheck`; `npm test` (the site build, then Workers 113 files, 3169
    passed, 1 skipped, and Node 47 files, 1050 passed; 7 min 38 s, no timing test failed); `npm run smoke` (115 checks, port
    8799); `npm run check:golive` (exit 0, no `FAILED` line); `git diff 1d56d0b -- package.json package-lock.json
    site/public/assets/css` is empty. Not done: staging and production (GO-LIVE.md section 18, with Ahmad's OK for
    production).

- **2026-12-04: Integration of the four rounds prepared on 2026-12-01, review fixes, round 1 (branch `integrate-dec4`,
  prepared, not deployed).** The review of stage 2 found one serious finding and seven nits; each nit was reproduced
  before it was fixed. Nothing was pushed, deployed or run against a remote database or bucket; no legal text changed.
  - **TEXT-0-1 (serious).** "Status, stated plainly" still named only the unpaid-image change, on branch `ai-unpaid`,
    with section 15 as its procedure, and the State lines of GO-LIVE.md sections 15 and 16 named only their own
    branches. The status now has one bullet for the release (`integrate-dec4`, sections 14 to 17, one staging and one
    production deploy in the order of section 18, none alone), and the State lines of sections 15, 16 and 17 say they
    are merged on `integrate-dec4` and go out in the order of section 18, as section 14's did. Test:
    `tests/node/deploy3-golive.test.ts` (the status bullet and the four State lines; both tests fail on the README and
    GO-LIVE.md of `0e9e21e`).
  - **MONEY-PDF-0-1.** The test of the in-flight place's alive time also passed with the place counted from the claim
    time. It now calls `getPdf` with a claim a minute older than the reservation and fails with `now` passed as the
    reservation time (`tests/pdf-inflight.test.ts`).
  - **MONEY-PDF-0-2 and SCOPE-0-2.** A browser call whose answer this code cannot read (one that is not a `Response`)
    threw after the call, so the browser-time hold was given back whole and no `browser_usage` row was written.
    `src/pdf/render.ts` now reads the answer inside `printOnce`'s own handling: such an answer is a renderer failure
    (HTTP 500 as before, now `render_failed` instead of `internal_error`, with the new message "The PDF renderer
    returned an answer that could not be read. Try again; if it keeps happening, contact support."), recorded with the call's measured time, which is kept under the
    account's browser time like any other call; the failed-render places are given back and the in-flight place freed.
    So every call that reaches the browser now uses browser time, as `/docs/pdf` and `openapi.yaml` already said. Test:
    `tests/pdf-inflight.test.ts` (fails when the old throw is put back).
  - **MONEY-AI-0-1.** New in `tests/ai-unpaid-cleanup.test.ts`: the clean-up deletes a bulk item's cover between its
    next try's read and its take (the item ends done, 1 credit, one model call, one new cover, one `plan` ledger row),
    and a Free account with top-up images has its signed cover deleted between the view's read and its top-up take (one
    top-up image used, for a new cover). With the guard removed (`AI_ASSET_STORED` always true) both fail.
  - **TEXT-0-2.** GO-LIVE.md section 10 and the README's "what does bound them" now name the limit on renders at once
    (3 on Free, top-up holders included, 10 on Starter and Pro) before the 20 + 40 failed-render places, and the
    README's list of automatic limits has a "renders at once" entry.
  - **TEXT-0-3.** `openapi.yaml` named bulk documents in two browser-time sentences outside any `feature:batch` block.
    Each sentence now names `POST /v1/pdf` (and the signed links) only, and a separate sentence inside a
    `feature:batch` block adds "Bulk documents (POST /v1/batches) share this endpoint's browser time." (`POST /v1/pdf`)
    and "Bulk documents (POST /v1/batches) share the browser time of POST /v1/pdf." (`PdfRateLimited`). Test:
    `tests/node/pdf-site.test.ts` (both sentences in a build with bulk documents, no "bulk documents" in one without).
  - **TEXT-0-4.** The legal-wording, pdf-timecap and ai-unpaid entries below now say in the past tense that their keys
    were 2026-12-01 in that round and are 2026-12-04 since the integration.
  - **SCOPE-0-1.** The comment on `PDF.dailyBrowserMsBudget` (`src/config.ts`) said, in that round, that the email is
    sent at most once per UTC hour, checked hourly, not once a day; since Ahmad's decision of 2026-12-04 it says at most
    once every `PDF.budgetAlarmEveryHours` (6) hours.
  - **Checked locally:** `npm run typecheck`; `npm test` (the site build, then Workers 113 files, 3164
    passed, 1 skipped, and Node 47 files, 1050 passed; 7 min 58 s, no timing test failed); `npm run smoke` (115 checks, port
    8799); `npm run check:golive` (exit 0, no `FAILED` line); `git diff 1d56d0b -- package.json package-lock.json
    site/public/assets/css` is empty. Not done: staging and production (GO-LIVE.md section 18, with Ahmad's OK for
    production).

- **2026-12-04: Integration of the four rounds prepared on 2026-12-01, stage 2: one release of GO-LIVE.md sections 14
  to 17, its legal dates on the provisional ship day, the open review findings, and the full checks (branch
  `integrate-dec4`, prepared, not deployed).** The four rounds (`legal-wording` `c333ca4`, `ai-unpaid` `42bd8e8`,
  `pdf-timecap` `0eafef4`, `pdf-inflight` `d76d3b9`, each prepared from `1d56d0b`) are now one release: renders at once
  (section 14), the 7-day clean-up of unpaid AI images with the charge guard and drafts 20 and 21 (section 15), the
  approved wording of 2026-12-01, evening (section 16), and browser time per day with the hourly alarm and the Terms
  sentence (section 17). They ship in one staging deploy and one production deploy from the same commit, in the order
  of the new GO-LIVE.md section 18. Nothing was pushed, deployed or run against a remote database or bucket.
  - **The reservation, as the lead decided** (stage 1, entry below): the three per-account bounds are taken in one D1
    batch at the base order (after the 402, failed-render cap, brake and browser-time checks; before `RL_PDF_FREE`, the
    template and the image downloads): the failed-render places, then the place among the renders at once, then the
    browser-time hold, with the undo keyed on the last. Why: `pdf-inflight`'s move of the reservation into the
    `beforeBrowser` hook let `RL_PDF_FREE` skip every Free request that stops before the browser, made refused requests
    download their images first and removed the per-account bound on downloads at once. With the base order a
    renders-at-once 429 uses no `RL_PDF_FREE` request and downloads nothing, and the in-flight place also bounds an
    account's downloads.
  - **Legal dates.** None of the four rounds changed text that every build prints (checked block by block against
    `1d56d0b`), so `updated` stays 2026-12-01. The keys of their text are 2026-12-04, the provisional ship day: the terms'
    `updated.pdf`, `updated.batch` and `updated.ai`, the privacy policy's `updated.pdf` and `updated.ai` (2026-12-01
    before). Builds for `deploy:production` and `deploy:staging` print "Last updated: 4 December 2026" on `/terms` and
    `/privacy`, and each approved text once. Pins moved on purpose: `tests/node/legal-pages.test.ts` (`featureDates`,
    `featureDatesOf`, the "Last updated" tests, the `legalUpdated` test now raised to 2026-12-05, drafts 20 and 21, and
    the section-16 rule, which now names the suites that pin 4 December 2026), `tests/node/whop-site.test.ts`,
    `tests/node/charts-site.test.ts` and `tests/node/ai-site.test.ts` (`updated.ai`); the README's dates paragraph and
    GO-LIVE.md sections 15, 16 and 17. If production ships on a later UTC day, section 18 says what moves.
  - **Findings of `ai-unpaid`'s round-1 review.** TEXT-1-2: `/docs/ai-images` ("Batches") and `openapi.yaml`
    (`POST /v1/ai/batches`) promised that a stored cover left uncharged "is charged by the next try" with no exception
    for the clean-up; both now add "Unless a try charges it first, (our) daily clean-up deletes it after it is 7 days old
    (a batch left paused that long, for example), and it is never charged; a later try of that item then makes a new
    cover and charges it once." (the docs through `[[ai.unpaidKeepDays]]`; pinned in `tests/node/ai-site.test.ts`), and
    the comments of `src/ai/batches.ts` and `src/ai/signed-cover.ts` say the same. MONEY-1-1:
    `tests/ai-unpaid-cleanup.test.ts` now deletes every full-size AI image and AI ledger row before each test, so no
    test sees an image an earlier test left (the boundary test's younger cover turned old while the file ran). Proof: with
    a 62-second pause added after the boundary test, the old file failed 2 tests and the new one passed all 18; the pause
    was removed and the file's sha256 checked. TEXT-1-1, TEXT-1-3, SCOPE-1-1 to SCOPE-1-4 were checked at HEAD and are
    done (the "after it is 7 days old" wording, the other-plan-mark text in section 15 and the entry below, the 7 days
    plus and minus 1 minute test, the staging note on legacy paid images whose ledger row expired); section 15 now says
    "four places".
  - **Findings of `pdf-timecap`'s review (nits).** TEXT-1-1: the worst-case figures (about 30 minutes, $0.045, on Free;
    about 4 hours, $0.36, on Pro) are per UTC day; README, GO-LIVE.md sections 10 and 17 and the `src/config.ts` comments
    now say so, and that a 24-hour window across 00:00 UTC can hold up to about twice that. TEXT-1-2: GO-LIVE.md section 11
    names the PDF cost alarm as hourly, and "Not verified" names the hourly cron, with the daily jobs (the clean-up,
    including the unpaid AI image clean-up, and the Whop retries) on the 03:17 UTC run only.
  - **Left for the owner's wording** (the lead drafts it): `topup.keepsPlan` (`scripts/build-site.ts`, on `/pricing` and
    `/docs/limits`) and the privacy policy's "Failed PDF requests" line are unchanged.
  - **Checked locally (stage 2, a quiet machine):** `npm run typecheck`; `npm test` (the site build, then Workers 113
    files, 3162 passed, 1 skipped, and Node 47 files, 1048 passed; 7 min 48 s, no timing test failed); `npm run smoke`
    (115 checks, port 8799); `npm run check:golive` (exit 0, no `FAILED` line); `git diff 1d56d0b -- package.json
    package-lock.json site/public/assets/css` is empty. Not done: staging and production (GO-LIVE.md section 18, with
    Ahmad's OK for production).

- **2026-12-04: Integration of the four rounds prepared on 2026-12-01, stage 1: renders at once, browser time per day,
  unpaid AI images and the approved wording on one branch, the PDF reservation at the base order (branch
  `integrate-dec4`, not deployed; GO-LIVE.md sections 14 to 17).** The branches `legal-wording` (`c333ca4`),
  `ai-unpaid` (`42bd8e8`), `pdf-timecap` (`0eafef4`) and `pdf-inflight` (`d76d3b9`), each prepared from `1d56d0b`, are
  merged in that order with `git merge --no-ff`; their entries below say what each does. What the merge decided:
  - **One batch, at the base order.** `reserveFailedRender` (`src/pdf/guard.ts`) takes the three per-account bounds in
    one D1 batch: the failed-render places, then the place among the renders at once (`pdfc`), then the browser-time
    hold (`pdfbt`/`pdfbto`); each statement runs only when the one before it took its place, and the undo statements
    key on the hold, the last one, so a refusal at any step leaves no place, in-flight place or hold behind. The caller
    tells from the results which 429 to answer: renders at once (the `pdf-inflight` message, `Retry-After: 5`,
    `details` `{ limit, retry_after_seconds }`), browser time, or the failed-render caps. The batch runs where the
    failed-render places were always taken (`src/pdf/service.ts` `reserveAndPrint`): after the 402, failed-render cap,
    browser-time and brake checks, before `RL_PDF_FREE`, the template and the image downloads. `pdf-inflight`'s round 1
    had moved the reservation into `printAttempt`'s `beforeBrowser` hook, right before the browser call, behind a
    read-only look (`assertRenderPlaceFree`), and `RL_PDF_FREE` after it; that move is dropped: it let `RL_PDF_FREE`
    skip every Free request that stops before the browser, made refused requests download their images first, and
    removed the per-account bound on concurrent downloads. Now a renders-at-once 429 uses no `RL_PDF_FREE` request and
    downloads nothing; the in-flight place is held while the request downloads its images and builds its document, and
    freed on every way out (a template or an image that fails included, with the browser-time hold given back whole);
    it counts from the time of the reservation.
  - **Kept from both.** From `pdf-inflight`: the counter and places, its 429, `HEAD` takes no place, identical requests
    take one, a bulk row refused for renders at once goes back to the queue without using a try (`waitForPlace`,
    `releaseRow` uncounted). From `pdf-timecap`: the time settled as max(browser ms, wall ms), `HEAD`'s read-only
    check, its 429s until 00:00 UTC, a bulk row over the time budget fails uncharged, the hourly cron with the daily jobs
    on the 03:17 UTC run only, the hourly alarm.
  - **Findings closed here.** The time-refusal tests also show the in-flight place undone
    (`tests/pdf-browser-time.test.ts`, and a failed-render-cap refusal in the batch in `tests/pdf-inflight.test.ts`);
    the `/docs/pdf` limits row says that bulk rows over the renders-at-once limit wait in the queue (builds with bulk
    documents only; the row of a build without them is unchanged); a bulk row refused for renders at once is no longer
    paced by `BATCH.minRowMs` (`src/batch/consumer.ts`: nothing reached the browser); a test where a bulk row and two
    API renders hold a Free account's places and an API request and a signed link are then refused; the consumer comment
    and this README name the daily stale sweep (`BATCH.staleAfterDays`) as the other way a waiting row is failed. The
    429 still says "a render that ends frees its place"; `/docs/pdf` states the 3-minute case of a render cut off, and
    the message was left as it is.
  - **Tests changed on purpose.** `tests/pdf-inflight.test.ts`: the test that pinned round 1's position ("a render still
    downloading its images holds no place") now pins the base order (it holds its place, and a parallel request is
    refused before its own downloads, using no `RL_PDF_FREE` request); the reservation-time test reads the place's alive
    time; new: a template failure and an image failure free the place and give the time back, a failed-render-cap
    refusal in the batch leaves no in-flight place or hold, the bulk-row tests above. `tests/pdf-ledger.test.ts` G7
    picked the charge batch by its five statements, which the reservation batch now has too; it now picks the first one
    after the browser call. `tests/node/pdf-inflight-site.test.ts`: the `/docs/pdf` bullet, the limits row and the
    OpenAPI sentence on bulk documents.
  - **Mutations**, each restored byte for byte (sha256), run against `tests/pdf-inflight.test.ts` and
    `tests/pdf-browser-time.test.ts`: (a) the in-flight place taken outside the batch, on its own statement before it
    (4 tests fail); (b) the in-flight place left out of the undo statements, so a time refusal leaves it behind (3);
    (c) the in-flight place not freed when the request stops before the browser (4, the template and the image tests
    among them); (d) `RL_PDF_FREE` moved before the reservation (3).
  - **Checked locally (stage 1):** typecheck; the Workers files `tests/pdf-*.test.ts`, `tests/batch*.test.ts`,
    `tests/cleanup.test.ts`, `tests/whop-webhook.test.ts`, `tests/ai-unpaid-cleanup.test.ts`,
    `tests/pdftools-route.test.ts`, `tests/verify-*.test.ts` and `tests/quota.test.ts`; the Node files of the PDF,
    brake, legal, AI, top-up, Whop, charts and docs pages. Not run here: the full `npm test`, smoke and
    `check:golive` (stage 2), staging and production. The provisional legal dates (`updated.pdf`, `updated.batch` and
    `updated.ai` of the terms, `updated.pdf` and `updated.ai` of the privacy policy, 2026-12-01 today) are not moved
    to the ship day in this stage.
- **2026-12-01: PDF browser time per account and UTC day, and the hourly PDF cost alarm with the top accounts; the
  approved Terms sentence (prepared, not deployed; GO-LIVE.md section 17).** Ahmad's words of 2026-12-01: "4. Browser
  time: approved. Ship the interim concurrency limit now (3 renders at once on Free incl. top-up holders, 10 on paid).
  Then build the per-account daily browser-time cap with your draft limits (API/Bulk: Free 15, Starter 60, Pro 180 min;
  signed links: Free 15, paid 60) plus the hourly per-account cost alert, along with your Terms sentence. No staging
  crash test needed for now; the cap covers it either way." The concurrency limit is its own round; this is the cap
  and the alert. Nothing is deployed, pushed or migrated in this change; no migration is needed; no price, quota,
  stylesheet, template or dependency changed.
  - **The cap** (`src/pdf/guard.ts` "Browser time per day"; `PDF.maxBrowserMsPerDay` `{ free: 15, starter: 60, pro:
    180 }` minutes and `PDF.maxSignedBrowserMsPerDay` `{ free: 15, paid: 60 }` minutes in `src/config.ts`, in ms). The
    account scope is `POST /v1/pdf` and bulk rows together (`tool_usage` `pdfbt:<user>:<day>`, count = ms); the signed
    scope is the signed links of all of the owner's sites together (`pdfbto:<user>:<day>`). A Free account that holds
    top-up images has the Free values (the plan id decides, `failedRendersPerDay` alike). Every call that reaches the
    browser uses it, whatever its result: a PDF, a document failure, a provider failure, busy. `reserveFailedRender`
    takes, last in its one D1 batch, a place `<counter>:r:<id>` under the condition kept ms + (places + 1) x
    `CALL_TIMEOUT_MS` (75 s) <= limit (`TAKE_TIME_SQL`, a weighted variant of `TAKE_PLACE_SQL`), and the failed-render
    places of the same batch are undone when it is refused, so concurrent requests cannot overshoot. Once the call is
    over, `reserveAndPrint` replaces the place with the measured time, `max(X-Browser-Ms-Used, wall ms)`, as
    `browser_usage` counts it (`settleBrowserTime`, whatever the result); a render that threw before the browser (the
    Free render rate limit, the template, the images) gives it back whole; a render cut off keeps the 75 s (its place is
    never settled). An identical request that waits for another holds nothing. `preRenderChecks` reads it
    (`assertBrowserTimeAllowance`), so `HEAD` of a signed link answers the 429 and holds nothing. Refused: 429
    `rate_limited` until 00:00 UTC with `details { limit_ms, scope: account | sites, period_seconds, retry_after_seconds }`
    when kept time and cut-off renders leave less than 75 s (so up to 75 s of a day's budget never starts a render),
    otherwise a 429 of 5 s with `running` when renders still
    running hold the rest. A bulk row over it fails with that message (its Retry-After is longer than the row's retry
    budget, `retryDecision`), unrendered and uncharged. The free tools and the dashboard's Bulk preview never get there.
    The counters expire at the end of the next UTC day and go with the daily cleanup. Worst case per account per UTC
    day now (up to about twice that in a 24-hour window across 00:00 UTC), at $0.09 per browser hour: about 30 minutes
    ($0.045) on Free, top-up holders included, about 2 hours ($0.18) on Starter and about 4 hours ($0.36) on Pro, against about $129.60 before (the report after deploy 3; 60 calls in
    flight around the clock). Normal use stays far below: a PDF takes 0.23-1.2 s on staging.
  - **The alarm, hourly.** The cron is `17 * * * *` in every environment; `scheduled()` runs the cleanup and the Whop
    period-end retries only on the 03:17 UTC run (`DAILY_JOBS_UTC_HOUR` against the run's `scheduledTime`), and the PDF
    budget alarm on every run, with its budget logic unchanged. Its send key is per UTC hour (`pdf-budget-alarm:h<hour>`,
    Resend `pdf-budget-<env>-h<hour>`), so at most one email an hour, and the email lists the 5 accounts with the most
    browser time in the 24 hours, from `browser_usage` grouped by `user_id`: account id, the plans recorded with the
    renders (`free_topup` printed as "free with top-up images"), minutes and attempts, no email address.
  - **Wording.** The Terms sentence the owner approved, character for character, after "a failed render is not
    counted." in the `feature:pdf` paragraph "What a PDF counts as" (`updated.pdf` was left at 2026-12-01 in this
    round, the provisional day it ships; 2026-12-04 since the integration, GO-LIVE.md section 18). Made true to match, with every number from `src/config.ts` through tokens (`[[pdf.browserMinutesPerDay]]`,
    `[[pdf.signedBrowserMinutesPerDay]]`, `[[pdf.callTimeoutSeconds]]`): `/docs/pdf` (a "Browser time per day" bullet, its
    429 row, `HEAD`, a limits-table row), `/docs/bulk`, a "PDF browser time per day" row of the per-plan table of
    `/pricing` and `/docs/limits` (with PDFs on), `openapi.yaml` (`POST /v1/pdf`, the signed link's `HEAD`,
    `PdfRateLimited`), and the two new 429 messages. The privacy policy is unchanged: whether its "Failed PDF requests"
    line should also name the per-day browser-time totals is the owner's to decide. Review round 1: the 429 cause lists
    of the three PDF guides (n8n, Zapier, Stripe webhook) and the PDF note of `/docs/api` name the day's browser time;
    the texts say a render is refused once less than 75 s is left (not only "past it"), and that bulk documents share
    the account's time (`openapi.yaml`, the `/docs/pdf` limits row and, with bulk documents, the bullet).
  - **Tests.** New `tests/pdf-browser-time.test.ts` (26 tests: budgets per plan and scope at the exact boundary;
    12 concurrent requests with room for 4 reach the browser 4 times, with a slow D1, and the 8 refused leave no
    failed-render place; a render the batch refuses for browser time (another render running, so the read-only
    check passes) takes no failed-render place, 25 times in a row for an account, and neither the site's nor the
    account's for a signed link; the measured time replaces the
    hold; PDF, provider, crash, busy and document results all count, an unreachable binding its measured length;
    a Free provider outage stops at 14 x 60 s; a refused request holds nothing; a cut-off render keeps 75 s; the next
    UTC day and the cleanup; HEAD; the free tools; a top-up holder; a bulk row). `tests/pdf-alarm.test.ts`: hourly
    sending, the top accounts, the hourly cron running the daily jobs only at 03:17; `tests/whop-webhook.test.ts`: the
    Whop retries never on another hour; the scheduled-handler tests of the cleanup, Whop and migration lag run at 03:17;
    Node: the cron line, the docs, openapi and pricing texts with the numbers of `src/config.ts`, and the Terms swap in
    `tests/node/legal-pages.test.ts`. Mutations caught, each restored byte for byte: the browser time taken in its own
    statement after the failed-render batch (atomic, places not given back), and the failed-render places not undone
    when the time is refused (`rows.slice(0, -1)`), each fail the two refusal tests and the concurrency test (3 of 26);
    the hold never replaced by the measured time (19 of 26 fail); the daily jobs on every hourly run (the cron tests
    of the alarm and of Whop fail). The first round's mutation claim (the concurrency test alone catches the time
    taken outside the batch) held only for a non-atomic read-then-insert; review round 1 added the refusal tests.
    Suite results on this tree (review round 1): typecheck OK; Workers 111 files, 3,111 passed and 1 skipped; Node 46
    files, 1,036 passed; `npm run smoke` OK (115 checks); `check:golive` passed.

- **2026-12-01: Approved wording of 2026-12-01 (evening): the Terms name the Bulk preview as still paused, the privacy
  policy names the top-up status of PDF render records, the print sizes count the link as the code holds it (prepared,
  not deployed; GO-LIVE.md section 16).** Ahmad's words of 2026-12-01: "Approved 1–3 exactly as written: the Bulk
  preview clause in the Terms Top-up line, the privacy "Records of PDF renders" row, and the print-size wording on the
  tool page and /docs/ai-images (wording fix, no per-code size display for now). Dates move to the day it ships.
  Include them in the same staging round and send me the results before production." What changed, character for
  character as approved:
  1. `site/content/terms.md`, the Top-up line of section 6: in a build with bulk documents (feature `batch`, which needs
     `pdf`), option B's sentence ends "..., except the "Preview row 1" check in the Bulk documents tab of your
     dashboard, which the free PDF tool makes." The clause is a `<!-- feature:batch -->` block between two
     `<!-- feature:pdf -->` blocks (the sentence, then its full stop), so a build with PDFs and without bulk documents
     prints the sentence as before, and a build without PDFs prints neither. True of the code: the dashboard's Bulk
     documents tab sends its "Preview row 1" request to `POST /api/tools/pdf`, which the free brake pauses on every
     plan (`assertFreeBrowserCapacity`, `src/pdf/guard.ts`).
  2. `site/content/privacy.md`, the "Records of PDF renders" row of section 5 (`feature:pdf`): "(when, which account if
     any and its plan at the time, including whether a Free account held top-up images then, whether it worked, the
     pages and the browser time; no document content): [[pdf.browserUsageRetentionDays]] days." (90 today). True of
     the code: such a render is recorded with `browser_usage.plan` `free_topup` (`src/pdf/service.ts`).
  3. The print sizes of a QR code, on `/tools/ai-qr-code-art` ("Long links make denser codes ...") and `/docs/ai-images`
     ("It is read back before you get it."): the bands count the link as the code holds it, the normalised link
     (`parseQrUrl`, `url.href`) that the tool page shows after "the code opens" and the API answers as `encoded_url`.
     The numbers are the `ai.qrPrint*` tokens, unchanged (0.5 mm, 7 and 11.5 cm PNG, 4 and 5.8 cm SVG, 240 characters).
     No per-code size display, as decided.
  Dates: `updated.batch` of the terms and `updated.pdf` of the privacy policy are 2026-12-01, provisional: the lead
  sets them to the day it ships to production (UTC) before that deploy, with the pins in
  `tests/node/legal-pages.test.ts` and the dates paragraph above ("Today `terms.md` has ..."); if that day is later, the
  "Last updated" pins of the two pages in `tests/node/legal-pages.test.ts`, `tests/node/whop-site.test.ts` (staging,
  production, production's Paddle build) and `tests/node/charts-site.test.ts` (the privacy policy on staging and in
  production) move too (GO-LIVE.md section 16). In this round every build still printed "Last updated: 1 December 2026" on both pages; since the integration the deployed builds print 4 December 2026 (GO-LIVE.md section 18). Tests: `legal-pages.test.ts` pins the clause in the `deploy:production` and `deploy:staging` builds and
  its absence from a PDF build without bulk documents, the privacy row in both deployed builds, and keeps deploy 2's
  history checks by undoing both changes first; `topup-site.test.ts` pins the Top-up line per build; `ai-site.test.ts`
  pins the print bullet and the docs sentence with today's token values and that the bands' link is the one the code
  holds. No other legal wording changed; no number was typed into a page.
- **2026-12-01: Unpaid AI images: deleted after 7 days, and an AI charge takes a credit only while the exact image it read
  is still stored; drafts 20 and 21 as approved (prepared, not deployed).** Ahmad's words of 2026-12-01: "5. Unpaid AI
  images: approved. Delete them after 7 days, with the charge-code guard so a deleted image can never be charged, plus
  drafts 20 and 21 as written." and "Run the full suite and review as usual, deploy to staging, then send me the
  results before production." Built on branch `ai-unpaid` from `1d56d0b` (production's code since option B, Worker
  `a1d5479d-152a-4ebb-a910-f9864a3e1cad`). Nothing is deployed, pushed or migrated in this change, and no migration is
  needed (no index: the daily SELECT reads `ai_assets` once, which is negligible at today's volume). No price, quota,
  stylesheet, template or dependency changed; two limits are new, defined once: `AI.unpaidImageKeepDays` (7) in
  `src/config.ts` and `CLEANUP_LIMITS.aiUnpaidDeletesPerRun` (500) in `src/lib/cleanup.ts`. The steps to staging and
  production: GO-LIVE.md section 15.
  - **What was so.** A full-size AI cover or QR code whose charge did not complete (a D1 error after the ledger claim,
    a Worker that stopped between storing and charging, a QR SVG that failed to store) was hidden and never served,
    and kept until the account was deleted: the daily cleanup deleted only AI rows with an expiry. A cleanup without a
    guard would have raced a charge: a signed cover view that had read the row could take its credit after the row was
    deleted and answer 404 "This cover is no longer stored." (reproduced in the report after deploy 3).
  - **The clean-up** (`deleteUnpaidAiImages` in `src/ai/storage.ts`, run by `cleanAi` in `src/lib/cleanup.ts`, report
    field `aiUnpaidImages`). One bounded step deletes an account's covers and QR codes with no expiry, older than
    `AI.unpaidImageKeepDays` and still unpaid, oldest first, at most 500 a run; QR SVG files whose PNG is gone go too.
    "Unpaid" is `COALESCE(paidSql, 0) = 0` (`unpaidImageSql`): `paidSql` is NULL, not false, for a cover without
    `meta.paid_before`, so `NOT paidSql(...)` would select no cover at all. Per chunk of 90 ids, one `db.batch()`
    deletes the SVG children of parents still unpaid, the parents still unpaid (both `RETURNING r2_key`), and their
    `pending` ledger rows older than `AI.creditHoldMs` whose image is gone (so the next signed view does not spend a
    generation and answer 503). Then the R2 objects of the deleted rows only, tried twice, failed keys logged. Rows
    first on purpose: each `DELETE` checks "still unpaid" in its own statement, and a charge marks its image paid in the
    batch that takes the credit, so an image charged after the SELECT keeps its row and its object. A second run
    deletes nothing more.
  - **The guard** (`src/lib/quota.ts`). `chargeRender` with `markAsset` (AI covers, QR codes, batch covers, first views
    of signed covers) labels its ledger row with `LABEL_LEDGER_PLAN_AI_SQL` or `LABEL_LEDGER_TOPUP_AI_SQL`: the label
    statement as before plus `AI_ASSET_STORED`, the image's row with this id, this account and the R2 key the charge
    read (`render.r2Key`, which is `asset.r2_key`). Every other statement of the batch requires the labelled row, so if
    the image is gone nothing is taken, counted, recorded, released or marked; `MARK_ASSET_*` also bind the R2 key. The
    top-up batch of an AI charge ends with a read of the same row: when nothing was taken and the image is gone, the
    answer is `duplicate` (what callers treat as held elsewhere), not `quota_exceeded`, so no 402 is answered for a
    deleted image. Callers then look again: a signed view or a batch try finds no row and makes a new cover, charged
    once; a `POST` cover or QR code answers 500 "The image could not be charged. Nothing was charged; try again." (its
    own image is never 7 days old). Non-AI charges (cards, email images, charts) run their statements byte for byte as
    before and read no `ai_assets` row; PDFs have their own statements.
  - **Accepted, as the report proposed, and what it touches.** A signed cover made in the other plan mark (the plan
    changed between views) under the first mark's live charge record is stored with `meta.paid_before`, which counts
    as paid for good: the clean-up never deletes it, also after the customer deletes the first mark's cover
    (`deleteAsset` deletes the record); a later view in that mark then charges that stored cover once (as before this
    change). Only a rarer cover can become unpaid: one in the other mark stored unpaid before the first mark's charge,
    and served only while that charge record is live (no `paid_before`). When the customer deletes the first mark's
    cover, the record goes, that cover is unpaid again, and, unless a later view charges it first, the clean-up deletes
    it after it is 7 days old; a later view in that mark then makes a new one, charged once. Staging may hold covers
    paid only by a ledger row (code before `3ec32a6`): GO-LIVE.md section 15 step 2 counts them, read only, before the
    deploy; one whose ledger row has already expired and been deleted cannot be told apart from an unpaid one and is
    in the `unpaid` number (staging only, from about 2026-12-05). A remake is a new picture and passes the same gates as a first
    one (budget, caps, rate limit, output check).
  - **Wording, as approved.** Draft 20 (`site/content/privacy.md`, "Full-size AI images"): "An image that is still not
    paid for is deleted by our daily clean-up after it is 7 days old." in place of "Otherwise it is kept until your
    account is deleted." Draft 21 (`site/content/terms.md`, "AI images"), after "Any other such image is never counted
    or shown.": "An image still not counted is deleted by our daily clean-up after it is 7 days old. A later view of
    that signed cover URL, or a later try of that batch item, then makes a new cover, when one can be made at that
    time, and it is counted once, like a first view." The 7 is the new token `[[ai.unpaidKeepDays]]`
    (`scripts/ai-site-tokens.ts`, from `AI.unpaidImageKeepDays`). Both are AI text, dated `updated.ai`, which this round
    left at 2026-12-01 as provisional (it must be the production deploy day, GO-LIVE.md section 15, "The legal date");
    2026-12-04 since the integration (entry "Integration of the four prepared rounds" above, GO-LIVE.md section 18).
    `/docs/ai-images` made true in three places: "Signed cover URLs" ("A cover that is still not paid for is deleted by
    our daily clean-up after it is 7 days old, and is never charged; the next view then makes a new cover, as for a
    first view, and it is charged once."), "What counts" ("One that is still not paid for is deleted by our daily
    clean-up after it is 7 days old, with its files, and is never charged; a later view of that signed cover URL, or a
    later try of that batch item, then makes a new cover (a new picture, made under the same limits and checks as a
    first one) and charges it once.") and "What is kept" ("...; unless a later view or try charges it, our daily
    clean-up deletes it once it is 7 days old." in place of "..., so unless a later view or try charges it, it is kept
    until your account is deleted."). `openapi.yaml`, the 429s, the emails and the dashboard: unchanged.
  - **Tests.** New `tests/ai-unpaid-cleanup.test.ts` (18 tests): an unpaid QR code 8 days old goes with its PNG and SVG
    objects and its pending ledger row, one 6 days old stays; of two unpaid covers 7 days and 1 minute and 7 days less 1
    minute old, the run and the runbook's count take exactly the older; an unpaid cover without `paid_before`, a signed one and a
    QR PNG without its SVG go (and the runbook's read-only count says so first); an orphaned SVG goes, a paid PNG's SVG
    stays; paid images never go (allowance, top-up, `paid_before`, a ledger row alone, a live charge record), 400 days
    old; an image charged between the SELECT and the DELETE keeps its row and object; a young pending ledger row stays;
    501 rows take two runs (500, then 1); a signed cover deleted and viewed is made once more and charged once; the race
    (the cleanup deletes between a view's read and its take) takes no credit for the deleted cover and the view answers
    200 with a new cover charged once; a bulk cover of a finished job goes; a signed cover made in the other plan mark
    (`paid_before`) stays after the first mark's cover and its record are deleted, and the next view charges it once,
    while one served only through that record is deleted and made again, charged once; the guard takes nothing for a missing row or
    a row with another R2 key, from the allowance or a top-up, and a 402 stays a 402; a charge without `markAsset`
    prepares no statement that reads `ai_assets`; GO-LIVE.md section 15's read-only count is the cleanup's own rule
    (`unpaidImagesCountSql`, the same `unpaidImageSql` with D1's clock). `tests/node/legal-pages.test.ts`: drafts 20 and 21 once each, in
    place, with the token, and `updated.ai` 2026-12-01 in this round, 2026-12-04 since the integration (the pins of drafts 18 and 19 and the source lines of
    `AI_TERMS`/`AI_PRIVACY` moved on purpose); `tests/node/ai-site.test.ts`: the token and the three docs sentences
    (the "What is kept" pin moved on purpose), and section 15's owner words and way back. Mutations, each restored byte for byte (sha256), run against the file's first 14 tests: `NOT paidSql` for the
    COALESCE (7 tests fail), the guard removed (2), objects before rows (1), no pending-row delete (3), the `DELETE`
    without its unpaid re-check (1), a deleted image answered as 402 (2). After review round 1, against all 18: the
    cut-off bound one day later in `deleteUnpaidAiImages`, its pinned line left as it was (3 fail, the 7-day line
    among them), and `paid_before` dropped from `paidSql` (3).
  - **Checked locally:** typecheck; smoke (115 checks); `check:golive` passed with no `FAILED` line; `git diff 1d56d0b --
    package.json package-lock.json site/public/assets/css` is empty. `npm test` on the same source code (before a
    comment in `src/lib/quota.ts` and one more test): Workers 111 files, 3096 passed, 1 skipped; Node 46 files, 1036
    passed. On the tree of this commit: Node 46 files, 1036 passed (`npm run test:node`); Workers 3096 passed, 1 skipped,
    and 1 timed out, three runs in a row: `tests/ai-credit-hold.test.ts` "10 covers and 10 QR codes at once all
    succeed" (61 to 77 s against its 60 s limit), while three other suites ran on the same 4 CPUs (load about 10 to
    12). Alone it passes (27 of 27), in 40.5 s, and 51.5 s with `1d56d0b`'s `src/lib/quota.ts` under the same load: a
    slow machine, not this change. Run `npm test` again on a quiet machine before the deploy (GO-LIVE.md section 15
    step 1).
  - **Not done here:** staging and production (GO-LIVE.md section 15, with Ahmad's OK for production); a bulk delivery
    racing the clean-up is reasoned from the code (it takes the same path as a signed view: `storedPresetCover`, then a
    new cover), not run as its own test.
- **2026-12-01: PDF renders at once: at most 3 per Free account (top-up holders included) and 10 on Starter and Pro,
  across the API, bulk rows and signed links (prepared on branch `pdf-inflight`, not deployed; GO-LIVE.md section
  14).** Ahmad's words of 2026-12-01: "4. Browser time: approved. Ship the interim concurrency limit now (3 renders at
  once on Free incl. top-up holders, 10 on paid). Then build the per-account daily browser-time cap with your draft
  limits [...] plus the hourly per-account cost alert, along with your Terms sentence." This is the first part; the
  daily browser-time cap and the hourly alert are the "PDF browser time" entry above, and both go out together from
  branch `integrate-dec4` (the integration entry at the top says what the merge changed here). Nothing is deployed, pushed or migrated in this
  change; no migration is needed, no price, quota, stylesheet, template or dependency changed, and the legal pages are
  unchanged.
  - **Why.** Browser Run's own failures ('provider' and 'busy', `src/pdf/render.ts` `failureCause`) give their
    failed-render place back and count under no daily cap. The only per-account bound on browser calls in flight was
    the failed-render places: 20 for `POST /v1/pdf` and bulk rows, 40 for the signed links of all sites, 60 per account
    on any plan. At $0.09 per browser hour and 75 s per call around the clock, that is about 60 x 24 h = 1,440
    browser hours, $129.60 a day per account at most (the report after deploy 3). With this limit: about 3 x $2.16 =
    $6.48 a day on Free (top-up holders included, whom option B exempts from the free brake) and 10 x $2.16 = $21.60 on
    Starter and Pro. Whether a customer can cause such failures on purpose is still unverified.
  - **The rule.** `PDF.maxRendersInFlight` (`src/config.ts`, `{ free: 3, paid: 10 }`). A render takes a place
    `pdfc:<user id>:r:<id>` in `tool_usage` in the same D1 batch as its failed-render places, last in their chain, so a
    render holds all of its places or none and concurrent requests cannot pass the limit (`src/pdf/guard.ts`
    `reserveFailedRender`). Unlike a failed-render place it has no daily part: only places still alive count, and it
    is deleted with the failed-render places on every way out (a PDF, a document failure kept, a provider or busy
    failure given back, an error thrown before or after the call, a 402 after rendering). A render cut off before it
    ends stops holding its place after `PDF_PENDING_STALE_MS` (3 minutes), counted from the reservation: a place counts
    while it is alive at the time another render reserves, not at the time that render began. Since the integration
    (`integrate-dec4`), the reservation is where the failed-render places were always taken: after the 402, the
    failed-render cap, the browser-time and the brake checks, and before `RL_PDF_FREE`, the template and the image
    downloads, in one batch with the failed-render places and the day's browser time, in that order. So a Free request
    refused at the limit on renders at once uses none of its 10 renders a minute and downloads nothing, one refused by
    `RL_PDF_FREE` gives its places back at once, and a request that fails on its template or an image frees its place
    (and gives its browser time back whole). The place is held while the request downloads its images and builds its
    document, so the limit also bounds an account's image downloads at once. (Round 1 of this branch had moved the
    reservation right before the one `quickAction` call, behind a read-only look; the integration dropped that move,
    for the reasons in the integration entry.) Identical requests that
    wait for one render take none, `HEAD` of a signed link takes none and does not check it, and the free tools and the
    dashboard's Bulk preview (no account) are not under it.
  - **The answer.** 429 `rate_limited`, `Retry-After: 5` (the same short wait as "renders still running": a normal
    PDF takes 0.23-1.2 s, so a place usually frees within seconds, and a client that follows it tries at most 12 times
    a minute, none of which uses `RL_PDF_FREE`), `details` `{ limit, retry_after_seconds }`, message "3 PDF renders are already running for this account,
    the most that may run at once on your plan. Retry in a few seconds: a render that ends frees its place." (10 on
    Starter and Pro). Nothing is counted or charged.
  - **Bulk rows.** The consumer (`src/batch/consumer.ts` `waitForPlace`) puts a row that meets the limit back in the
    queue after the Retry-After without using one of its tries (`releaseRow` with `uncounted`: `attempts` goes back by
    one), and on the message's last delivery sends the row again as a new message, so it is never failed for it unless
    the queue cannot take it or it is still not made `BATCH.staleAfterDays` after its batch was accepted (the daily
    stale sweep fails every such row, as for any row). Since the integration, such a row is not paced by
    `BATCH.minRowMs` either: nothing reached the browser.
  - **Pages.** `/docs/pdf`: a "Renders at once" bullet under "Limits", a row of the PDF limits table, the 429 row and a
    sentence on `HEAD`; `/docs/bulk`: a bullet and its attempts row; `openapi.yaml`: `POST /v1/pdf`, the signed link,
    `PdfRateLimited` and `POST /v1/batches`. Numbers through `[[pdf.rendersInFlightFree]]`,
    `[[pdf.rendersInFlightPaid]]` and `[[pdf.rendersInFlightStaleMinutes]]`; `tests/node/pdf-inflight-site.test.ts`
    checks them and `openapi.yaml` against `src/config.ts`.
  - **Tests.** `tests/pdf-inflight.test.ts` (28): exactly 3 at once on Free with and without a top-up and 10 on
    Starter and Pro, the 429 and its Retry-After; 8 requests at once with a slow database; the limit shared by the API,
    signed links of two sites and a bulk row; places freed after each way out (an error thrown after the reservation
    included); the stale window; identical requests, `HEAD`, the free tools and refused requests take none; bulk rows
    retried without using tries, also on the last delivery; with a counting `RL_PDF_FREE`, refusals at the limit use
    none of it and a burst of 10 on Free ends with 10 PDFs; a refusal by `RL_PDF_FREE` gives the places back; a full
    account downloads no image; places counted at the time of the reservation. (The integration changed the tests that
    pinned round 1's position; see its entry.) Mutations caught and restored byte for byte: the limit off by one, the place not freed on a
    provider failure, and the place taken outside the batch (a read then an insert, or its own statement after the
    batch); in the review round, `RL_PDF_FREE` before the places, the claim's time in place of the reservation's, no
    read-only look, the place taken before the downloads, and the place not freed after a thrown error.
  - **Review round 1.** The first version applied `RL_PDF_FREE` before taking the places, so on Free every refusal at
    the limit used one of the 10 renders a minute and a client that retried as told met the per-minute limit
    (Retry-After 60) with nothing rendered; it also counted dead places against the time a request began, and refused
    requests downloaded their images first. Fixed as above. `openapi.yaml` now says under `POST /v1/pdf`, in builds
    with bulk documents, that they share the limit.

- **2026-12-01: Option B: Free accounts that hold top-up images are not paused by the free PDF brake; the approved top-up
  wording, true brake and Bulk preview texts (live since 2026-12-01: production Worker
  `a1d5479d-152a-4ebb-a910-f9864a3e1cad` from commit `90f8513`, created 18:17:55 UTC, `check:deploy OK`; staging
  `d533e53f-53bd-471c-8c60-7eb7dced5723`; GO-LIVE.md section 13 records each step).** Ahmad's words of 2026-12-01: "2. Brake: option B,
  as its own small deploy right after deploy 3. Its three wording changes (Terms line 183, the pricing page and
  /docs/limits, and the short homepage/counting-rules version) are approved as written, plus the matching 429 message,
  docs/pdf.md and OpenAPI. Run the full suite before shipping it. 3. Fix the Bulk preview wording (Starter/Pro previews do
  hit the brake) in the same B deploy." Its own deploy right after deploy 3: GO-LIVE.md section 13. Nothing is deployed,
  pushed or migrated in this change; no migration is needed. No price, quota, limit, stylesheet, template or dependency
  changed, and no new kind of data is recorded: since review round 2 (below) a Free render made while the account
  holds a usable top-up image is recorded with `browser_usage.plan` `free_topup`, which also says that the account held
  one then. The privacy policy is unchanged; whether to name the top-up there is the owner's decision (GO-LIVE.md
  section 13).
  - **The rule.** A Free account that holds at least one usable top-up image when a render is checked
    (`pdfCapacity` in `src/lib/quota.ts` returns `holdsTopup`: the largest usable top-up, `LARGEST_TOPUP_SQL`, has at
    least 1 image left; no extra query) skips the free brake in `preRenderChecks` (`src/pdf/service.ts`): its
    `POST /v1/pdf`, signed links (GET and HEAD) and bulk rows keep working while the brake is on. A holder's own browser
    time does not engage the brake for others: since review round 2 (below) this is decided when each render is made and
    recorded with it (`browser_usage.plan` `free_topup`), not when the sum is read. The holder rule is `usableTopupWhere`,
    which also builds `USABLE_TOPUP`: not refunded or revoked, at least one image left, not expired. The free tools
    (`POST /api/tools/pdf`, the dashboard's Bulk preview included, on every plan) stay braked, and their time always
    counts; Free accounts without a top-up (none, expired, used up, refunded or revoked) are braked as before; Starter
    and Pro are unchanged. The isolate's cached reading (`BRAKE_CHECK_MS`) is unchanged. The query plan uses
    `idx_browser_usage_created` for the window and `idx_topups_user (user_id, expires_at)` for the correlated check
    (since round 2 only for rows without a recorded plan).
  - **Why "at least one usable top-up image".** The proposal said "a usable block of at least 2 images" (`PDF.baseUnits`);
    the approved sentence says "while you hold top-up images", which one image makes true. The worst case is the same
    either way, because failures never take images: per holder, the failed-render caps (20 a day for the account and
    40 for its signed links, so 60 failed renders a day of about 61 s, about 1.0 browser hour, about $0.09 a day at
    $0.09 per browser hour, the same bound as Starter and Pro; they count the document's own failures only), the Free
    render rate limit (10 a minute) for its API and signed-link renders (bulk rows skip it, decision D12, and are
    bounded by `BATCH.maxRows.free`, `BATCH.maxActivePerAccount` and the same failed-render cap), and its images for
    successful PDFs. Browser Run's own failures (5xx without a timeout, 400, unreachable, busy, a body that stopped)
    count under no cap on any plan, and a holder is not braked, so the $0.09 a day does not cover them: what bounds
    them is at most 20 + 40 browser calls in flight per account at once (each render holds its place under the caps
    until its browser call ends; the places are counted per UTC day, so for at most a few minutes after 00:00 UTC,
    while calls that took their place the day before are still running, up to twice that) and, for a holder's API and
    signed renders, the Free render rate limit (10 a minute).
    Whether a customer can cause such failures on purpose is not verified (the report made after deploy 3; a separate
    open item).
  - **Wording, as approved.** The terms' Top-up line (section 6): "A top-up adds images; it does not change your plan,
    and Free-plan images keep their mark. While you hold top-up images, PDFs you make on the Free plan are not paused by
    the daily limit on free PDF rendering." The second sentence is in a `feature:pdf` block, so a build without PDFs
    prints the first alone (every deployed build has `pdf`); dated `updated` and `updated.pdf` 2026-12-01 (provisional:
    the day option B goes out, GO-LIVE.md section 13), so every build dates the terms 1 December 2026. `topup.keepsPlan`
    (pricing page, `/docs/limits`): "A top-up adds images: it is not a subscription and it does not change your plan.
    On Free, what you make with top-up images still carries the watermark, and the plan's cache time, fonts and other
    limits stay the same, except one: while you hold top-up images, your PDFs are not paused by the daily brake on free
    PDF rendering." (without PDFs, the same up to "stay the same."); `topup.keepsPlanShort` (home page, counting rules):
    "A top-up adds images: it does not change your plan, and on Free the watermark stays." "Free" comes from the plans
    with a watermark (`topUpTokens` in `scripts/build-site.ts`, which now takes the build's `pdf` switch).
  - **Texts made true to match.** The brake's 429 (`BRAKE_MESSAGE`, `src/pdf/guard.ts`), `/docs/pdf` ("Limits", the
    HEAD of a signed link and the error table), `openapi.yaml` (the signed link's HEAD and `PdfRateLimited`), and the
    dashboard's Bulk preview hint (`site/public/assets/js/dashboard/bulk.js`): the preview is made by the free PDF tool
    on every plan, so it is paused with the free tools and its time counts. No page, no runbook step and no code comment
    says any more that Starter and Pro "never engage" the brake or "are not affected" without the Bulk preview: the
    site, GO-LIVE.md section 10 (the brake and the optional staging budget check) and the comment on
    `PDF.freeBrakeBudgetMultiple` in `src/config.ts` (a comment; the number is unchanged). The PDF guides for n8n, Zapier
    and Stripe webhooks name the 429 "for a Free account that holds no top-up images, the daily brake on free PDF
    rendering" in place of "the pause of the Free plan". "Images only" and "nothing else" went where option B made them
    untrue: the dashboard's billing hint ("A top-up adds images: the mark stays."), the quota emails ("A top-up adds
    images. You stay on the Free plan, ..."), this README's top-up line ("It adds images and does not change the plan:
    ..., except one since option B: ...") and the comment on `topUps` in `src/billing/plans.ts` (a comment only; no
    price, quota or limit changes).
  - **Tests.** `tests/pdf-brake-topup.test.ts` (Workers runtime): with the brake on, a holder's `POST /v1/pdf`, signed
    GET and HEAD and bulk row pass; one with exactly 1 image passes; Free accounts with no, an expired, a used-up or a
    refunded top-up get the 429 with the new message; the free tool is braked for everyone, a holder and a Starter
    account (the Bulk preview) included; Starter and Pro render; a holder's heavy time does not engage the brake until
    its top-up is used up; and both SQL variants leave out holders' rows only (with `?2` as the expiry time). Scratch
    mutations (each restored byte for byte, checked with `cmp`) made it fail: the exemption removed, the threshold at 2
    images, the exclusion removed from either SQL variant, and `?1` in place of `?2`. `tests/node/brake-option-b.test.ts`
    pins `/docs/pdf`, `openapi.yaml`, the Bulk preview hint and the 429 in the production and staging builds, and that
    no page of either keeps what option B made untrue; `topup-site.test.ts` and `legal-pages.test.ts` pin the approved
    wording in the production and staging builds and a build without PDFs, and the dates moved
    (`legal-pages.test.ts`, `whop-site.test.ts`). On this branch: typecheck, `npm test` (Workers 3073 passed, 1
    skipped; Node 1043 passed) and smoke (115 checks) passed; `check:golive` then failed on the deploy 3 hold alone, so
    option B was to go out only on top of the commit that records deploy 3 (GO-LIVE.md section 13). It is on top of it
    now: merge `2dbbd26` brought in the deploy 3 records (deploy 3 live as `5584884f`, the hold taken out), and
    `check:golive` passes on this branch (round 2, below).
  - **Review fixes, round 1.** The Bulk preview hint named the free tools' own time as the cause of the pause, but the
    brake is one sum (the free tools plus the Free accounts that hold no top-up images), so it now says: "It is not
    stored and uses none of your images. ... While PDF rendering in the free tools is paused by the daily limit on free
    PDF rendering, the preview is paused too, on every plan, and its browser time counts toward that limit." The texts
    listed above under "Texts made true to match" that this round changed: the PDF guides, GO-LIVE.md sections 10, 11
    (the top-up question marked as decided) and 13 (step 3 drops that question from deploy 2's status item, which is
    left as it is until then), this README's top-up line and these comments: `PDF.freeBrakeBudgetMultiple`, `topUps`
    and decision D12 in `src/pdf/service.ts` (no number changed). New tests: `tests/pdf-brake-topup.test.ts`, Free
    API time alone with no free-tool time pauses a Starter and a Pro Bulk preview; `tests/node/brake-option-b.test.ts`,
    "the pause of the Free plan" on no page and none of the stale sentences in GO-LIVE.md, this README, `src/config.ts`
    or `src/billing/plans.ts`; `tests/node/pdf-site.test.ts` pins the guides' new 429 cause. Scratch mutations, each
    restored byte for byte, made them fail. Typecheck, `npm test` (Workers 3074 passed, 1 skipped; Node 1044 passed) and
    smoke (115 checks) passed; `check:golive` failed on the deploy 3 hold alone (before the merge of the deploy 3
    records).
  - **Review fixes, round 2.** The holder status is decided when a render is made, not when the sum is read. Before,
    the brake's sum left out a holder's rows only while it still held a usable top-up image, so a holder that used up
    its last image (a heavy legitimate holder is enough), or whose top-up expired or was refunded or revoked, brought
    all its browser time of the last 24 hours back into the sum at once, which could pause the free tools, every plan's
    Bulk preview and the Free accounts without top-up images for up to 24 hours. Now `preRenderChecks` returns the plan
    and the holder status it used (`RenderPlan`), they go with the render to its `browser_usage` row
    (`RenderAttempt.holdsTopup`, `browserUsagePlan` in `src/pdf/service.ts`), and a Free render of a holder is recorded
    with plan `free_topup` (`FREE_TOPUP_USAGE_PLAN`, `src/pdf/guard.ts`; not a plan id, never mapped through `PLANS`;
    the column has no constraint, so no migration). `FREE_BROWSER_MS_SQL` counts the free tools' rows, rows recorded as
    `free` (also after the account buys a top-up) and, for rows without a recorded plan, the account's plan today
    without accounts that hold a usable top-up image now (the rule from before, also all of
    `FREE_BROWSER_MS_BEFORE_0007_SQL`); `free_topup`, `starter` and `pro` rows never count. The brake's sum is the only
    reader of `browser_usage.plan` (the alarm and the cleanup do not read it, deleting an account only clears the
    rows' `user_id`, and no route shows it). Rows already recorded before this deploy say `free` for holders too and count, as under deploy 3; after a
    rollback to deploy 3, its brake leaves the `free_topup` rows out (GO-LIVE.md section 13). Nits: GO-LIVE.md section
    10 no longer says the brake covers "all free use" or that holders' PDFs "never engage it" (it says when their time
    counts), section 11 marks the timed-out prints' "all free use" as changed by option B, section 13 is updated for
    the merge and for the new plan value; this README's brake item says the API, signed-link and bulk renders of a
    paid plan never count while a paid account's Bulk preview does; `/docs/bulk` says the preview "is not stored and
    uses none of your images" (in place of "not counted"); the Bulk preview's note after a 429 now depends on the plan
    (`previewLimitNote` in `site/public/assets/js/dashboard/bulk-helpers.js`): on Starter and Pro "The preview is
    optional: you can still start the batch." as before, true for every 429 the preview can get (the free tool's
    limits and the brake do not apply to those batches); on Free it adds "On the Free plan, while you hold no top-up
    images and the daily limit on free PDF rendering is reached, its rows are paused too: such a row fails and uses none
    of your images." The $0.09 a day of the failed-render caps is no longer said to bound Browser Run's own failures:
    this README ("Cost tracking" and the option B rule) and GO-LIVE.md section 10 say what does (at most 20 + 40
    browser calls in flight per account, up to twice that for at most a few minutes after 00:00 UTC, the Free render
    rate limit for Free API and signed renders) and point to the
    report made after deploy 3 as a separate open item. The owner is "they" in this README, GO-LIVE.md, GO-LIVE-AI.md,
    GO-LIVE-PAID.md, GO-LIVE-WHOP.md, `scripts/setup-whop.md` and a comment in `integrations/zapier` (quoted words
    unchanged). Tests: `tests/pdf-brake-topup.test.ts` replaces "once its top-up is used up, the same time counts" with
    a holder's heavy time engaging the brake neither while it holds nor after its top-up is used up, expired or refunded
    (its row says `free_topup`); a Free account's time made without a top-up counting after it buys one (it is then not
    paused itself); the free tool's time counting when an anonymous visitor, a holder or a Starter account makes it;
    Starter and Pro time never counting, with a top-up and after a move to Free; and both SQL variants row by row.
    Scratch mutations, each restored byte for byte (checked with `cmp`): recording `free` for holders failed the three
    holder tests (also with the row assertion taken out, on the brake itself), the read-time rule restored in
    `FREE_BROWSER_MS_SQL` failed the after-it-buys test and the SQL test, and both together failed five.
    `tests/node/brake-option-b.test.ts` pins the plan-dependent Bulk note and the round's stale phrases;
    `tests/node/pdf-site.test.ts` and `tests/node/production-docs-claims.test.ts` pin the new SQL and the `/docs/bulk`
    sentence. Typecheck, `npm test` (Workers 3079 passed, 1 skipped; Node 1032 passed), smoke (115 checks) and
    `check:golive` passed, the last with no `FAILED` line now that the deploy 3 hold is out.
  - **Review of round 2, fixes, round 1 (nits only).** `tests/pdf-brake-topup.test.ts` now checks that a holder's
    signed-link render and bulk row are recorded with plan `free_topup`, not only its `POST /v1/pdf` renders; recording
    a holder's batch or signed renders as `free` (scratch mutations, restored byte for byte) passed the whole suite
    before and now fails it. The lead paragraph of this entry no longer says "nothing new is recorded": it says what
    GO-LIVE.md section 13 says. The `usableTopupWhere` comment in `src/lib/quota.ts` says the rule is applied when each
    render is checked and, in the brake's sum, to rows without a recorded plan (not to `free` or `free_topup` rows). `previewLimitNote` in
    `bulk-helpers.js` moved above `previewRequest`'s doc comment, so each function has its own. GO-LIVE.md section 10
    and this README add to "at most 20 + 40 browser calls in flight" per account that for at most a few minutes after
    00:00 UTC it is up to twice that (the failed-render places are counted per UTC day). `tests/node/brake-option-b.test.ts`
    pins these: the two stale phrases, the 00:00 UTC note after each of these in-flight bounds, and no doc
    comment directly followed by another in `bulk-helpers.js`; putting back each file's old text made it fail. Run on
    that commit (`8678087`, in a clean copy, by the review that followed): typecheck, `npm test` (Workers 3079 passed,
    1 skipped; Node 1034 passed: the two new tests above) and `check:golive` (no `FAILED` line) passed.
  - **Review of round 2, fixes, round 2.** `/docs/pdf` ("Limits") counted "the PDFs made on the Free plan by accounts
    that hold no top-up images", which since round 2 is no longer exactly true: whether a PDF counts is decided when it
    is made, so a PDF made while the account held none keeps counting after it buys a top-up, and a holder's PDFs do
    not come back into the sum when its top-up ends. It now says "the PDFs made on the Free plan while their accounts
    held no top-up images"; the brake's 429 (`BRAKE_MESSAGE`) and the `openapi.yaml` 429 say the same instead of
    "together they used" and "while they used" (the words on who is paused are unchanged), and GO-LIVE.md section 13
    quotes the new `/docs/pdf` words. The Bulk preview's note after a 429 goes by `/api/me` `usage.plan`, the plan in
    force, not `user.plan`: on the first load after a scheduled cancellation took effect without the provider's final
    event, `user.plan` still says Starter or Pro while the brake and the batch already treat the account as Free. This
    README and GO-LIVE.md sections 10 and 13 say that a holder's status is checked once per request, before it renders
    or waits. Tests: `tests/pdf-brake-topup.test.ts` renders a paid PDF again after its stored object is deleted
    (`renderPaidAgain`) for a holder (`free_topup` twice) and for a Free account without a top-up (`free` twice);
    `tests/dashboard-api.test.ts` checks `user.plan` and `usage.plan` on that first load and the next;
    `tests/node/brake-option-b.test.ts` and `tests/node/pdf-site.test.ts` pin the new sentences and refuse the old
    ones. Scratch mutations, each restored byte for byte (checked with `cmp`): recording `holdsTopup: false` in
    `renderPaidAgainLocked` (it passed the whole suite before) fails the new holder test, and putting back the old
    `/docs/pdf`, `BRAKE_MESSAGE`, `openapi.yaml`, `bulk.js`, GO-LIVE.md or README text fails the Node pins. Typecheck,
    `npm test` (Workers 3082 passed, 1 skipped; Node 1034 passed), smoke (115 checks) and `check:golive` (no `FAILED`
    line) passed.
- **2026-12-01: Tool rollout, deploy 3: the AI image tools are live in production (Worker
  `5584884f-60cf-4910-99d3-51617b908a95`); the deploy 3 hold is taken out, the wrangler-read checks stay.** Ahmad's
  words of 2026-12-01: "QR scan result: all codes worked on both iPhone and Android, including code 4 (the link ended
  in last=END-OF-LINK-7Q4Z) on the printed A4 page 1 at 7 cm, and all four on-screen PNGs. Deploy 3 is approved for
  production, built from the recorded commit, with the hub homepage and the legal changes, and the AI pages' date set to
  the deploy day. Set the migration variable and apply 0009_ai.sql once. Rollback target is 269d8f7f. Print-size line:
  ship it with the 0.5 mm numbers per your rule. After deploy 3 is verified live, ship option B (the brake) as its own
  deploy."
  - **The deploy, as GO-LIVE.md section 12 ran it (all UTC).** Step 1 (c): the read-only account list returned two
    rows, not one, both Ahmad's own accounts (one Free, created 2026-11-23; one Pro, created 2026-11-30; neither with a
    render, an AI image, a top-up or a billing customer); their rule "Skip the account-holder email if the only
    production account is mine" held in substance, so no email went out, and no address is written here. Step 2: the
    deploy day was 2026-12-01, so the legal date changed nothing; on commit `e71cec5` in a clean checkout typecheck,
    `npm test` (Workers 109 files, 3061 passed, 1 skipped; Node 45 files, 1036 passed) and smoke (115 checks) passed,
    and `check:golive` failed on the deploy 3 hold alone. Step 3: staging version
    `86da1772-ad9d-4b1c-85c5-ccff849c503c`, `check:deploy --checkout closed` OK. Step 4 (11:31): `migrations list`
    showed exactly `0009_ai.sql`; D1 time-travel bookmark before the migration
    `00000034-00000000-00005134-9088580a311f05c67cd6989dbf76a52e`. Step 5 (11:31:24): `0009_ai.sql` applied (13
    commands), then "No migrations to apply". Steps 6 and 7: `npm run deploy:production` with both `DEPLOY3_...`
    variables in that shell only, then unset; production version `5584884f-60cf-4910-99d3-51617b908a95` at 100%,
    created 11:31:50. Step 8: `check:deploy --checkout open`: 36 ok, 0 failed (the API key and signed URL checks
    skipped, no key set), `check:deploy OK (https://linktocard.com)`. Step 9, read only: the four AI pages answer 200,
    none `noindex`, all in `sitemap.xml`; `/api/config` `ai` is `{enabled: true, turnstile_site_key: null,
    free_previews: false}`; a free cover preview answers 503 `not_configured` (`turnstile_not_configured`);
    `POST /v1/ai/covers` with `Bearer ltc_invalid` answers 401 `invalid_api_key`, `/v1/ai/usage` 404; `/terms` has
    section 4b (draft 9) and draft 17b's corrected sentence, `/privacy` draft 8 and the playground line, both "Last
    updated: 1 December 2026"; the home page's `og:image` and `twitter:image` are `og-home.png` (200, 1200 x 630, the
    repository's file byte for byte), `/tools/share-card-builder` keeps `og.png`; the print-size line is live.
    Production's AI tables after the deploy: 0 rows each. Ahmad's own paid test (one cover and one QR code with
    credits, the QR code scanned with two phones) is still theirs to do; their sign-in account is on Pro, so it needs no
    top-up first. The way back is deploy 2, `269d8f7f-bf0f-4d7c-9376-6b996659b5ea` (GO-LIVE.md section 12 step 10).
  - **The hold taken out, as "After the deploy" lists.** `deploy:production` no longer starts with
    `tsx scripts/deploy3-guard.ts && `: it runs `npm run check:golive`, then the build and `wrangler deploy`, and needs
    no `DEPLOY3_...` variable. `checkGoLive` (`scripts/build-site.ts`) no longer calls `goLiveDeploy3Problems`;
    `goLiveDeploy3Problems` and `DEPLOY3_HOLD_HELP` are gone, and so is the hold's code in
    `scripts/deploy3-guard.ts` (`deploy3Problems`, `deploy3Headline`, `deploy3Part`, `productionSiteFeatures`, the
    variables' names and the command-line part); the file keeps its name and its readers. The tests of the hold went
    whole (10 in `tests/node/deploy3-guard.test.ts`, which keeps 5, and 6 in `tests/node/deploy3-golive.test.ts`; there the test of the worktree commands for deploy 2's copy, whose runbook is history now, became one that pins that history and step 10's plain soft off); the tests that
    ran `check:golive` with both variables (`tests/node/site.test.ts`, `tests/node/site-features.test.ts`,
    `tests/node/home-tools.test.ts`) run it with none. Kept, with their tests: `goLiveWranglerReadProblems`
    (`unreadVarProblems`, `wranglerVarProblems`), `wranglerConfigFileProblems`, `goLiveTurnstileProblems`, the budget
    test (`budgetProblems`) and the check that each test of these files goes or stays whole, without the hold's names.
    `npm run check:golive` now passes with no `DEPLOY3_...` variable, and still refuses, each tried with a scratch edit
    put back byte for byte: a quoted key with an escape under `[env.production.vars]`, a `wrangler.json` next to
    `wrangler.toml`, and a Turnstile test site key under `[env.production.vars]`.
  - **Records.** README.md (this entry, "Status, stated plainly"), GO-LIVE.md (section 12: state, each step's result,
    step 1 (c) as it happened, step 9's paid test still to do on Ahmad's Pro account, "Another production deploy before
    deploy 3" as history, step 10's soft off with a plain `npm run deploy:production`, "After the deploy" as done;
    sections 4, 6, 9b and 11), GO-LIVE-AI.md (status, "Fast off"), GO-LIVE-PAID.md and GO-LIVE-WHOP.md say deploy 3 is
    live and a later production deploy is a plain `npm run deploy:production`, whose rollback target is
    `5584884f-60cf-4910-99d3-51617b908a95`. No page of the site, no legal text, price, quota, limit, `wrangler.toml`,
    migration or `src/` file changed. Checked on this commit: typecheck; `npm test` (Workers 109 files, 3061 passed, 1 skipped; Node 45 files, 1020 passed: the 16 tests of the hold are gone); smoke (115 checks); `check:golive` exit 0 with no `DEPLOY3_...` variable.
  - **Next, separate:** option B (the top-up exemption from the free brake) is being built as its own deploy; it is not
    part of this commit.

- **2026-12-01: Last changes before deploy 3: privacy line 198 and draft 17b as approved, the home page's own social
  image, the print-size line at 0.5 mm (prepared, not deployed).** Ahmad's words of 2026-12-01: "Approved: privacy
  line 198 → "playground of the share card builder", and the corrected 17b grammar ("…also counts"). Homepage social
  image: make a new hub image in the same style as the current one (no restyling), and keep the old share-card image
  on /tools/share-card-builder.", and after the phone QR scan: "QR scan result: all codes worked on both iPhone and
  Android, including code 4 (the link ended in last=END-OF-LINK-7Q4Z) on the printed A4 page 1 at 7 cm, and all four
  on-screen PNGs." and "Print-size line: ship it with the 0.5 mm numbers per your rule." Nothing is deployed, pushed
  or migrated in this change. No price, quota, limit, stylesheet or dependency changed.
  - **Legal text.** `site/content/privacy.md` section 5: "Previews from the playground of the share card builder:
    about one day." (it said "on the home page"); no feature's text, so the privacy policy's own `updated` is
    2026-12-01 and every build dates it 1 December 2026 (provisional like `updated.ai`: GO-LIVE.md section 12 step 2
    (a) now sets both to the deploy day). `site/content/terms.md`, draft 17b: "A request that answers with an error
    from our side after its image was counted also counts; that image is in the AI images tab too." No other legal
    wording changed. Both approvals are recorded in GO-LIVE.md section 12 step 1 (d). The date pins moved
    (`tests/node/legal-pages.test.ts`, `whop-site.test.ts`, `charts-site.test.ts`), and so did the pins of the
    playground line (`home-tools.test.ts`, `site.test.ts`).
  - **The phone QR scan passed** (GO-LIVE.md section 12 step 1 (b), GO-LIVE-AI.md "Real phones"). The deploy 3 guard is
    unchanged: `DEPLOY3_OWNER_CONFIRMED` is still set only in step 6.
  - **The home page's social image.** A page may name its own social image in its front matter
    (`image: /assets/img/<name>.png`, the `{{image}}` slot of `site/layouts/base.html`; the file must be in
    `site/public`). `site/pages/index.html` names `/assets/img/og-home.png`, the same "blog" starter card as `og.png`
    with the hub's words ("Free and paid tools for images, PDFs and automation" / "Share cards, link previews, PDF
    tools, AI images and an API."); every other page, `/tools/share-card-builder` included, keeps `og.png`.
    `scripts/render-samples.mjs` renders both (`--social <dir>` renders only these two, to compare): its render of
    both is byte for byte the committed files. `tests/node/home-tools.test.ts` checks the four builds (default,
    staging, production before and with deploy 3), the PNG's 1200x630 size and that its bytes are not `og.png`'s.
    Its words name PDF tools and AI images, so they assume a build with `pdf` and `ai` (both production builds from
    deploy 3 on); a build that leaves either out should point `index.html`'s `image:` back to `og.png` or get a card
    without those words.
  - **The print-size line.** `/tools/ai-qr-code-art` and `/docs/ai-images` say how wide to print a code so that every
    module is at least 0.5 mm: the PNG at least 7 cm wide (11.5 cm for a link longer than 240 characters), the SVG
    at least 4 cm (5.8 cm). The two new numbers are `AI.qr.printModuleMm` (0.5) and `AI.qr.printLongLinkChars` (240);
    the widths and the 105 modules of a 512-character link are computed (`qrPrintFloors` in
    `scripts/ai-site-tokens.ts`) from the new render-free `src/ai/qr-layout.ts` (the code, the ladder and the
    placement on the scan check's pixel grid, moved from `src/ai/qr.ts` with no change: the PNG and SVG bytes of
    codes of 20, 240, 241, 439 and 512 characters are the same before and after). `tests/node/ai-site.test.ts`
    checks the tokens against the code, the approved wording, and every link length from 1 to 512 at the published
    widths (a scratch mutation of the rounding made it fail).

- **2026-12-01: Homepage hub review fixes, round 2, and the deploy 3 legal round merged into this branch (staging
  only, not deployed).**
  - Homepage round 2 (`3bdf5f8`, nits BEHAVIOUR-1-1 and SEO-1-1): the forwarding of `/#playground`, `/#meta-tag`,
    `/#how-it-works` and `/#templates` keeps the query string as well as the hash (`/?ref=x#playground` becomes
    `/tools/share-card-builder?ref=x#playground`), and every `url` in the home page's ItemList is the page's canonical
    address without a fragment (the Share card builder item is `https://linktocard.com/tools/share-card-builder`); the
    tiles' links are unchanged. The final review of `3bdf5f8` confirmed no serious finding.
  - The deploy 3 legal round (branch `d3-legal-round`, `1c252ac` to `46e1f9b`, entries below) is merged without a
    rebase: drafts 16, 17, 17b, 18 and 19 approved on 2026-12-01, the provisional legal date 2026-12-01, the usage
    notice fix and its review fixes.
  - Still waiting for the owner, so not applied: the privacy policy's line on playground previews (it still says "on
    the home page"), the corrected wording of draft 17b, and a new social image for the home page.
- **2026-12-01: Homepage hub review fixes, round 1 (staging only, not deployed).** The review of `5ba6d65` raised two
  serious findings and six nits. No price, quota, limit, legal page, billing code or dependency changed.
  - **BEHAVIOUR-0-1 (the featured slot blocked production for most tools).** Only a deploy build (the feature set of
    `deploy:staging` or `deploy:production`, `isDeployBuild()` in `scripts/build-site.ts`) now stops on a
    `featuredTool` it does not list. Every other build shows `card-builder` with a note (`featuredToolFor()` in
    `scripts/tools-site.ts`). Before, the plain build stopped too, so featuring any of the 19 tools it does not list
    turned `npm test`, `npm run dev`, `npm run smoke` and `check:golive` (a step of `deploy:production`) red. An
    unknown id still stops every build.
  - **CONTENT-0-1 and SEO-0-3 (stale "home page" wording).** Three published wordings still put the playground on
    the home page. By the owner's decision of 2026-12-01 the two that describe the approved move were applied as
    drafted: `site/content/docs/limits.md` (the playground of the share card builder, with a link) and the label text of
    `RL_PLAYGROUND.scope` in `src/config.ts` ("share card builder playground", printed in the rate-limit tables of
    `/docs/limits` and `/docs/api`; the limit, window and key are unchanged). The third, `site/content/privacy.md:198`,
    is a legal page: its draft waits for the owner's approval and was not applied.
  - **SEO-0-5.** The title, h1 and description name PDFs wherever a PDF & documents tile is printed (the new
    `[[> tool-pdf-word]]` and `[[> tool-pdfs-word]]` partials), so a build with `localpdf` but not `pdf` no longer
    lists Merge PDF under a title without PDFs. The staging and production builds print the same wording as before.
  - **BEHAVIOUR-0-2.** `tool-finder.js` exports `start`, and a test runs it on the built staging grid in a small
    stand-in DOM: the "Featured" column hides while a search or chip is active, and the live region counts each tool once.
  - **CONTENT-0-2.** Code comments and test descriptions that put the playground on the home page now name the share
    card builder's page (`src/index.ts`, `src/routes/playground.ts`, `src/routes/charts.ts`, `src/cards/handlers.ts`,
    `scripts/build-site.ts`, `playground.js`, two Workers tests).
  - **SEO-0-1 and SEO-0-2** (reported, not changed). The homepage ships to production together with deploy 3, never
    before it (owner, 2026-12-01), and that build (`deploy:production`) prints the same five columns and tile width as
    staging; only production as deploy 2 left it, which will never carry the hub, would have four wider columns. At
    1366 x 768 the 10-tile Images & previews column runs below the first screen. Both follow from the spec's groups
    with `site.css` unchanged, and are in the owner's staging vs production list.
  - **Tests:** `tests/node/home-tools.test.ts`: a deploy build stops and any other build falls back (with
    `isDeployBuild()`), a copy of the project whose `site.config.json` features the Slack link preview keeps
    `build:site` and `check:golive` green while both deploy builds feature it, the PDF wording of a `localpdf` build,
    the stand-in DOM test, and the playground's place on `/docs/limits` and `/docs/api` (only `/privacy` still says
    "home page"). Scratch mutations of each fix make them fail; each file was restored byte for byte.
  Where AI was used: written and checked with AI tools (Claude Code). Ahmad reviews it on staging before anything goes
  to production.

- **2026-11-30: The home page becomes a neutral hub for every live tool** (owner's spec of 2026-11-30, approved as
  described: "Go with option 1"; staging only, not deployed; nothing goes to production without the
  owner's OK). The front page is no longer built around the original link-to-card tool.
  - **Hero.** One plain h1, "Free and paid tools for images, PDFs and automation" ("PDFs" only in a build with `pdf`),
    and the search box as before. The title is "Link To Card - Share cards, image, PDF and automation tools" (the
    owner's wording; "PDF" only with `pdf`), and the description says what the build publishes: AI images only with
    `ai`, PDFs only with `pdf`, no counts, ratings or users.
  - **Four groups.** `TOOL_CATEGORIES` in `site/tools.catalog.ts` is now Images & previews (the six link preview
    checkers, the Share card builder, Cards from links, Email images, Chart images), PDF & documents, AI images (the
    three `ai` tools, so the group and its chip print only where `ai` is on) and Automation. The chips are the four
    groups plus "All" and "Free only". The three labels stay (Free, Credits, Free + credits); there is no "Plan" label.
    Every tile has the markup and the style it had.
  - **Featured.** The first column of the grid is "Featured" (the column heading's style, no count): one tile, the
    same tile as in its own group, chosen by `featuredTool` in `site/site.config.json` (`card-builder`). The build
    stops when the value is not a tool that build lists (an unknown id, or for example an AI tool in a build without
    `ai`). `tool-finder.js` hides the column while a search or a chip is active, so results hold no duplicate; without
    JavaScript it stays. It is one more column of the existing grid (`tool-grid-5` on staging, `tool-grid-4` without
    `ai`), so no CSS changed.
  - **ItemList.** `[[> tool-itemlist]]` is a schema.org ItemList (JSON-LD) of the printed tiles in the grid's order,
    each tool once, with absolute URLs (`site.url` + the tile's href). `<`, `>` and `&` are written as `\u` escapes,
    so no value can close the element; a JSON-LD block is a data block, which the CSP's `script-src 'self'` does not
    block.
  - **`/tools/share-card-builder` (new page).** The hero and live playground, `#meta-tag`, `#how-it-works` (with its
    PDF line), `#templates` and three FAQ answers (what it is and is not, signed URLs, fonts and emoji) moved there
    unchanged, ids included; the old headline is its h1. Its title and description are the home page's from before
    the tool grid. It loads `playground.js`; the copy buttons are `site.js`. The tile, the `/tools` hub's "Card
    playground" and every other link to `/#playground` point to it. On the home page `tool-finder.js` forwards
    `/#playground`, `/#meta-tag`, `/#how-it-works` and `/#templates` there with `location.replace` (no other
    anchor).
  - **Stays on the home page:** pricing with the Whop checkout notice and `pricing.js`, "What counts as an image?",
    five FAQ answers (limits, cache, refunds, who runs it, help) and the contact band. No tool page changed its URL,
    title or description (pinned in `tests/node/fixtures/tool-pages-before-hub.json`).
  - **Tests:** `tests/node/home-tools.test.ts` (the groups, the featured slot good and bad, the ItemList, the
    forwarding, the new page, live tools only, the pinned tool pages); `site`, `site-features`, `production-site`,
    `ai-site`, `v3-site`, `coming-soon` and `preview-pages-draft` follow. `scripts/smoke.mjs` also loads
    `/tools/share-card-builder`.
  Where AI was used: written and checked with AI tools (Claude Code). Ahmad decided the change and reviews it on
  staging before anything goes to production.
- **2026-12-01: Deploy 3 legal round review fixes, round 2: the notice log line on the allowance's last image
  (prepared, not deployed).** The review of round 1 confirmed one nit, reported twice (MONEY-1-1, REGRESSION-1-1),
  fixed here. No legal page changed: drafts 16 to 19 stay word for word as approved. Nothing is deployed, pushed or
  migrated; the brake (option B), the Bulk preview wording and the print-size line are still not part of this round.
  - **The `quota_notice_claim_failed` log line** (`src/lib/quota.ts` `claimNotice`) said for both thresholds "if it
    was not, the next charge past it tries again". No allowance take goes past the allowance, so a take that reaches
    it is the allowance's last one, and top-ups never claim a notice: a failed 100% claim, or a 90% claim that fails
    on the last image, is never tried again. The line now says so in that case ("this charge used the allowance's
    last image, so no later charge tries again: if it was not claimed, it is not sent for this allowance"), and
    otherwise "if it was not, the next charge from the allowance past it tries again". `claimNotices` decides which
    from the take's `used` and allowance. Only the log text changes: charging, claiming and sending are as before.
  - **Tests** (`tests/quota-notice-claim.test.ts`): each failed-claim case pins its ending; a new case charges a Free
    account's last image with a failed 100% claim and a top-up, and shows the three top-up charges after it claim
    nothing (`notified_100` stays 0); another has a block reach 100% with only the 90% claim failing (the 100%
    notice is claimed, the 90% one is not, and the next render is `quota_exceeded`).

- **2026-12-01: Deploy 3 legal round review fixes, round 1: the notice step's lost-answer case stated, no 90% notice
  at 100%, the PDF path's 100% claim pinned, the runbooks on draft 15 and the date pins (prepared, not deployed).**
  The review of the legal round confirmed two findings about one gap (MONEY-0-1, REGRESSION-0-1) and four nits, all
  fixed here. No legal page changed: drafts 16 to 19 stay word for word as approved. Nothing is deployed, pushed or
  migrated; the brake (option B), the Bulk preview wording and the print-size line are still not part of this round.
  - **A notice claim that was written and whose answer was lost** (MONEY-0-1, REGRESSION-0-1). The status bullet, the
    entry below, the `claimNotice` comment, the log line and the header of `tests/quota-notice-claim.test.ts` said,
    without condition, that a failed claim leaves `notified_*` below the allowance so the next charge sends the
    notice. That holds only when the claim failed before it was written. When the claim's UPDATE committed and only
    its answer was lost, `notified_*` already holds the allowance and that period's notice is not sent. Each now says
    so, and the log line says "may not have been claimed; if it was not, the next charge past it tries again". No
    money changes: the image is counted once and no notice is sent twice.
  - **No 90% notice at 100%** (MONEY-0-2). When both notices were due on one take (a PDF or toolkit block that
    crosses both, or an earlier failed 90% claim) and only the 100% claim failed, the charge reported `crossed90`
    alone, and the callers sent the 90% email ("You are close to your image allowance") with the allowance used up.
    The new `claimNotices` (`src/lib/quota.ts`, used by `chargeRender` and `chargeClaimedPdf`) reports neither notice
    then. With both claims succeeding, both are reported and the callers send the 100% notice, as before.
  - **The PDF path's 100% claim** (MONEY-0-3) is now pinned: a block that reaches 100% with both claims failing is
    charged once, logs twice and writes no flag.
  - **Runbooks** (LEGAL-0-1, REGRESSION-0-3). GO-LIVE.md section 12 (its opening and step 1 (d)), the GO-LIVE-AI.md
    "Legal drafts" row and the deploy 3 summary at the top of this README said draft 15 is in the privacy policy word
    for word; draft 16 replaced its sentence on 2026-12-01, and each now says so. "The legal date" now says what the
    date pins of `tests/node/whop-site.test.ts` (the terms and the privacy policy, on staging, in production and in
    production's Paddle build) and `tests/node/charts-site.test.ts` (the privacy policy, on staging and in
    production) cover.
  - **Tests:** `tests/quota-notice-claim.test.ts` gains 5 cases (11 in all): the lost answer of the 90% claim (logged
    with "may not have been claimed", `notified_90` holds the allowance, no notice later); `chargeRender` and
    `chargePdf` with only the 100% claim failing when both are due (neither reported; both reported when both
    succeed); `chargePdf` with both claims failing on the block that reaches 100%; `GET /v1/og` with the 100% claim
    failing at 99 of 100 (200, the image, counted once, no email). `tests/ai-helpers.ts` gains `lostRunAnswerDb` (a
    statement's `run()` commits, then rejects). `tests/node/deploy3-golive.test.ts`: one pin updated (section 12's
    opening) and 2 new cases (LEGAL-0-1, REGRESSION-0-3). Scratch mutations, each restored byte for byte (sha256):
    the old log text fails the lost-answer case; `claimNotices` returning `crossed90` alone fails the 3 both-due
    cases; the PDF path's 100% claim put back to `claimFlag` fails the 2 PDF 100% cases; the three runbooks as they
    were fail the 3 runbook cases.
  - **Checked locally:** typecheck; `npm test`: Workers 3059 passed, 1 skipped (109 files), Node 1013 passed (45
    files); smoke: 114 checks; `check:golive` fails on the deploy 3 hold alone without the `DEPLOY3_*` variables (both
    lines) and with `DEPLOY3_MIGRATION` only (the owner confirmation line), and passes with both; the guard refuses
    without them.

- **2026-12-01: Deploy 3 legal round: drafts 16 to 19 approved on 2026-12-01 applied, provisional legal date
  2026-12-01, a failed usage notice step no longer fails a paid request (prepared, not deployed).**
  Ahmad's decision of 2026-12-01: "Drafts 16, 17, 17b, 18 and 19: all approved as worded in your re-checked version.
  Apply them in deploy 3 with their test pins, and set the AI pages' legal date to the deploy-3 day. Also do the code
  fix so a failed 90%/100% notice step logs and carries on instead of failing an already-paid request." Nothing is
  deployed, pushed or migrated; the brake (option B), the Bulk preview wording and the print-size line are not part
  of this round.
  - **Legal text, word for word as in the recheck of 2026-12-01 at `bd248a0`** (all inside `feature:ai` blocks, so
    only builds with `ai` print them). `site/content/privacy.md`: draft 16 in the section 2 row "Refused QR links and
    abuse reports" (the account ID is kept "if it came from a full-size QR code request, signed in or with an API
    key", and "a refused free preview keeps no account ID"), draft 18 at the end of the section 5 bullet "Full-size AI
    images" (an image whose charge could not be completed is not shown or served until it is paid for).
    `site/content/terms.md`, the "AI images" paragraph: draft 19 after its first sentence (an image whose count could
    not be completed when it was made), draft 17 after "Previews, and requests that are refused or fail, are not
    counted." (a request whose answer does not reach you continues on our side) and draft 17b after it (a request
    that answers with an error from our side after its image was counted). Nothing else in the legal pages changed.
  - **The legal date.** `updated.ai: 2026-12-01` on both pages (was 2026-11-30), the day the drafts were approved:
    provisional, as before; GO-LIVE.md section 12 step 2 (a) still sets the actual deploy day (UTC). GO-LIVE.md
    section 12 records the approval in step 1 (d) and the new provisional date in "The legal date", step 2 (a) and
    step 9. Production's and staging's terms and privacy policy now show 1 December 2026 (builds without `ai` keep
    their dates).
  - **The notice step** (`src/lib/quota.ts`). After a committed take, `chargeRender` and `chargeClaimedPdf` claim the
    90% / 100% notice (`CLAIM_NOTIFIED_90_SQL`, `CLAIM_NOTIFIED_100_SQL`). A D1 error there used to throw, so a request
    whose image was already counted, marked paid and served answered 500 (an image, a PDF, a toolkit result, an
    email image, an AI cover, QR code, signed cover or batch cover). The new `claimNotice` logs it
    (`quota_notice_claim_failed`, the threshold and the user id, no email address) and reads it as "not crossed", so
    the charge returns `charged` and the request answers with its image. If the claim failed before it was written,
    `notified_*` stays below the allowance, so the next take from the allowance past the threshold claims the notice
    and sends it, once; if it was written and only its answer was lost, `notified_*` already holds the allowance and
    that notice is not sent (the log line says "may not have been claimed"). A claim that fails on the allowance's
    last image has no next take from that allowance (top-ups do not claim), so that period's notice is not sent. When
    both notices are due on one take (a PDF or toolkit block that crosses both, or an earlier failed 90% claim) and
    the 100% claim does not succeed, `claimNotices` reports neither, so no 90% email ("You are close to your image
    allowance") goes out when the allowance is used up. The take itself is unchanged: a D1 error on the take batch
    still throws, and a lost answer after its commit still answers with an error while the image is counted (the
    case draft 17b describes). No caller relied on the claim's throw: each handled it as an unknown charge, which it
    now is not.
  - **Pins updated on purpose:** `tests/node/legal-pages.test.ts` (AI_TERMS, AI_PRIVACY, the draft 15 sentence in the
    drafts 12 to 15 list now in draft 16's wording, the `updated.ai` lines, "Last updated" with the AI text), a new
    case there that prints the five drafts once each in production and none in deploy 2's build,
    `tests/node/ai-site.test.ts` (`updated.ai`), `tests/node/whop-site.test.ts` and `tests/node/charts-site.test.ts`
    ("Last updated" of production and staging), `tests/node/production-site.test.ts` (draft 16's row, which names a
    refused free preview, joins the pinned privacy sentences about free previews).
  - **Tests:** `tests/quota-notice-claim.test.ts` (6 cases): `chargeRender` and `chargePdf` with a failing 90% claim
    return `charged`, count once, log, and the next charge past 90% claims it once; both claims failing at 100%;
    `GET /v1/og` and `POST /api/ai/covers` answer 200 with the image (stored, served, listed), counted once, no notice,
    and the next image sends the 90% notice once; a failing take batch still throws, and a lost answer still counts.
    With the claims put back to `claimFlag` (scratch mutation), the 5 new cases of the fix fail (the take case passes
    both ways, as it should); `src/lib/quota.ts` was restored byte for byte (sha256).
  - **Checked locally:** typecheck; `npm test`: Workers 3054 passed, 1 skipped (109 files), Node 1011 passed (45
    files); smoke: 114 checks; `check:golive` fails on the deploy 3 hold alone without the `DEPLOY3_*` variables (both
    lines) and with `DEPLOY3_MIGRATION` only (the owner confirmation line), and passes with both; the guard refuses
    without them. The prod-d3 build prints the five drafts once each and "Last updated: 1 December 2026" on the terms
    and the privacy policy; the production build without `ai` prints none of them and keeps 30 November 2026.

- **2026-11-30: Deploy 3 review fixes, round 6 review, second pass: the "Left open" bullet on a try that stops on its
  message's last delivery says what ends its item (prepared, not deployed).**
  The review of `861a3fa` confirmed no finding and raised one nit (SWEEP-N1), fixed here. No behaviour changed: one
  README bullet, two comments in `src/ai/batches.ts` and one new test. Nothing is deployed and nothing is migrated. No
  legal page changed, and no legal wording needed a draft.
  - **The bullet** (the entry below, "Left open"). It said such an item stays `running` "until a resume, a cancel or
    the sweep". A resume before the claim's time does not end it. That resume leaves the item to its claim and sends
    it nothing, and the job is then running, so it cannot be resumed again (409) unless another item pauses it. The
    bullet now names what ends it: a cancel after the claim's time, a resume after that time while the job is paused,
    or the sweep. The item is unpaid, so the money rules hold. Meanwhile the job counts against
    `AI.maxActiveBatchesPerAccount`.
  - **The comments.** The header of `src/ai/batches.ts` and the comment on `resumeAiBatch` said that a resume queues
    every unfinished item again. They now say that an item still claimed gets no message from it, and what ends it
    when its own message has no delivery left.
  - **Test:** `tests/ai-paid-items.test.ts`, "left open (SWEEP-N1)", 2 cases (a cancel once the claim has timed out,
    and the daily sweep). Each case runs a 2-item Starter job: item 0's last delivery stops after its claim, item 1
    pauses the job, and the owner tops up and resumes within the claim's time. The test checks that the resume sends
    item 1 only, that item 0 stays `running` with no charge, and that a second resume answers 409. It then checks that
    the cancel or the sweep ends item 0 uncharged, with 1 model call in all. Both cases pass at `861a3fa`. A scratch
    mutation in which the resume queues a running item whatever its claim made both fail, and `src/ai/batches.ts` was
    restored byte for byte (sha256).
  - **Checked locally:** typecheck; `npm test`: Workers 3048 passed, 1 skipped (108 files), Node 1010 passed (45
    files); smoke: 114 checks.

- **2026-11-30: Deploy 3 review fixes, round 6 review: a bulk item whose try stopped without writing it no longer
  keeps a cancelled or paused job from ending or running on, the "finished" email after a release that finishes the
  job, and deleting a cover keeps its item's charge (prepared, not deployed).**
  The review of round 6 (`2d3ce53`) confirmed four findings with two causes, and raised three nits. All seven are fixed
  here. Nothing is deployed and nothing is migrated. No legal page changed (`git diff 2d3ce53` of `terms.md`,
  `privacy.md` and `refund.md` is empty), and no legal wording needed a draft.
  - **A try that stops without writing its item, in a job cancelled or paused meanwhile** (R6-MONEY-1, R6-DOCS-2,
    R6-H1-1; pre-existing, and round 6's new docs promised the opposite).
    - One D1 failure outside the try (the user read after the claim, or the write that releases the item), or a Worker
      that stops, leaves the item `running` under its claim. The cancel leaves such an item to its holder.
    - In a cancelled or paused job, `claimItem` answers `waiting`, and that delivery settled and then acked. No message
      was left: a cancelled job stayed unfinished (the next new job answered 409, the dashboard offers no Cancel for
      it), and a job resumed within the claim's time never sent the item, until the sweep `BATCH.staleAfterDays` later.
    - Now such a delivery waits for the claim as a `held` one does (`waitForClaim`, `src/ai/batches.ts`): it is retried
      until the claim times out (`BATCH.claimTimeoutMinutes`). Once it has, nobody holds the item (`UNCLAIMED_ITEM_SQL`):
      in a cancelled job it is cancelled, uncharged, and the job finishes; in a paused job it is queued again, and the
      resume sends it. In a job resumed meanwhile, that delivery claims and makes it. A paid cover still makes the item
      done (`bookkeeping`).
    - On the message's last delivery, where a retry would end it, a delivery that finds the claim live (`held` or
      `waiting`) now sends the item again as a new message for when the claim times out. Before, `held` acked there too.
      This happens only while the item has attempts left (`BATCH.maxRowAttempts`; every claim counts one), so a try
      that keeps stopping its Worker is not sent again for ever.
  - **The "finished" email after a release that finishes the job** (R6-DOCS-1, a round 6 regression; and the nit
    R6-MONEY-3). Round 6's settle in `releaseItem` can finish the job: a take that committed and lost its answer on
    the job's last item. Its retry then found the item done and acked, so no email was sent.
    - Now the release itself sends it (`retryReleased` in `itemFailed`).
    - A delivery that finds its item done also sends it, should the job have finished without it. This also covers a
      finishing delivery whose claim of the email failed (one D1 failure), the nit.
    - It is still sent once per job (`notified_at`).
  - **Deleting the cover of an item that is not settled yet** (the nit R6-MONEY-2). The dashboard's DELETE removes the
    cover's row and its ledger row, which were the only record of its charge. So an item whose writes after its charge
    failed was then made and charged again by its next delivery, or failed by the sweep as "Nothing was charged".
    - Now the route settles that item first (`settleBeforeDelete`): it is done with its credit.
    - When that was the job's last item, the job finishes and the owner gets its email.
    - This also closes the rest of the census's P5, which round 6 left open.
  - **Docs, each sentence pinned** (`tests/node/ai-site.test.ts`: 1 new test; no existing pin changed).
    - `/docs/ai-images` says when a cancelled batch finishes: at once, or, when the try being made stopped without an
      answer, once that try has timed out (`[[ai.batchClaimTimeoutText]]`, a new token from `BATCH.claimTimeoutMinutes`).
      In the rare case that no try is left by then, a second cancel through the API after that time ends it, or the
      sweep does after `[[batch.staleAfterDays]]` days without activity.
    - `openapi.yaml`: the cancel path says the same, without numbers. `AiBatch.credits_used` now says that an item whose
      charge was not recorded at once shows `running`, not counted, until it is settled.
    - The tool page now says that a cancelled job gets no email, as the docs do (the nit R6-DOCS-3).
    - The README status line and GO-LIVE.md's table of approved numbers say the same.
  - **Tests:** `tests/ai-paid-items.test.ts`, 13 new tests (section F):
    - a cancel while the try stops, two ways (a D1 failure after the claim, and a Worker stop); the release write
      failing too (S1a);
    - the paused job resumed within, and after, the claim's time (E2);
    - the last delivery, in a cancelled job and in a running one;
    - the attempts bound;
    - the email after a release, for 1- and 2-item jobs; the email after a failed claim of it;
    - the delete, on the message's last delivery and with a delivery left, plus a control.
  - **Proven:** every new Workers test failed at `2d3ce53` before the fix (the attempts bound test passes there, as
    nothing was sent again then). 17 scratch mutations each made the tests they cover fail, and each file was restored
    byte for byte (sha256). The 12 code mutations: a waiting delivery that acks as before; one that never ends a
    timed-out claim; the item always queued, or always cancelled; no bookkeeping after it; no new message on the last
    delivery; no attempts bound; `held` acking on the last delivery as before; no email from a delivery that finds its
    item done; no email from a release; no settle before a delete; no email from that settle. The 5 docs mutations: the
    tool page, the docs sentence, the two openapi sentences, and the new token.
  - **Checked locally:** typecheck; `npm test`: Workers 3046 passed, 1 skipped (108 files; round 6 had 3033), Node
    1010 passed (45 files; round 6 had 1009); smoke: 114 checks.
  - **Left open:**
    - A try that stops on its message's last delivery leaves no message, as before. Its item stays `running`, unpaid,
      until a cancel after the claim's time (through the API once the job is cancelled), a resume after that time
      while the job is paused, or the sweep. A resume before that time does not end it: it leaves the item to its
      claim and sends it nothing, and the job, running again, cannot be resumed unless another item pauses it. The
      same happens when the item has used its attempts, or when the new message cannot be sent. (Corrected after the
      review; the test "left open (SWEEP-N1)" in `tests/ai-paid-items.test.ts` pins it.)
    - A delivery that finishes a job on the message's last delivery, and then fails to claim the email, sends none.
      There is no later delivery, and the sweep only looks at unfinished jobs.
    - Pre-existing, not changed: a cover or QR code with a random id whose take loses its answer is charged, served and
      listed while its request answers 500 (round 5).
    - Drafts 16 to 19 wait for Ahmad.

- **2026-11-30: Deploy 3 review fixes, round 6: a bulk item whose cover was charged is done on every path, kept by the
  statements that write items; the daily sweep of AI jobs goes by their last activity; a cancelled job ends; every
  bulk job that ends on its own sends its email (prepared, not deployed).** (The review of round 6 found two gaps,
  both fixed in the entry above. A cancelled job did not end when the try being made stopped without writing its item.
  And a release that finished the job sent no "finished" email. The entry above also closes this entry's second
  "left open" case: deleting the cover of an item not settled yet.)
  The recheck of round 5's fix for MONEY-R4R-1 reproduced the same defect on three more paths. Each time, a take batch
  committed and its answer was lost. The item whose cover was charged was then reported failed or cancelled, with
  "Nothing was charged" and `credits_used` 0: (A) by the kill switch, (B) in a job that paused and was then cancelled,
  where it also stayed queued with that text while paused, and (C) for an account being deleted or suspended. Round 5's
  "two D1 failures in a row" corner was still open as well. A census of every statement that writes AI batch items or
  jobs at `3490947`, and of every sentence that describes them, found more of the same (one D1 failure in the write
  that marks an item done after a good charge was enough, P1; a failed queue send at resume, P3; a try that fails in a
  job cancelled meanwhile, P4) and a few docs claims that were not true. All are fixed here. Nothing is deployed and
  nothing is migrated. No legal page changed (`git diff 68511c3` of `terms.md`, `privacy.md` and `refund.md` is empty),
  and no legal wording needed a draft: the terms' "each finished cover of a batch counts when it is made" and "requests
  that are refused or fail are not counted" are now true on every path.
  - **The rule, where items are written** (`src/ai/batches.ts`). A bulk item whose cover is paid (`charged_to` set, or
    its ledger row `plan` or `topup`) ends done with that charge. It is never failed or cancelled, and it is counted in
    the job's `credits_used` and included in its ZIP. An item whose cover is not paid is never shown as charged.
    - Every `batch()` that writes an item's status already ended with `bookkeeping()`. That function now requires the
      items the write touched and runs `SETTLE_PAID_SQL` first. It sets each such item that is not done, and whose
      cover is paid, to done with that cover and its credit. It charges nothing.
    - "Paid" is `servedSql`, the same rule that serves, lists and zips AI images, so done and served cannot disagree.
    - It runs in the same transaction as the write, so no reader sees a paid item failed, cancelled or queued.
    - A new caller cannot skip it, because the argument is required.
    - Which items each writer passes: `finishItem` (complete, fail, release, pause; so also the kill switch and an
      account that is gone) passes the item. `cancelAiBatch`, `resumeAiBatch`, a failed queue send (`enqueueItems`)
      and the daily sweep pass every item of the job.
    - The cover ids come from `batchCoverId`. Without a signing key there are none, and no cover can be stored.
    - Running items are settled too: a holder still at work would mark the item done with that same cover.
    - A delivery that makes nothing settles its item as well: in a paused or cancelled job (`waiting`), for an item
      already failed or cancelled (`finished`), and, new from the integrator, one that finds the item's claim still
      held (`held`, `settleItem`), also on the message's last delivery.
    - `itemFailed` still reads `paidPresetCover` before it fails an item, which also marks a cover paid only by its
      ledger row. It is no longer what keeps the rule.
    - `resumeAiBatch` now takes a `Background`. An item it settles gets no message, and should that finish the job,
      the owner gets the "finished" email.
  - **What A, B and C report now.**
    - A, the kill switch: the item is done, charged once, and the job is done with `credits_used` 1. It is served,
      listed and zipped with AI on and off.
    - B, a pause and then a cancel: while paused, the paid item is done and counted, and the other item waits,
      uncharged. After the cancel, the job is `cancelled` with `credits_used` 1 and a ZIP with that cover. With new AI
      images paused, the resume answers 503 and the cancel keeps that cover done and in the ZIP.
    - C, an account being deleted or suspended: the item is done and the job is done with `credits_used` 1, until the
      daily cleanup purges the account. The purge deletes the R2 objects first, then the account's rows, and the job,
      its items and its AI images go with them (cascade), so nothing reports anything after it.
  - **An item left claimed with its cover paid.** The take loses its answer and the item's next write fails too
    (round 5's corner), or the charge goes through and the one write that marks the item done fails (one D1 failure
    is enough; the census's P1).
    - Its next delivery settles it, also when it finds the claim still held (before, it waited for the claim to time
      out, and on the message's last delivery it acked and left the item `running`), and also in a paused job, where
      the delivery only acks.
    - So do a resume, a cancel, and the daily sweep. The sweep makes such an item done instead of failing it as a lost
      message.
    - A paused job's item still running is now looked at by the sweep too, once the job is idle: it is queued again,
      as a resume would do, or done when its cover is paid. Before, a paused job was never swept.
  - **The sweep goes by a job's last activity** (the round-4 reviewer's note; verified real). `failStaleAiItems`
    selected jobs by `created_at`. So a job paused for longer than `BATCH.staleAfterDays` and then resumed had its
    freshly queued items failed by the next cleanup as "queue message was lost".
    - Now a job is swept only when none of its items was written after the cutoff.
    - A resume sets `updated_at` on the items it queues again.
    - Each statement checks the item's own `updated_at`, so an item written after the job was read is left alone.
    - `failStaleAiItems` takes the bindings instead of `DB` alone, and so does the cleanup (`DB` and `BUCKET`, and in
      the Worker all of them).
  - **A cancelled job ends** (the integrator; the census's P4, pre-existing). A try that failed on our side, waited
    for credits or a cover, or found no credit, in a job cancelled while it ran, put its item back to queued. Every
    later delivery of a cancelled job only acks, so the job stayed unfinished: it counted against
    `AI.maxActiveBatchesPerAccount` (the next new job answered 409), the dashboard offers no Cancel for it, and only
    the sweep ended it. Now `releaseItem` cancels the item, uncharged, when its job is cancelled, and the job finishes
    in the same batch. A paid cover still makes it done.
  - **The "finished" email for every job that ends on its own** (the integrator; the census's docs nit). A job that the
    daily sweep finished, or that finished at its creation because none of its messages could be sent, got no email,
    while `/docs/ai-images` said "we email you when a batch has finished". `failStaleAiItems` now sends it for each job
    it finishes, when it has the Worker's bindings (`APP_URL`; a test that passes only `DB` and `BUCKET` sends none),
    and `createAiBatch` takes a `Background` and sends it too. It is sent once per job (`notified_at`), as before. A
    cancelled job gets none, and the page now says so.
  - **Docs, each sentence pinned** (`tests/node/ai-site.test.ts`, 2 new tests).
    - `/docs/ai-images`: cancel keeps a charged cover done, and a cover being made when you cancel is finished, charged
      if it is made, cancelled or failed, uncharged, if not; the paid-cover rule holds when the batch is paused,
      resumed or cancelled, or new AI images are paused; "When new AI images are paused" says a cover a try already
      charged is done; "we email you when a batch has finished, unless you cancelled it"; the credit a failed take
      kept stays held for its cover at most `AI.modelCreditHoldMs` after that try started (it said "until then").
    - `openapi.yaml`: the same for `/v1/ai/batches`, a description for `.../cancel`, and one for
      `AiBatch.credits_used`.
    - GO-LIVE-AI.md "Fast off" and GO-LIVE.md's table of approved numbers say the same.
    - Pins updated on purpose: two of round 5 ("that cover is done, charged once" became "ends done", because an item
      whose writes all failed shows `running` until it is settled), and two more of round 5 ("stays held for that
      cover until then" gained its bound).
  - **Tests:** `tests/ai-paid-items.test.ts`, 29 tests. A, B and C are reproduced from the recheck, and each again
    through two D1 failures. The other tests cover a resume, a resume that finishes the job, a resume whose queue send
    fails, a claim lost during the charge (also with its completing write failing), the sweep (round 5's corner, a
    paid ledger row without its mark, a paused job), and the sweep by activity. The integrator's 9 cover the census:
    a held claim after one failed write (a later delivery and the last one), a held claim whose cover is not paid yet
    (it settles nothing and waits), a try that fails in a cancelled job (unpaid: cancelled, the job ends, two new jobs
    are accepted; paid: done), the owner deleting the listed cover of the paid item of a paused job and resuming (2
    credits for 2 items, P5), the cancel with new AI images paused, the sweep's email, and the email of a job whose
    messages could not be sent. For every path there is also an unpaid item, which still fails or is cancelled
    uncharged and unserved.
  - **Proven:** each new test fails under a scratch mutation of the code it covers, and each was restored byte for
    byte (sha256). The fixer ran 16 code mutations: one per writer, the unpaid case, the ledger-only credit, the sweep
    by activity, and the resume email. The settle of a failed queue send is covered by the resume's own settle, so it
    fails only together with it. The integrator ran 9 more: no settle when the claim is held, a held claim that always
    acks, a release that queues in a cancelled job, a release without the settle (twice, and once with the cancel's
    settle removed too), no email from the sweep, an email from bindings without `APP_URL`, no email at creation.
    There were 12 docs mutations (7 and 5).
  - **Checked locally:** typecheck; `npm test`: Workers 3033 passed, 1 skipped (108 files; round 5 had 3004 in 107), Node 1009
    passed (45 files; round 5 had 1007); smoke: 114 checks; `check:golive` exits 1 with no deploy 3 variable and
    with `DEPLOY3_MIGRATION=0009_ai.sql` alone (one FAILED line, the hold), and 0 with both variables;
    `npx tsx scripts/deploy3-guard.ts` exits 1 without them.
  - **Left open:**
    - Until it is settled, an item whose write after its charge failed shows `running` with `credits_used` 0. Its
      next delivery settles it; when that write failed on the message's last delivery, a resume, a cancel or the sweep
      does, at the latest after `BATCH.staleAfterDays` of inactivity.
    - In that window the cover is listed. An owner who deletes it before the item is settled gets the item made and
      charged again by the next delivery that claims it: a second image, each charged once. Without a failed write the
      census's P5 is closed: the delivery that charges a cover settles its item, so a later delete leaves it done.
    - A claim lost while its holder still runs, whose charge then commits and whose completing write also fails, on
      the message's last delivery, would leave a cancelled or failed item with a paid cover. This is not reachable in
      practice: one delivery's work ends long before its claim's `BATCH.claimTimeoutMinutes`.
    - Pre-existing, not changed: a cover or QR code with a random id whose take loses its answer is charged, served and
      listed while its request answers 500 (round 5).
    - Drafts 16 to 19 wait for Ahmad.

- **2026-11-30: Deploy 3 review fixes, round 5: a bulk cover whose charge went through is never failed as uncharged,
  a failed take keeps its credit held for the stored cover, the deploy 3 hold's tests split from the readers' (prepared,
  not deployed).** (Round 6 found the first claim held on `itemFailed`'s path only: the kill switch, an account that is
  gone, a cancel, a failed queue send at resume and the daily sweep could still report a charged item uncharged, and
  one failed write after a good charge left an item claimed. Round 6 fixes them.) A re-review of `3ec32a6` confirmed
  1 finding (MONEY-R4R-1, pre-existing) and raised 2 nits
  (MONEY-R4R-2, OPS-R5-1); all three are fixed here. Nothing is deployed, nothing is migrated, and no legal page changed
  (`git diff 3ec32a6` of `terms.md`, `privacy.md` and `refund.md` is empty); no legal wording needed a new draft.
  - **MONEY-R4R-1, a bulk item failed while its cover was charged** (confirmed, important). When the batch that takes a
    bulk cover's credit committed and its answer was then lost (a D1 error after the commit, which `chargeRender`
    documents), on the item's last attempt or the message's last delivery, the item was failed with "Nothing was
    charged for it", while the credit was taken and the cover marked paid, served and listed (and left out of the ZIP).
    Now `itemFailed` (`src/ai/batches.ts`) reads the item's cover before it fails the item (`paidPresetCover`,
    `src/ai/service.ts`: it charges, makes and waits for nothing, and marks a cover whose paid ledger row has no mark
    yet): a paid cover ends the item done with that charge, the job done. `tests/ai-unpaid-images.test.ts`, 3 tests: the lost answer on the item's
    last attempt and on the message's last delivery (done, charged once, served, listed, in the ZIP); a take that fails
    before its commit on the last attempt still fails the item uncharged and unserved. 1 more test for
    `paidPresetCover` (a pending charge is not paid, and nothing is taken or waited for).
  - **MONEY-R4R-2, a failed take gave its credit hold back** (nit; real and cheap). When the take batch of a cover with a
    fixed id failed without an answer, the delivery's hold was released while the stored cover still waited for its
    charge, so another item of the account could hold that credit and call the model, and lose its image to a 402 once
    the cover was charged: 2 model calls for 1 credit. Now `newPresetCover` keeps the hold in that case
    (`AiCreditHold.keep`, `src/ai/service.ts`; a 402 is an answer and still gives it back): the next delivery's charge
    deletes it in the batch that takes the credit (`heldBy`), or, when no later try charges it (the job cancelled),
    it expires (`AI.modelCreditHoldMs`), as for a Worker that stopped. Random-id covers and QR codes are unchanged
    (nothing charges them later). `tests/ai-unpaid-images.test.ts`, 2 tests: with one credit left, item 1 of a 2-item job waits (`credits_held`) with no model call until item 0's
    cover is charged, then the job pauses, 1 model call in all; a take that answers 402 gives its hold back.
  - **The docs of the above.** `/docs/ai-images` and `openapi.yaml` (`/v1/ai/batches`, the signed cover URL): a batch
    cover that was charged does not fail; the credit of a try whose charge failed on our side stays held for that cover
    until it is charged (bulk), or until at most `AI.modelCreditHoldMs` after that request started (signed cover); the
    `credits_held` row names that case among its examples. New pins in `tests/node/ai-site.test.ts` (1 test).
  - **OPS-R5-1, "After the deploy" named the same tests on both lists** (nit). Six tests called both the deploy 3 hold
    (`deploy3Problems`, `goLiveDeploy3Problems`) and a check that stays after it. They are split, with every assertion
    kept: `tests/node/deploy3-guard.test.ts` (4 into 8, and the readers' halves now also assert what
    `unreadVarProblems` and `wranglerVarProblems` answer for the same inputs, which before only the hold asserted) and
    `tests/node/deploy3-golive.test.ts` (2 into 4). The OPS-R4-1 code pin is split too (1 into 2): its pins of the
    hold's call (`deploy3.length`, the order before `goLiveDeploy3Problems`) are their own test, which GO-LIVE.md's
    "Out" now names. A new test checks that no test of the two files calls both kinds, and "Kept" says so.
  - **Existing pins updated on purpose** (`tests/node/ai-site.test.ts`): the `credits_held` errors row, the signed cover
    paragraph and its `openapi.yaml` text, and the batch "could not charge" sentence (page and `openapi.yaml`), each for
    the wording above. GO-LIVE.md's table of approved numbers names `keep` and `paidPresetCover`.
  - **Proven:** each fix has a test that fails without it. There were 7 scratch mutations (money 4, docs 2, ops 1), each
    restored byte for byte.
  - **Checked locally:**
    - typecheck;
    - `npm test`: Workers 3004 passed, 1 skipped (107 files); Node 1007 passed (45 files);
    - smoke: 114 checks;
    - `check:golive` exits 1 with no deploy 3 variable (one FAILED line, the hold), and 0 with both;
    - `npx tsx scripts/deploy3-guard.ts` exits 1 without them.
  - **Left open:**
    - Pre-existing, not changed: a cover or QR code with a random id whose take batch commits and loses its answer is
      charged, served and listed, while its request answers 500 (as for every image, `chargeRender`); the item fix
      above covers bulk items only.
    - Two D1 failures in a row (the take's lost answer, then the read before failing the item) leave the item claimed;
      the message is retried, or on its last delivery the daily cleanup fails it after `BATCH.staleAfterDays` as a lost
      message, uncharged in its words while its cover may be paid (`failStaleAiItems` does not read covers). Round 6
      found it wider (one failed write after a good charge was enough, and `BATCH.staleAfterDays` counted from the
      job's creation) and fixes it.
    - Drafts 16 to 19 wait for Ahmad; the production pages have no control to reuse a background.

- **2026-11-30: Deploy 3 review fixes, round 4: a bulk cover whose charge failed is charged by the next delivery, an
  AI cover or QR code is served and listed only once it is charged, the busy `Retry-After` and the waits come from
  `src/config.ts`, four site nits, four runbook nits (prepared, not deployed).** A review of `efb1c5a` and `68511c3`
  confirmed 1 finding (MONEY-R4-1). It also raised 5 nits on the code and the site and 4 on the runbook, and two of its
  open questions are closed here too. Each is fixed here, or, for legal wording, left as a draft for Ahmad. Nothing is
  deployed, nothing is migrated, and no legal page changed (`git diff 68511c3` of `terms.md`, `privacy.md` and
  `refund.md` is empty).
  - **MONEY-R4-1, a bulk item after a failed take batch** (confirmed, important). When the batch that takes a bulk
    cover's credit failed (a D1 error), its ledger row stayed `pending`. Every later delivery got 503
    `cover_in_progress` until that row was 5 minutes old, and the message's last delivery came before that and failed
    the item for good ("another request is making this cover"); the cover stayed stored, uncharged and served. Now the
    consumer passes the time its delivery claimed the item (`takeOverPendingBefore`, from `src/ai/batches.ts` to
    `pendingCutoff` in `src/ai/service.ts`). While a delivery holds the item's claim, no other attempt at its cover id
    is live, so a `pending` row an earlier delivery left is taken over at once, and the stored cover is charged once,
    with no model call. A row claimed at or after that time is never taken over early. Backstop: on a message's last
    delivery, an item that gets `cover_in_progress` is sent again as a new message (`sendAgainLater`, formerly
    `waitForHeldCredits`) instead of failing; after `AI.bulkHeldCreditsWaitMs` (10 minutes) of such waits the job
    pauses (`paused_no_credits`, `paused.reason` `cover_in_progress`, its own message, resumable). Signed cover URLs
    keep the 5-minute rule. `tests/ai-unpaid-images.test.ts`, 5 tests: the take batch fails on delivery 1 and
    deliveries 2 to 6 follow, and the item ends done and charged once, the job done; a duplicate delivery during a live
    charge takes nothing over; an item claim that timed out mid-charge is still charged once in all; a claim made after
    the delivery's is never taken over, and on the last delivery the item is sent again, not failed; past the bound the
    job pauses, and once resumed the cover is charged once.
  - **MONEY-R4-2, an uncharged cover or QR code was served and listed** (nit; with the open question on random-id
    images). `servedSql` (`src/ai/storage.ts`) decides which AI images are served and listed:
    - a free preview: always;
    - a cover or QR code: only once paid (`charged_to` set; or its ledger row `plan` or `topup`; or, for a signed cover,
      `paid_before` or a live charge record);
    - a QR code's SVG: when its PNG is paid.

    `/i/ai/` (GET and HEAD, `AI_ENABLED` on or off), `GET /api/ai/assets`, `ai_read_only` and the batch ZIP read it.
    The recent renders hide AI ledger rows still `pending`. A signed cover's HEAD answers `miss` for a stored cover
    that is not paid. The charge marks the image paid inside the batch that takes its credit (`RenderCharge.markAsset`,
    `src/lib/quota.ts`) instead of in a write after it, so an image becomes servable exactly when it is charged. An
    image whose charge did not complete costs nothing. One with a fixed id is charged by a later view or the next bulk
    delivery; one with a random id stays hidden. Non-AI images are unchanged. `tests/ai-unpaid-images.test.ts`, 8
    tests. Not changed: the daily cleanup deletes only images with an expiry, so an unpaid cover or QR code is kept,
    hidden, until the account is deleted. **Draft 18** (optional, not approved, not applied) says so in section 5 of
    the privacy policy, in the drafts file for Ahmad.
  - **The busy `Retry-After` and the waits now live in `src/config.ts`** (open question). New `AI.busyRetryAfterSeconds`
    (10), `AI.claimWaitMs` (130,000; `CLAIM_WAIT_MS` now equals it) and `AI.waitUntilGraceMs` (30,000), with the
    same values and behaviour as before. New site tokens `ai.busyRetrySeconds`, `ai.claimWaitSeconds` and
    `ai.waitUntilGraceSeconds` (`scripts/ai-site-tokens.ts`) print them in `/docs/ai-images` and `/docs/api`, which
    said "a few seconds". `openapi.yaml` has them typed in, pinned against `AI` by `tests/node/ai-site.test.ts`.
    `tests/ai-unpaid-images.test.ts` pins the values (1 test).
  - **The docs of the above** (`/docs/ai-images`, `/docs/api`, `openapi.yaml`):
    - a cover is served, from its signed URL and from its `/i/ai/` address, only once it is paid for;
    - one whose charge did not complete answers 404, is not listed and costs nothing, and HEAD answers `miss` for it;
    - a batch cover that an earlier try stored but could not charge is charged by the next try;
    - a batch waits for a cover still in progress, then pauses with `cover_in_progress`.

    `AiBatch` `paused.reason` gains `cover_in_progress`. `batchStatusText` (`ai-bulk.js`, used by the bulk page and the
    dashboard) has its own text for it; before, it said "no credits are left".
  - **nit-1.** `heldUntilText` (`ai-tools.js`) rounds `held_until` up to the minute, as the server's message does, so
    "at the latest" is never before the hold ends. It is tested in child Node processes in four time zones.
  - **nit-2.** The production cover and QR FAQs say that the page does not show the background's id. A cover or code
    made through the API comes with its `background_id`.
  - **nit-3.** A `background_id` can be sent again until `AI.backgroundTtlMs` (24 hours) after that picture was first
    drawn, not after the answer that returned it (a reused one keeps its expiry): `/docs/ai-images`, and `AiCover` and
    `AiQr` in `openapi.yaml`.
  - **nit-4.** `/docs/ai-images` and `openapi.yaml` cover a signed cover whose maker was stopped while drawing it.
    Views get the 503 until at most 5 minutes after the maker started, and its credit stays held until then; the next
    view makes the cover, charged once.

    The docs tests for these four nits and the items above: `tests/node/ai-site.test.ts` (7 new) and
    `tests/node/production-site.test.ts` (1 new).
  - **OPS-R4-1.** `check:golive` runs `goLiveWranglerReadProblems` (`unreadVarProblems` and `wranglerVarProblems`)
    and `wranglerConfigFileProblems` on their own, with their own FAILED line, and no longer only through the deploy
    3 hold; the output for the real `wrangler.toml` is unchanged. Both "The deploy 3 guard" and "After the deploy"
    in GO-LIVE.md section 12 now say the same: the commit that records deploy 3 takes the hold out and keeps these
    checks.
  - **OPS-R4-2.** One rule for the legal date. Step 5 starts only with at least an hour left before 00:00 UTC (if not,
    do (a), (b) and step 3 again the next day). Step 9 checks the day that step 2 (a) set, and says what to do if
    step 7 ended after midnight.
  - **OPS-R4-3.** The deploy 2 copy is removed with `git worktree remove --force`, after `git status --short` shows
    only the one change. The command is tested in a scratch repository.
  - **OPS-R4-4.** Step 9's paid check says to buy one top-up through Whop first (real money), as Free plan images do
    not pay for AI images. Without it the answer is 402 `ai_credits_required`, which is not a broken deploy.

    `tests/node/deploy3-golive.test.ts` has 4 new tests for these, and the OPS-4 Turnstile test now edits
    production's line, not staging's.
  - **Integrator.** Three docs sentences now match the code:
    - The "What counts" bullet says a signed cover is charged "by a later view": within 5 minutes of a failed charge,
      a view gets the 503 first.
    - The signed-cover paragraph and `openapi.yaml` name a charge that failed on our side next to one that was stopped.
    - "When new AI images are paused" says that an unpaid cover or QR code stays offline.

    GO-LIVE.md's table of approved numbers names the served-once-charged rule and its test. **Draft 19** (optional,
    not approved, not applied) would make the terms' "counts ... when it is made" and "the first view" exact for an
    image whose count did not complete (an image is never counted twice either way); it is in the drafts file.
  - **Existing pins updated on purpose:**
    - `tests/node/ai-site.test.ts`: the round-3 "A cover is never served without its charge."; the "Retry-After is a
      few seconds" pins (errors, signed cover, `/docs/api`, `AiNotAvailable`); "reusable for N hours" and `AiQr`
      "within N hours"; the `AiBatch` enum; the SITE-R6 production FAQ sentences; the two "if it was stopped while
      charging it" pins.
    - `tests/node/production-site.test.ts`: the enum and the QR FAQ.
    - `tests/node/deploy3-golive.test.ts`: the RUNBOOK-LEGAL-DATE step 9 wording.

    `failingDb` moved to `tests/ai-helpers.ts` (with the new `gatedDb` and `lostAnswerDb`), and
    `tests/ai-stopped-requests.test.ts` imports it from there, with the same behaviour.
  - **Proven:** each behaviour fix has a test that fails without it. There were 51 scratch mutations (money 14, docs
    25, ops 8, integrator 4), each restored byte for byte.
  - **Checked locally:**
    - typecheck;
    - `npm test`: Workers 2998 passed, 1 skipped (107 files); Node 998 passed (45 files);
    - smoke: 114 checks;
    - `check:golive` exits 1 with no deploy 3 variable, and with `DEPLOY3_MIGRATION=0009_ai.sql` alone (one FAILED
      line each, the hold), and 0 with both variables;
    - `npx tsx scripts/deploy3-guard.ts` exits 1 without them.
  - **Left open:**
    - Unpaid covers and QR codes are kept, hidden, until the account is deleted. A bounded cleanup step would need no
      migration.
    - The hold length (`AI.modelCreditHoldMs`, 5 minutes) is as round 3 set it.
    - Drafts 16 to 19 wait for Ahmad.
    - The production pages have no control to reuse a background (a new feature).

- **2026-11-30: Whop's rules on AI images confirmed (deploy 3 still prepared, not deployed).** Ahmad's words: "Whop confirmed in writing (support email, 30 Nov 2026): AI image tools are not on the prohibited or restricted list, they're fine to sell through our existing plans and credits, no prior approval is needed, and there's no AI-specific disclosure requirement beyond the ToS (no adult content, deepfakes or IP infringement). Whop doesn't issue formal sign-offs, so record this as the Whop confirmation in the runbook. The Whop blocker is cleared." Recorded in GO-LIVE.md section 12 step 1 (a), with how the tools keep the three ToS limits (the image
  check refuses nudity, faces, people and brand logos; the prompt takes no visitor text; uploaded logos are the
  customer's responsibility under the Terms), and in GO-LIVE-AI.md ("Whop"). The phone QR scan (step 1 (b)) still holds
  deploy 3, and the guard is unchanged: `DEPLOY3_OWNER_CONFIRMED=whop-ai-rules,phone-qr-scan` is set only after the scan.
  Docs only; no code, test or legal page changed.

- **2026-11-30: Deploy 3 review fixes, round 3: a stopped request's credit hold lasts 5 minutes and says until when,
  bulk covers never fail for held credits, signed-cover views do not take over, ledger claims are `pending`, the docs
  say what a client that goes away pays, the guard reads `wrangler.toml` as wrangler does, four runbook fixes (prepared,
  not deployed).** A review of `cba86cb` confirmed 7 findings and raised 8 nits; each is fixed here, or, for legal
  wording, left as a draft for Ahmad. Nothing is deployed, nothing is migrated, and no legal page changed
  (`git diff cba86cb` of `terms.md`, `privacy.md` and `refund.md` is empty).
  - **The hold length.** `AI.modelCreditHoldMs` (`src/config.ts`) is 5 minutes, not a day. New `AI.modelRequestMs`,
    the longest a request that calls the model can still run: (1 + `AI.outputCheck.retries`) x 2 x `AI.timeoutMs` =
    120 s of model calls, plus the 30 s Cloudflare gives `waitUntil` after the client leaves, plus 30 s for the URL
    checks, composing, storing and charging = 180 s. The hold is that plus a 2-minute margin, rounded up to whole
    minutes. A longer hold could not stop a stopped request's model call from going unpaid; it only kept the
    account's credit behind a "still being made" answer for a day. What such calls can cost stays capped by the daily
    neuron budget and `AI.maxImagesPerAccountPerDay`. `tests/ai-credit-hold.test.ts` bounds it (at least the longest
    request, whole minutes, at most 15 minutes); the old assertion that pinned the day is replaced.
  - **MONEY-R3-2, a stopped request's hold is answered as one.** A hold's bucket names its kind
    (`ai-hold:{account}:model:...` or `:reuse:...`), so `creditsHeldError` (`src/ai/service.ts`) knows when each live
    hold began. If one is younger than `AI.modelRequestMs`, its request may still run: `Retry-After: 10` and "still
    being made", as before. If all are older, the answer says "held until HH:MM UTC by an AI image request that
    stopped before it finished", and `Retry-After` lasts until the first one expires. `details.held_until` and
    `details.retry_after_seconds` are new. `tests/ai-stopped-requests.test.ts` (4 tests).
  - **MONEY-R3-1, bulk covers never fail for held credits.** On a message's last delivery, an item that gets
    `credits_held` goes back to queued, with no attempt used, and is sent again as a new queue message delayed until
    `details.held_until` (at least `BATCH.retryDelaySeconds`); the message carries `heldResends` and `heldSince`
    (`src/ai/batches.ts`, `waitForHeldCredits`). Once an item would wait more than `AI.bulkHeldCreditsWaitMs`
    (10 minutes) after it was first sent again, or the send fails, the job pauses instead: `paused_no_credits`,
    `paused.reason` `credits_held`, with its own message, resumable. `tests/ai-stopped-requests.test.ts` (4 tests: a
    stale hold on delivery 6, the delay, the bound and resume, a 2-item job that ends done).
  - **MONEY-R3-3, signed-cover views do not take over.** `makePresetCover(..., { takeOver })`: `false` for a signed
    cover view, whose `waitUntil` time the wait has used up, `true` for the bulk consumer (15-minute wall clock). A
    view whose maker ended without a cover answers the remembered 422, else 402 if the account cannot pay, else 503
    `ai_busy` `cover_in_progress` (`Retry-After: 10`), and calls no model; the next view makes it, charged once. The
    test of `tests/ai-credit-hold.test.ts` that pinned the take-over by views is rewritten (3 waiting views get the
    503, 1 model call, then a fresh view makes the cover).
  - **MONEY-R3-4 (nit).** A preset cover's meta records its maker's hold (`credit_hold`). A request that charges a
    cover its stopped maker stored deletes that hold in the same batch, so one image no longer keeps a second credit
    held. `tests/ai-stopped-requests.test.ts`.
  - **MONEY-R3-5 (nit), `pending` ledger claims.** `chargeRender` (`src/lib/quota.ts`) claims the ledger row `pending`;
    the take batch labels it `plan` or `topup`, and the take, the count, the charge record and the hold release each
    require that label, so they apply together or not at all, and never for a row another request took over. Nothing
    reads `pending` as paid: a stopped charge's cover is not served free (503 `cover_in_progress` while the claim is
    young; an AI cover with a fixed id takes over a `pending` row older than `AI.creditHoldMs` and charges it once).
    (Round 4 above, MONEY-R4-2 and MONEY-R4-1: this held for the signed cover URL only. The cover's `/i/ai/` address
    still served such a cover and the dashboard listed it, uncharged, and a bulk item failed before the take-over came.
    Round 4 fixed it: neither serves nor lists it until it is charged, and the next bulk delivery charges it at once.)
    Every other image treats a `pending` row as a duplicate until it expires, as before. `tests/ai-stopped-requests.test.ts`
    (3 cover tests, 3 `chargeRender` tests). `tests/email-charge-once.test.ts`: two assertions that pinned the
    mid-claim label `plan` now expect `pending`, on purpose. Integrator: the dashboard's recent renders said "Plan" for
    a `pending` row and now say "Not counted" (`site/public/assets/js/dashboard/helpers.js`,
    `tests/node/dashboard.test.ts`); two comments that said a claimed row reads `plan` are corrected
    (`src/lib/images.ts`, `src/lib/open-fields.ts`).
  - **SITE-H1, held credits in the docs.** `/docs/ai-images` (Errors, Batches), `/docs/api`, `openapi.yaml`
    (`AiNotAvailable`, `/v1/ai/batches`, `AiBatch` `paused.reason` now an enum) say what the code above does: usually
    images being made (a few seconds), or a stopped request that holds its credit until at most 5 minutes after it
    started, with `held_until`; a batch waits, then pauses with `credits_held`. The pages' `credits_held` error
    ("Your credits are held by your other AI image requests.", plus the held-until time in the visitor's own time,
    `heldUntilText` in `ai-tools.js`) and the bulk page and dashboard (`batchStatusText` in `ai-bulk.js`) say so too.
  - **SITE-H2, a client that goes away.** `/docs/ai-images` (Covers, QR codes, What counts, Limits), the "What costs
    a credit?" FAQ of the three tool pages and `openapi.yaml`: an answer can take up to 3 minutes; a request whose
    client disconnects or times out goes on, and if its image is made it is stored, charged and listed in the
    dashboard's AI images tab (an API key cannot list it), so sending it again charges again; only a 504 is never
    charged, and the limit of 30 seconds is per model call.
  - **SITE-N1 (nit):** `/docs/api`'s 503 `ai_busy` row covers the daily limit, `credits_held` and
    `cover_in_progress`, each with its `Retry-After`. **SITE-N2 (nit):** `background_id` of a QR code is documented in
    the request and the answer in production too (`/docs/ai-images`, `openapi.yaml`), and the production cover and QR
    FAQs point to the API for reusing a background instead of promising it on the page. Also: `openapi.yaml` said a
    batch takes 500 items; it is `AI.maxBulkItems`, 100.
  - New site tokens (`scripts/ai-site-tokens.ts`): `ai.requestMaxText` (`AI.modelRequestMs`, rounded up to minutes),
    `ai.creditHoldText`, `ai.bulkHeldWaitText` and `ai.batchRetrySeconds`. `openapi.yaml` takes no tokens; its numbers
    are pinned against `src/config.ts` by `tests/node/ai-site.test.ts`. Tests in `tests/node/ai-site.test.ts` and
    `tests/node/production-site.test.ts`, on the staging and production builds; three existing pins of the old wording
    were updated on purpose (the old `credits_held` title, "a timeout ... never charged" with "30 seconds; then 504",
    and the production FAQ sentences "so that you can make another code/cover on it").
  - **SITE-N3 (nit): Draft 16** (optional, not approved, not applied): privacy section 2 says a refused QR link keeps
    the account ID "if you were signed in"; an API key request keeps it too. **Draft 17** (optional, not approved, not
    applied): a sentence in the terms' AI paragraph that a request whose answer never arrived still counts if its
    image is made. Both are in the drafts file for Ahmad. (Approved on 2026-12-01 in their rechecked wording, with
    17b, 18 and 19, and applied: changelog of 2026-12-01.)
  - **OPS4-ESCAPED-KEY (nit).** `"AI_ENABLED" = "true"` (a quoted key with an escape) under `[env.production.vars]` is
    read by wrangler as the switch on, but the line reader missed it, so the guard passed with `DEPLOY3_MIGRATION`
    alone. `unreadVarProblems` (`scripts/deploy3-guard.ts`) now refuses any line whose quoted key, key part or header
    has an escape. The new `wranglerVarProblems` reads a temporary copy of the file with wrangler's own
    `unstable_readConfig` for `--env production` (local, no network, no login, `hideWarnings`) and refuses where it
    reads another value of `AI_ENABLED`, `TURNSTILE_SITE_KEY` or a daily AI budget, or cannot load or read the file.
    The new `wranglerConfigFileProblems` refuses when `wrangler deploy` would read another file than `wrangler.toml`
    (a `wrangler.json` or `wrangler.jsonc`, here or above, or a deploy redirect). The guard and `check:golive` run
    them; the guard now needs `npm ci` and takes about 1.3 s. GO-LIVE.md section 12 says to keep them in
    `check:golive` when deploy 3's record takes the guard out. (Round 4 above, OPS-R4-1: `check:golive` now runs
    them on its own, not only through the hold.) `tests/node/deploy3-guard.test.ts` (4 tests) and
    `tests/node/deploy3-golive.test.ts` (an escaped Turnstile key; the budget test reads production and staging as
    wrangler does; the escaped-value case now expects a second, correct problem).
  - **RUNBOOK-MAILBOX-90D.** GO-LIVE.md section 7 has a weekly step that deletes the AI abuse-report emails
    (subject `Link To Card: AI image abuse report`, staging's and production's alike) once handled, and any older
    than 80 days, with replies and forwards, then empties Trash: nothing in the code deletes mail, and draft 14
    promises 90 days. Section 12 step 1 (d) and GO-LIVE-AI.md point at it.
  - **RUNBOOK-LEGAL-DATE.** Section 12 step 2 is now "The legal date, then the suites": (a) sets `updated.ai` on the
    terms and the privacy policy to the deploy day (UTC), updates the pins and commits; (b) runs the suites on that
    commit. A slip to another UTC day before step 5 repeats (a), (b) and step 3. Step 9 requires that day exactly.
    (Round 4 above, OPS-R4-2: one rule for a deploy that runs late in the UTC day.)
  - **RUNBOOK-RECOUNT (nit).** Step 1 (c) lists the accounts (`SELECT id, email, created_at FROM users WHERE
    deletion_requested_at IS NULL`, read only, in Ahmad's terminal) before step 4, the first step that cannot be
    undone; it goes on only with exactly one row, Ahmad's own. No address is written into the runbook.
    **RUNBOOK-SEC9-STALE (nit).** Section 9 and the section 12 intro say drafts 12 to 15 are approved and in
    `privacy.md`. GO-LIVE.md's AI table no longer says the hold lasts a day.
  - Proven: each behaviour fix has a test that fails without it: 30 scratch mutations (money 9, site 11, ops 8 and
    the runbooks at `cba86cb` 1, integrator 1), each restored byte for byte.
  - Checked locally: typecheck; `npm test` (Workers 2984 passed, 1 skipped; Node 986 passed); smoke (114 checks); `check:golive`
    exits 1 with no deploy 3 variable and with `DEPLOY3_MIGRATION=0009_ai.sql` alone, and 0 with both variables;
    `npx tsx scripts/deploy3-guard.ts` exits 1 without them.
  - Left open: a cover or QR code with a random id (`POST .../covers|qr`) whose Worker stops between storing it and
    its take stays uncharged and is listed (pre-existing; a window of one or two D1 round trips). The production
    cover and QR pages have no control to reuse a background (a new feature). The 10 s `Retry-After` and
    `CLAIM_WAIT_MS` live in `src/ai/service.ts`, so the docs word them ("a few seconds") instead of printing them.
    (Round 4 above: the first and the last are fixed. Such an image is no longer listed or served, and `src/config.ts`
    holds those numbers, which the docs print.)

- **2026-11-30: Deploy 3 legal drafts 12 to 15 in the privacy policy, abuse records kept 90 days, no email to
  account holders, the last two review nits (prepared, not deployed).** Ahmad's words of 2026-11-30: "Draft 13 as
  written. Draft 14 with 90 days instead of 365, and set the database copy of abuse reports to 90 days as well, so the
  text stays true. Draft 15 and Draft 12 as written. Skip the account-holder email if the only production account is
  mine [...]. If it belongs to anyone else, tell me first. Use the actual deploy day as the date." Nothing is deployed,
  nothing is migrated.
  - **Privacy policy** (`site/content/privacy.md`, every change inside a `feature:ai` block, so production prints it
    from deploy 3 on and deploy 2's build prints none of it), word for word: draft 13 in the Resend row of section 4
    (a "Report this QR code" report passes through Resend to our support mailbox: the reported link or image address,
    what the report says, and the email address if given; `reportAbuse` in `src/ai/service.ts`), draft 14 in section
    5 ("Abuse reports in our support mailbox: deleted once the matter is handled, and at the latest 90 days after the
    report"), draft 15 in section 2 (a refused QR link keeps the signed-in account's ID, which account deletion clears:
    `ai_abuse_log.user_id ... ON DELETE SET NULL`) and draft 12 in the cookies section (no free previews while
    Turnstile is not set up). The terms and the refund policy are unchanged.
  - **90 days in the database too.** `AI.abuse.retentionDays` (`src/config.ts`) is 90, not 365. The daily cleanup
    (`src/lib/cleanup.ts`) deletes `ai_abuse_log` rows older than that: abuse reports and refused QR links alike, as
    they share the table, and the privacy policy's "Refused QR links and abuse reports: 90 days" says so. The AI QR
    page and `/docs/ai-images` print the same number from the same token. `tests/node/legal-pages.test.ts` pins the
    five approved sentences in production, 90 days, and none of them in deploy 2's build.
  - **No email to account holders.** Production's only account is Ahmad's own (checked read only on 2026-11-30: one
    row in `users`, the Free plan, no top-up, no render), so privacy section 11 and terms section 12 call for no email.
    GO-LIVE.md section 12 step 1 (c) counts again before the deploy; any other account goes to Ahmad first. (Round 3
    above: before step 4, Ahmad lists the accounts read only; exactly one row, their own, or stop.)
  - **The legal date** stays `updated.ai: 2026-11-30` for now; if deploy 3 goes out on a later day (UTC), that day
    replaces it on the terms and the privacy policy before the deploy (GO-LIVE.md section 12, "The legal date").
    (Round 3 above: step 2 (a) sets it, before the suites run on that commit, and step 9 requires that day. The
    legal round of 2026-12-01 above: `updated.ai: 2026-12-01`, the day drafts 16 to 19 were approved.)
  - **OPS-4** (second review, nit; the fix lane never received it): the guard, `check:golive` and the budget test read
    only `"double-quoted"` values, so `AI_ENABLED = 'true'` (a TOML literal string, which wrangler reads as "true") got
    past the guard. `tomlSectionString` (`scripts/deploy3-guard.ts`) and `wranglerVars` (`scripts/build-site.ts`) now
    share `tomlTableName` and `tomlStringAssignment`, which read single-quoted values and table headers with the
    spaces, quotes and comments TOML allows; `unreadVarProblems` makes the guard and `check:golive` refuse any line that
    names `AI_ENABLED`, `TURNSTILE_SITE_KEY`, `AI_DAILY_NEURON_BUDGET` or `AI_FREE_DAILY_NEURON_BUDGET` in a form they do
    not read (an escape such as `\u0075`, a multi-line or non-string value, a quoted or dotted key, an inline table, a
    second assignment). Tests in `tests/node/deploy3-guard.test.ts` and `tests/node/deploy3-golive.test.ts`. (Round 3
    above, OPS4-ESCAPED-KEY: a quoted key with an escape, such as `"AI_ENABLED"`, still got past; now refused, and
    both checks also read the file as wrangler does.)
  - **OPS-3** (second review, nit): GO-LIVE-AI.md points to section 12 step 9 for the free-preview 503 (step 8 is
    `check:deploy`); GO-LIVE.md and GO-LIVE-PAID.md say that the branch's next production deploy is deploy 3 and that
    any other production deploy is built from deploy 2's state, instead of "no other production deploy".

- **2026-11-30: Deploy 3 review fixes, round 2: paid AI work survives a client that goes away, held credits are not
  missing credits, signed-cover views wait as long as the cover may take, the guard holds deploy 3's site (prepared,
  not deployed).** A review of the first round (7dcee34) confirmed more findings; each is fixed here, or, for legal
  wording, left as a draft. Nothing is deployed, nothing is migrated, and no legal page changed.
  - **HOLD-1, a cancelled request paid nothing** (blocking). Cloudflare cancels every task of a request whose client
    disconnects unless it is in `waitUntil`, so a paid AI request cut off after its model call never reached its
    charge or its `finally`: its hold stopped counting after 5 minutes and the credit paid for nothing, again and
    again. Now `createCover`, `createQr` and `makePresetCover` (`src/ai/service.ts`) run their work in `waitUntil`
    (`untilSettled`, as PDFs do), so the image is stored and charged and the hold and the claim are released. A hold
    whose request calls the model lasts `AI.modelCreditHoldMs` (a day, `src/config.ts`) instead of 5 minutes: if its
    Worker stops before the charge (killed, or still at work 30 s after the client left), the credit stays held, not
    taken, so it cannot pay for another model call meanwhile; the daily cleanup deletes it after that. A hold of a
    request without a model call (a reused background) keeps `AI.creditHoldMs`. `tests/ai-credit-hold.test.ts` aborts
    `POST /api/ai/covers`, `POST /api/ai/qr` and a signed cover's first view after the generation: one model call per
    credit, then 402. (Round 3 above shortened the day: such a hold lasts 5 minutes from its request's start.)
  - **HOLD-2:** a signed cover's first view cut short no longer blocks the URL for 5 minutes: its work finishes, and
    the next view is served the stored cover with no model call.
  - **REG-1, SITE-R3, HOLD-3, held credits.** When the hold is refused but the usage read in the same batch shows the
    account can pay, the credits are only held by its other AI images being made (which may still fail and give
    them back): `holdAiCredit` answers 503 `ai_busy` with `details.reason` `credits_held`, the usage and
    `Retry-After: 10`, not the 402 that says the allowance is used up or to buy a top-up. The bulk consumer waits it
    out like the daily budget, without using an attempt, so a job no longer pauses with "no credits left" while it can
    pay. (Round 3 above: on a message's last delivery the item failed after all; now it is sent again, and after 10
    minutes the job pauses, resumable.) The pages show it in their own words (`BUSY_REASONS` in `ai-tools.js`); `/docs/ai-images` and `openapi.yaml`
    list it.
  - **REG-2, SITE-R5, signed-cover views at once.** Views waiting for the request that makes a signed cover wait as
    long as it may run (`CLAIM_WAIT_MS`, derived from `AI`: 2 attempts x 2 model calls x 30 s + 10 s = 130 s, polling
    from 250 ms up to 2 s), not 20 s. When that request ends without a cover, one waiting view makes it (it claims the
    id first, so still one model call at a time per cover) and the others wait for that one; a refusal is remembered
    under the claim and answered from memory, with no new model call. The 503 that is left says "Another request is
    making this cover, or has just failed to." (`/docs/ai-images`, `openapi.yaml`, the header of
    `src/ai/signed-cover.ts`). (Round 3 above, MONEY-R3-3: a waiting view no longer makes it, as its `waitUntil` time
    is mostly used up; it answers 503 `cover_in_progress` and the next view makes it. Only a bulk item takes over.)
  - **SITE-R1:** signed out on production's bulk covers page, "Make the covers" no longer says "the preview needs
    none" (`signInProblem` in `ai-bulk.js`). **SITE-R2:** the cover page opened from a check, without free previews,
    asks for the title instead of "Leave the title empty", and its error names no free preview (`checkNote`,
    `coverTitleProblem` in `ai-cover.js`). **SITE-R6:** a build without free previews prints the check box and
    "Preview the first title" hidden and the submit button in the paid words ("Make the full cover", "Make the QR
    code"); `showFreePreviewsOn` brings them back if the deployment makes previews after all. Its FAQs and
    `/docs/ai-images` say how long a background drawn for the account is kept, not a preview. **SITE-R7:** a missing
    AI image answers "Image not found. It was deleted, or it has expired." **SITE-R4:** a free preview that failed
    after the model ran (it stays counted) says so instead of "try again"; the per-page 429 says "You have used
    today's free preview for this page."
  - **OPS-1, the guard holds deploy 3's site too.** `AI_ENABLED = "false"` on the branch passed the guard and
    `check:golive`, yet `deploy:production` still built `ai` with `SITE_AI_INDEX=on`: the AI pages, indexed, and the
    AI legal text, before the owner's confirmation and the migration. `deploy3Problems` (`scripts/deploy3-guard.ts`)
    now also reads `package.json`: while `deploy:production` builds `ai`, it refuses unless `DEPLOY3_MIGRATION` is
    set, whatever `AI_ENABLED` says, and says that the switch alone does not make it deploy 2. The soft off of
    GO-LIVE.md section 12 step 10 runs with `DEPLOY3_MIGRATION=0009_ai.sql` while the guard is still there.
  - **OPS-2:** GO-LIVE.md sections 4, 6 and 9b and GO-LIVE-PAID.md no longer tell anyone to apply every pending
    migration before another deploy: a migration is applied before the deploy whose code needs it, and until deploy 3
    the only pending one, `0009_ai.sql`, waits for deploy 3. The first round's changelog entry below said they no
    longer did; it is corrected.
  - No new legal wording: a credit hold is part of counting usage against the plan, which the privacy policy already
    names, and the other changes are of the site, the docs and the runbooks.

- **2026-11-30: Deploy 3 review fixes: credit held before AI calls, billed outputs counted, free-preview wording
  follows Turnstile, golive guard, runbook (prepared, not deployed).** A review of deploy 3's commit in three lenses
  (money, legal, deploy) confirmed 15 findings; each is fixed here, or, for legal wording, left as a draft for Ahmad.
  Nothing is deployed, nothing is migrated, and no legal page changed.
  - **MONEY-1, the credit held before the model call** (blocking). The credit was checked before the model call and
    taken after it, so with 1 credit left, parallel requests each passed the check and each paid for a generation
    that only one of them could charge. Now `holdAiCredit` (`src/ai/service.ts`) holds `AI.creditsPerImage` before the
    first model call, also when a background is reused: one conditional `INSERT` into `tool_usage` (`ai-hold:{account}:...`,
    `HOLD_CREDITS_SQL` in `src/lib/quota.ts`) that succeeds only while every live hold of the account, this one
    included, fits in what a charge could take now (the allowance left when it pays, plus usable top-ups). The charge
    deletes the hold in the batch that takes the credit, under the take's own condition; every other ending releases
    it, and a hold left by a stopped Worker stops counting after `AI.creditHoldMs` (5 minutes) and goes with the daily
    cleanup. (Round 2 below: the work now runs in `waitUntil`, and a hold whose request called the model lasts a day; round 3 shortened that to 5 minutes.) A refused hold answers the same 402 as before (`quota_exceeded`, or `ai_credits_required` where only
    top-ups pay). `assertCanPay` stays only where no model is called (`HEAD` of a signed cover, starting or resuming a
    batch). A cover with a fixed id (signed cover URLs, bulk items) is also claimed before anything is made
    (`claimCover`, `ai-making:{id}`): other requests for it call no model, wait for the holder's cover and get it at
    no charge, or answer 402 when the account cannot pay, or 503 `ai_busy` (`details.reason` `cover_in_progress`,
    `Retry-After`); a bulk item that gets that 503 is retried later without using an attempt. Left out: a charge
    that is not an AI image (a card, chart or PDF) does not look at holds, so one that takes the last credit while
    an AI image is being made makes that image's charge fail (402), at most one generation per credit spent that way.
  - **MONEY-2, billed outputs counted.** A model call that answered with no image, an image that is not base64, or
    one that is neither JPEG nor PNG was billed by Cloudflare but counted nowhere. It is now a `BilledModelError`
    (`src/ai/provider.ts`, still 502 `ai_unavailable`, no credit taken): its estimate counts against the daily budgets,
    the account's daily image stays counted, and a free preview is not given back for it. A check call that runs out
    of time after a good generation counts its estimate too, and so does a timed-out upload check.
  - **MONEY-3, Turnstile test values.** In production, `freePreviewsReady` (`src/ai/limits.ts`) counts Cloudflare's
    test site keys and secrets as none, and `check:golive` refuses a test site key under `[env.production.vars]`
    (`goLiveTurnstileProblems`).
  - **DS-4, before the migration.** `assertAiTables` (`src/ai/storage.ts`) reads the six tables of `0009_ai.sql` once
    per isolate before a free preview is checked or counted, before a credit hold and before every model call; without
    them every AI route answers 503 `not_configured`, on or off, and any other "no such table" error on the AI routers
    becomes that 503 too (`src/routes/ai.ts`), not 500.
  - **SITE-1, free-preview wording follows Turnstile** (blocking). Production's build said in many places that the
    AI previews are free and need no account, but deploy 3 goes out without Turnstile, when no free preview exists.
    New build setting `SITE_AI_FREE_PREVIEWS` (`scripts/build-site.ts`; README "Build-time settings for the site"):
    `deploy:staging` sets `on`, `deploy:production` `off`. Off, the three AI pages, `/docs/ai-images`, the API
    reference's `turnstile_failed` row, the credits FAQ, the checkers' "Generate a cover" link
    (`site/partials/ai-cover-cta.html`) and the home page say that each AI image needs an account and a credit;
    `/tools` lists no AI tool; the AI tiles are labelled "credits" (`freeNeeds` in `site/tools.catalog.ts`), and the
    home page's legend adds that the Free plan's images do not pay for AI images. The checkers' cover link also
    follows `/api/config` at run time (`matchCoverCta` in `og-checker.js`). Builds without `ai` are unchanged byte for
    byte.
  - **SITE-2:** the bulk blog covers FAQ "What is kept" matches draft 8 (a job and its items, with the links and the
    feed address, are kept until the account is deleted). **SITE-3:** "What counts as an image?" (pricing, home page,
    API reference, limits) has an AI rule: an AI image counts 1 image, paid from Starter and Pro monthly images or
    top-ups (the Free plan's monthly images do not pay), and a refused or failed one counts nothing.
  - **DS-1, emergency deploys before deploy 3.** `check:golive` runs the guard's own test (`goLiveDeploy3Problems`),
    so it refuses while `AI_ENABLED` is `"true"` in production unless the shell sets `DEPLOY3_OWNER_CONFIRMED` and
    `DEPLOY3_MIGRATION`, and prints what to do instead. GO-LIVE.md section 12 ("Another production deploy before
    deploy 3"), GO-LIVE-PAID.md, GO-LIVE-WHOP.md and section 11c say that any other production deploy before deploy 3
    is built from deploy 2's state, a git worktree at `6779ffa` plus the one change, or is a rollback. (Sections 4, 6
    and 9b still told readers to apply pending migrations before another deploy; round 2 below corrects them.)
  - **DS-2, the way back.** Once production holds any AI image, batch or report, the way back is the soft off
    (`AI_ENABLED` `"false"`, keeping `ai` and the AI legal text and the read-only dashboard tab); the rollback to
    deploy 2 is only for a broken Worker, followed at once by the soft off, and its three consequences are written out
    (GO-LIVE.md section 12 step 10, GO-LIVE-AI.md "Fast off" and "A bad deploy").
  - **DS-3:** `tests/node/deploy3-golive.test.ts` reads `wrangler.toml` the way `src/ai/budget.ts` does: production may
    set no budget above 200,000 and 20,000 (or one the Worker ignores), staging keeps 20,000 and 2,000. The docs that
    said `tests/ai-turnstile-off.test.ts` read `wrangler.toml` were corrected.
  - **DS-5, DS-6:** section 12 runs staging before the production migration, then the read-only migration list,
    `0009_ai.sql`, the guard's variables and the deploy at once; step 5 names the "Report this QR code" route, which
    deploy 2's Worker opens as soon as the tables exist.
  - **RUNBOOK-1:** section 12 step 1 (c): Ahmad decides in writing whether privacy section 11 and terms section 12
    call for an email to account holders before deploy 3 (after a read-only count of the recipients); if yes, the
    effective day is `updated.ai`, and the decision goes into this changelog.
  - **LEGAL-1, LEGAL-2:** new legal wording only as drafts for Ahmad, not in the legal pages: draft 13 (a "Report
    this QR code" report passes through Resend to the support mailbox) and draft 14 (how long it stays there) are
    needed before deploy 3; draft 15 (a refused QR link keeps the signed-in account's id) and draft 12 (the cookies
    section's Turnstile sentence) are optional (GO-LIVE.md section 12 step 1 (d)). Section 9 says the support mailbox
    receives AI abuse reports.
  - **Docs:** `/docs/ai-images` and `openapi.yaml` document the 503 `ai_busy` of a signed cover that another request
    is still making. README (status, tests, switch rows, Turnstile, build settings, "How images are counted"),
    GO-LIVE.md section 12 (the numbers table, the runbook), GO-LIVE-AI.md, GO-LIVE-PAID.md, GO-LIVE-WHOP.md.
  - **Tests:** new in `workerd`: `tests/ai-credit-hold.test.ts`, `tests/ai-billed-output.test.ts`,
    `tests/ai-migration-lag.test.ts`; new in Node: `tests/node/deploy3-golive.test.ts`; the production pins of
    `production-site`, `ai-site`, `home-tools`, `site-features`, `site`, `whop-site`, `charts-site` and
    `helpers/production-switches.ts` under `tests/node/` updated for `SITE_AI_FREE_PREVIEWS=off`.
  - **Checked** (2026-11-30, not deployed): typecheck; `npm test` (Workers 105 files, 2956 passed, 1 skipped; Node 45 files, 959
    passed); smoke (114 checks); `check:golive` exits 1 without the two variables and with `DEPLOY3_MIGRATION=0009_ai.sql`
    alone (the owner's confirmation is missing), and 0 with both. The site built with `deploy:production`'s settings
    (build only) has the same 3,855 files as deploy 3's commit; 17 of them changed (the three AI pages, the six
    checkers, `/tools`, the home page, pricing, `/docs/ai-images`, `/docs/api`, `/docs/limits`, `openapi.yaml`,
    `og-checker.js`), none of them legal. It offers no free AI preview anywhere but in the approved privacy text (draft
    12 is the owner's to approve), has drafts 8 and 9 once each, "Last updated: 30 November 2026" on the terms and the
    privacy policy, and no unresolved `[[...]]` token; staging's build keeps the free-preview wording.
    `site/content/terms.md`, `privacy.md` and `refund.md` are unchanged since deploy 3's commit. Not checked: anything
    on Cloudflare (no deploy, no migration), the pages in a browser.

- **2026-11-30: Tool rollout, deploy 3: the OG image generator, bulk blog covers and AI QR code art in production
  (prepared, not deployed).** Ahmad's words: "Deploy 3: numbers approved (Workers AI, 1 credit per image, Free plan
  images don't pay, 3 previews per IP per day, $2.20 daily global cap, 100 per account per day). Lower the staging AI
  cap. Drafts 8 and 9 approved. AI pages may be indexed. I allow migration 0009_ai.sql to be applied once, at deploy 3
  only. Do not deploy 3 until I confirm Whop's rules on AI images and do the phone QR scan." Nothing is deployed and
  nothing is migrated; the runbook is GO-LIVE.md section 12.
  - **Switches and build.** `[env.production.vars]`: `AI_ENABLED` `"false"` to `"true"`, with a comment that
    `0009_ai.sql` comes first; no budget variable (the defaults are the approved numbers), no Turnstile key, nothing
    Whop or Paddle, and staging keeps its lower budgets (20,000 and 2,000, set earlier the same day). `deploy:production`
    builds `SITE_FEATURES=previews,localpdf,apidocs,whop,linkcards,charts,integrations,pdf,batch,toolkit,email,ai SITE_PDF=on SITE_AI_INDEX=on SITE_WEB_RISK=off`,
    `check:golive` still first. `SITE_WEB_RISK=off` is new: with `ai` in production's build, a `SITE_WEB_RISK=on` left
    exported in the shell would otherwise print the Web Risk text of the privacy policy, and production has no
    `WEB_RISK_API_KEY`. Production's site is now staging's, page for page, but for the four AI pages, which it indexes.
  - **The approved numbers**, all defaults of `AI` in `src/config.ts` that production does not override:
    `creditsPerImage` 1, `freePlanAllowance` `false` (402 `ai_credits_required` unless Starter, Pro or top-up images
    pay), `freePreviewsPerIpPerDay` 3 (and 1 per page), `dailyNeuronBudget` 200,000 estimated neurons a day (about
    $2.20; 503 `ai_busy` until 00:00 UTC once reached), `freeDailyNeuronBudget` 20,000 and `maxImagesPerAccountPerDay`
    100. `tests/ai-turnstile-off.test.ts` checks these defaults, and the Worker's answers with production's variables
    as the test writes them (AI on, no Turnstile value, no budget variable); it does not read `wrangler.toml`.
    `tests/node/deploy3-golive.test.ts` (added after the review) reads it: production sets no budget above the defaults,
    and staging keeps 20,000 and 2,000.
  - **Free previews fail closed without Turnstile** (`src/ai/limits.ts`). Production has no Turnstile yet, and every
    free AI preview needs a passed check. Before, a preview without a token answered 403 `turnstile_failed`, asking for
    a check the page could not show, and one with the pages' placeholder token 503 "Free AI previews are not set up on
    this deployment yet."; both refused, but the pages then said "The AI image tools are not switched on here yet.",
    which is not true with `AI_ENABLED` on. Now a deployed Worker without both `TURNSTILE_SITE_KEY` and
    `TURNSTILE_SECRET_KEY` answers every free preview 503 `not_configured` with `details.reason`
    `turnstile_not_configured` and the message "Free AI previews are not available on this site yet: each one needs
    the check that you are a person, which is not set up here yet. Signed in, you can still make full-size AI images
    with credits.", before the token, the counts, the budgets or the model (`wrangler dev` and the tests are unchanged:
    any token passes there). `/api/config` gains `ai.free_previews`; the three tool pages then show a notice
    ("Free previews are not available here yet: ...") instead of the check, the cover and QR pages' button makes the
    full-size image with credits when signed in (or leads to the sign-in), and the bulk page hides its preview
    button. `/docs/ai-images` says so too, and its "What is kept" matches draft 8. Paid images never asked for
    Turnstile and still do not. Not driven in a browser this time; the scripts' logic is checked in Node.
  - **Legal: drafts 8 and 9, word for word.** Privacy policy section 5 (feature `ai`): "- **AI batches:** the items of
    a batch are kept with the batch." became "- **AI batches:** a batch and its items (the titles, descriptions and
    links, and the address of its feed) are kept until your account is deleted." and "- **Signed cover URLs:** for
    each one we count, a record that it was counted (your account id and a one-way hash, no text from the cover), kept
    for [[ai.signedCoverChargeDays]] days from that count so it is not counted again, and deleted with your account."
    The new token `[[ai.signedCoverChargeDays]]` (`scripts/ai-site-tokens.ts`) prints `AI.signedCover.chargeMemoryDays`,
    400. Terms section 4b, after the QR caveat: "A background drawn by the model may look like pictures it draws for
    other people, and we do not promise that it can be protected by copyright." `updated.ai` 2026-11-30 on both
    pages (was 2026-11-28), so production still shows 30 November 2026; to be raised to the deploy day if later.
    Nothing else in the legal pages changed.
  - **Tests**, production pins updated on purpose, deploy 2's build kept as the state before deploy 3 (and the way
    back): `tests/node/helpers/production-switches.ts` (`AI_ENABLED` `"true"`, `ai`, `SITE_AI_INDEX=on`,
    `SITE_WEB_RISK=off`, `DEPLOY_2_BUILD_ENV`), `production-site` (the four pages and 17 files, the old pages `ai`
    changes, the ten OpenAPI paths, the sitemap, the hub, staging's site page for page; the AI-absence checks moved to
    deploy 2's build), `legal-pages` (the exact `ai` blocks, drafts 8 and 9 once each, deploy 2's text pinned on its
    build), `ai-site`, `home-tools`, `site-features`, `whop-site`, `charts-site` and `v3-site` under `tests/node/`;
    new `tests/ai-turnstile-off.test.ts`.
  - **Docs:** README (status, switch rows, Turnstile, build settings), GO-LIVE.md section 12 (the runbook) and sections
    4, 6, 9b, 11 and 11a, GO-LIVE-PAID.md, GO-LIVE-AI.md (Whop's rules in place of Paddle's for production).
  - **Checked** (2026-11-30, not deployed): typecheck, `npm test` (Workers 2928 passed, 1 skipped; Node 935 passed),
    smoke (114 checks) and `check:golive` passed. The site built with `deploy:production`'s variables (build only)
    has 56 pages; the four AI pages carry no `noindex` and are in `sitemap.xml`; the terms and the privacy policy say
    "Last updated: 30 November 2026"; drafts 8 and 9 appear once each, word for word, and the new token prints 400;
    against deploy 2's build the legal pages differ only by the `ai` blocks with drafts 8 and 9, the refund policy not
    at all. Not checked: anything on Cloudflare (no deploy, no migration), the pages in a browser.

- **2026-11-30: Tool rollout, deploy 2: HTML to PDF, the invoice and certificate generators, the PDF
  toolkit API, bulk documents and email images in production, with hard caps on free use; deployed
  2026-11-30.** Ahmad's words: "Any use that costs us money must draw on the Whop plans or credits
  (Starter, Pro, top-up). Give free users only a small free allowance with a hard daily cap." Then:
  "Deploy 2 caps: approved. 10 free PDFs a day per network plus a 20-minute daily free browser cap,
  failed renders on paid accounts 20 and 40. Free plan images keep paying for PDFs, so draft 11 is not
  needed." "Turnstile: I'll get the widget created and send you the site key. Prepare deploy 2 to use
  it, but deploy 2 may go out without it, relying on the caps." "Deploy 2 legal: approved, the existing
  text plus file drafts 1, 7 and 10." What a render costs, as they were told: Browser Run $0.09 per
  browser hour after 10 included hours a month; 0.23-1.2 s per PDF measured on staging, so about
  $0.000006-$0.00003 per PDF; a print that cannot finish takes about 61 s, or $0.0015.
  - **Switches and build.** `[env.production.vars]`: `PDF_ENABLED`, `BATCH_ENABLED`,
    `PDF_TOOLKIT_ENABLED` and `EMAIL_FIELDS_ENABLED` `"false"` to `"true"` (HTML to PDF, the invoice
    and certificate generators and the PDF API share `PDF_ENABLED`); `AI_ENABLED` stays `"false"`,
    `LINK_CARDS_ENABLED` and `CHARTS_ENABLED` stay `"true"`; nothing Whop or Paddle, no binding, no
    secret and no staging setting changes. `deploy:production` builds
    `SITE_FEATURES=previews,localpdf,apidocs,whop,linkcards,charts,integrations,pdf,batch,toolkit,email SITE_PDF=on`.
    Against deploy 1's build it adds eight pages (`/docs/pdf`, `/tools/html-to-pdf`,
    `/tools/invoice-generator`, `/tools/certificate-generator`, `/guides/html-to-pdf-n8n`,
    `/guides/html-to-pdf-zapier-webhooks`, `/guides/invoice-pdf-from-stripe-webhook`,
    `/guides/personalized-email-images`) and five files (`pdf-tools.js`, the dashboard's Bulk tab:
    `dashboard-bulk.css`, `dashboard/bulk.js`, `dashboard/bulk-helpers.js`, `dashboard/csv.js`);
    `/docs/bulk`, `/docs/pdf-tools` and `/docs/email-images` lose their notice; the sitemap gains those
    eleven pages; the home page gains six tiles (`email-images`, `pdf-toolkit`, `html-to-pdf`,
    `invoice-generator`, `certificate-generator`, `bulk-documents`) and its PDF documents column;
    `/tools` and the footer gain the three free PDF tools; `openapi.yaml` gains 17 paths (`/v1/pdf`,
    `/v1/batches`, `/v1/certificates`, `/v/...`, `/v1/pdf-tools/...`, `/i/...pdf`).
  - **Caps** (`PDF` in `src/config.ts`; pages and docs print them through tokens). The free PDF tools
    (`POST /api/tools/pdf`, also the dashboard's Bulk preview) keep `toolPdfsPerHour` 5 per network
    and clock hour and gain `toolPdfsPerDay` 10 per network (IPv4 address or IPv6 /64, the same client
    key) and UTC day (`src/pdf/limits.ts`: a second D1 counter `pdftd:<client>:<day>` next to the hour's,
    counted atomically after the hour let the PDF through, never given back when the print fails,
    exactly as the hour's; it expires at 00:00 UTC and the daily cleanup deletes it). Past it: 429
    `rate_limited`, "You have made the 10 free PDFs for today, the daily limit of the free PDF tools
    (days end at 00:00 UTC). Try again in ..., or use POST /v1/pdf with an API key.", `Retry-After` to
    00:00 UTC, `details` `{ limit, period_seconds: 86400 }`; with the hour and the day both used up, the
    day's answer. New token `[[pdf.toolPdfsPerDay]]` on the three tool pages, `/docs/pdf`, the pricing
    page and the terms. `freeBrakeBudgetMultiple` 5 to 1: free-tool and Free-plan renders stop once
    their browser time of the last 24 hours passes one daily budget (`dailyBrowserMsBudget`, 20
    minutes): about $0.03 a day at most, 10 browser hours a month, the amount included; the brake's message and the docs
    say "their daily allowance of browser time" instead of "far more than usual".
    `maxFailedRendersPerDay` `{ free: 20, paid: 200 }` to `{ free: 20, paid: 20 }` and
    `maxFailedSignedRendersPerDay` `{ free: 40, paid: 400 }` to `{ free: 40, paid: 40 }`: one account's
    failures cost at most 60 x 61 s, about one browser hour or $0.09 a day, on any plan (ten hours
    before, on a paid plan); `/docs/pdf`, its limits table and `openapi.yaml` say "20 per UTC day on
    every plan" (`failedRendersPerDayText` in `scripts/build-site.ts`). The free allowance as set: 5
    PDFs an hour and 10 a day per network, inside 20 minutes of free browser time a day for all free
    use together; Free accounts' API PDFs keep counting against their 100 monthly images.
  - **Legal** (existing text plus drafts 1, 7 and 10, word for word). Production now prints the pdf,
    batch, toolkit and email blocks of the terms and the privacy policy, which staging has. Draft 1: a
    privacy paragraph after the card images one, "The images of a PDF document, such as the logo
    address you enter in the invoice or certificate generator, are downloaded in the same way before
    it is printed." Draft 7: the toolkit row and retention line name "the values you send with them
    (such as form entries, stamp text and passwords)" and "the values sent with them". Draft 10: the
    terms say "at most [[pdf.toolPdfsPerHour]] PDFs per hour and [[pdf.toolPdfsPerDay]] per day from
    one network"; the privacy policy's free PDF tools row "for the current hour and day (UTC)" (the
    Open Graph checker's row keeps "for the current hour") and its retention line "is kept until the
    end of that hour, and the daily count until the end of that day (UTC)". Dates: `updated.pdf`,
    `updated.batch`, `updated.toolkit` and `updated.email` 2026-11-30 on both pages; production still
    shows 30 November 2026 on both and 29 November on the refund policy, which is unchanged;
    `legalUpdated` stays 2026-11-25.
  - **Turnstile, prepared, not switched on:** production has no `TURNSTILE_SITE_KEY` and no
    `TURNSTILE_SECRET_KEY`, and deploy 2 went out without them. Checked in the code: with neither
    (deploy 2 as deployed) nobody is asked; with only the site key deployed nothing changes for
    visitors (the Worker asks only when the secret is set, and the AI pages that read the key are
    off); with both, the checker and the preview pages
    ask from the 6th check in an hour and the free PDF tools and the Bulk preview from the 3rd PDF. The
    one-line change and its order are in "Turnstile" and GO-LIVE-PAID.md step 2.
  - **Checked against production before the deploy:** the `{{open}}` pre-check of GO-LIVE.md 11c ran
    on production on 2026-11-30 and returned 0 rows; the one production account is a Free account.
    Production already has the `BROWSER` binding, the queue and migrations `0006`-`0008`.
  - **Tests:** the production map (`tests/node/helpers/production-switches.ts`) has the four switches
    `"true"` and the new build; the production pins of `production-site` (deploy 2's pages, files,
    sitemap URLs, tiles, OpenAPI paths and footer, with deploy 1's build kept as the state before),
    `production-docs-claims` (production now says what staging says; deploy 1's build keeps the other
    wording), `legal-pages` (the exact pdf, batch, toolkit and email lines and drafts 1, 7 and 10, as
    `PDF_TERMS` ... `EMAIL_PRIVACY` plus the no-pdf swaps; deploy 1's text still pinned against
    `89270a7`), `home-tools`, `site-features`, `whop-site`, `v3-site` and `pdf-site` say what
    production now publishes; AI stays out everywhere. New Workers tests in `tests/pdf-tools.test.ts`:
    the 11th PDF of a UTC day from one network is refused with the day's message while the hour has
    room, another network is not affected, the next UTC day allows again, the hour still applies
    first and its refusals use nothing of the day, a failed print (Browser Run 500 or browser 422)
    stays counted in both, Turnstile's give-back leaves the day alone, and the day's row expires at
    00:00 UTC. Checked before the commit:
    typecheck, `npm test` (Workers 2918 passed, 1 skipped; Node 926 passed), smoke (114 checks) and
    `check:golive`.
  - **Review fixes (2026-11-30, before the deploy):** a request that the hour's atomic count refuses
    looks at the day again, so when the PDF that took the hour's last place also took the day's, the
    answer is the day's (Retry-After to 00:00 UTC) instead of the hour's; the counts do not change. New
    Workers tests: four requests sent together for the day's last PDF give one 200 and three 429s with
    the day's answer, five calls of the limit at once let one through, 23:59:59.999 UTC is refused
    ("1 minute") and 00:00:00.000 allowed, and the hour and the day filled by another request between
    the look and the count give the day's answer. The free PDF tools' fallback message (shown only when
    the server sends none) says "a few PDFs per hour and per day"; the dashboard's Bulk preview adds
    "The preview is optional: you can still start the batch." to a 429, since the free tool's limits
    apply to signed-in accounts too. The Bannerbear and Vercel OG comparisons say "four fixed sizes"
    (they still said three after deploy 1's terms said four). Left as they are: the tool pages' "after
    a few you may be asked to confirm you are a person" (true once the Turnstile secret is set), and
    top-up holders on the Free plan under the brake (above, "Free use, capped"), for Ahmad to decide.
    Checked: typecheck, `npm test` (Workers 2920 passed, 1 skipped; Node 926 passed), smoke (114
    checks) and `check:golive`.
  - **Deployed:** `npm run deploy:production` at 10:19:54 UTC from commit `d509abd`, Worker version
    `269d8f7f-bf0f-4d7c-9376-6b996659b5ea`; staging `cb70e5d1-085a-4918-9451-842d82dcacf5`. Before the
    deploy: typecheck, `npm test` (Workers 101 files, 2920 passed, 1 skipped; Node 43 files, 926
    passed), smoke (114 checks) and `check:golive`; production's D1 has migrations `0001`-`0008`
    applied, and only `0009_ai.sql` is pending (deploy 3; not applied). On staging
    `check:deploy --checkout closed` passed and a free HTML to PDF answered a 1-page PDF; after the
    production deploy `npm run check:deploy -- https://linktocard.com --checkout open` passed and the
    live checks in "Status" held. Not checked, as each needs an API key of Ahmad's account: a PDF
    through `POST /v1/pdf`, a real batch, a toolkit merge and an email-image URL with `open`. Left for
    Ahmad, as before: top-up holders on the Free plan under the free brake, and timeouts that engage
    it ("Free use, capped"). The way back is `a94fefcc-4dd2-4277-9b65-0ac75675277f` (deploy 1).

- **2026-11-30: Tool rollout, deploy 1: cards from links, chart images and the Zapier, Make and n8n
  docs page in production; deployed 2026-11-30** (Ahmad's words: "Approved: turn on all 12 staging
  tools in production, in three deploys"). Deploy 1 is the three tools that need neither Browser Run
  nor Workers AI. In `wrangler.toml` `[env.production.vars]`: `LINK_CARDS_ENABLED` `"false"` to
  `"true"` (`POST /v1/cards/from-url` and signed `/v1/link/...` URLs) and `CHARTS_ENABLED` `"false"` to
  `"true"` (`POST /v1/charts`, signed `/v1/chart/...` URLs and the free chart maker's
  `POST /api/tools/chart`). In `package.json` `deploy:production`: the site build
  `SITE_FEATURES=previews,localpdf,apidocs,whop,linkcards,charts,integrations SITE_PDF=off`. Compared
  with the production build before it (`previews,localpdf,apidocs,whop`), that build adds six pages
  (`/tools/chart-maker`, `/tools/pie-chart-maker`, `/tools/bar-graph-maker`,
  `/tools/line-graph-maker`, `/docs/charts`, `/docs/integrations`) and the chart maker's script and
  stylesheet; `/docs/link-cards` loses its "Not switched on yet" notice; the sitemap gains those seven
  pages; the home page gains the tiles `link-cards`, `chart-images` and `workflows`; `/tools` gains its
  Charts block; the docs index and navigation, the API, limits, quickstart, signed-URL, templates and
  frameworks docs, the pricing page's counting rules and `openapi.yaml` (four paths) gain what the two
  tools add; and the terms (two blocks) and the privacy policy (three cards-from-links blocks and the
  chart maker row) print text that staging already has. Ahmad approved that text and drafts 2 to 6 of
  the review file ("Deploy 1 legal: approved, the existing text plus file drafts 2, 3, 4, 5 and 6 (four
  fixed sizes), with today's date on Terms and Privacy"): the page's image in the cards-from-links row;
  the charge record of an API or signed chart in privacy section 5 (account id and a one-way hash, kept
  `CHARTS.chargeMemoryDays` days, deleted with the account); a terms paragraph in section 2 on what chart
  images are and one in section 6 on how they count (once per chart and format, redrawn without counting
  while the record lasts; the free pages count and store nothing); and "four fixed sizes" instead of
  "three" in every build (there are four card sizes). Dates: `updated` of `terms.md` and
  `updated.charts`/`updated.linkcards` of `privacy.md` are 2026-11-30, so production's terms and privacy
  policy show 30 November 2026; the refund policy keeps 29 November. At their request the integrations
  page no longer names the n8n package (`n8n-nodes-linktocard` is not registered on npm yet; a test in
  `v3-docs-draft` keeps the name out until it is published). Also at their request, staging's own Workers
  AI budgets are lower than production's: `AI_DAILY_NEURON_BUDGET = "20000"` and
  `AI_FREE_DAILY_NEURON_BUDGET = "2000"` under `[env.staging.vars]` (about $0.22 a day at most).
  `PDF_ENABLED`, `EMAIL_FIELDS_ENABLED`, `BATCH_ENABLED`, `PDF_TOOLKIT_ENABLED` and `AI_ENABLED`
  stay `"false"`, and nothing Whop or Paddle, no binding and no secret changes. The invoice and
  certificate generators moved from deploy 1 to deploy 2: they render PDFs with Browser Run and share
  the `pdf` site feature and `PDF_ENABLED` with HTML to PDF, so they go on together with PDF documents.
  Tests: `tests/node/helpers/production-switches.ts` holds each switch's production value and the
  production site build, one entry per switch, so deploys 2 and 3 change one entry each; the tests that
  pinned every tool switch to `"false"` in production read it (`wrangler-v3`, `forbidden-deps`,
  `v3-site`), and the production pins of `production-site`, `production-docs-claims`, `legal-pages`
  (the exact linkcards and charts blocks), `home-tools`, `charts-site`, `site-features`, `ai-site` and
  `whop-site` say what production now publishes. One sentence of `/docs/link-cards` names email images
  ("`open` (the open fields of email images) is not accepted on link URLs"), which stay off: allowed
  word for word in `production-site`. Checked before the commit: typecheck, `npm test` (Workers 2911
  passed, 1 skipped; Node 918 passed), smoke (114 checks) and `check:golive`. Deployed after Ahmad's OK of
  the legal text (above): `npm run deploy:production` at 08:55:55 UTC from commit `c94badf`, Worker
  version `a94fefcc-4dd2-4277-9b65-0ac75675277f`; staging `68662097-e4d6-4e7b-8d0d-656fe03ed686`. Before the deploy:
  typecheck, `npm test` (Workers 2911 passed, 1 skipped; Node 919 passed), smoke (114 checks) and
  `check:golive`; after it `check:deploy --checkout open` passed and the live checks in "Status" held.
  The way back is `d04edfe7-8c3d-4b81-8029-df4df93da0d0`.

- **2026-11-30: "an account it names", not "the account it names"** (Ahmad's words: "Yes, change
  'the account it names' to 'an account it names'"), in privacy policy section 5's item on our Whop
  alerts: a pending-cancel alarm can name several accounts, and each one's deletion removes the alarm.
  Same in GO-LIVE.md sections 7 and 8 and the README. `updated.whop` stays 2026-11-30. Deployed from
  commit `dfdede5` after typecheck, `npm test` (Workers 2911 passed, 1 skipped; Node 911 passed), smoke
  and `check:golive`: staging `ba4f05d0-94d1-4b59-bf30-c45a07b52177`, production
  `d04edfe7-8c3d-4b81-8029-df4df93da0d0` at 07:05:36 UTC (`check:deploy --checkout open` passed,
  `/privacy` live with "an account it names"). The way back is `50bb6bf1-b41c-4680-9dd1-0c18a94c59c6`.

- **2026-11-30: privacy policy section 5 says how long our Whop alerts are kept** (Ahmad's words:
  "Approved retention sentence with the wider label; add the section 7 step"). One item inside the
  `whop` block, before "Billing records": "Our alerts about Whop payments and memberships: deleted
  from our support mailbox once the matter is handled or the account it names is deleted, and at the
  latest 90 days after the alert was sent." The wider label covers the pending-cancel alarm too. An
  independent review of the draft found it consistent with the rest of the policy (the 90 days match
  the `webhook_events` retention, `src/lib/cleanup.ts`) and not a significant change under section 11.
  It is a manual promise, so GO-LIVE.md section 7 has a weekly step: search the support mailbox for
  the alert subjects, delete handled alerts, alerts naming a deleted account and alerts older than
  80 days, with replies or forwards that quote them, and empty Trash; section 8 (account deletion)
  and section 9 point to it. `updated.whop` of `privacy.md` stays 2026-11-30 (published that day);
  the default and Paddle builds are unchanged. Test: `tests/node/whop-site.test.ts`. Deployed from
  commit `ab8fa14` after `npm test` (Workers 2911 passed, 1 skipped; Node 911 passed), smoke (114
  checks) and `check:golive`: staging `8930f969-516d-4fa7-b69d-2467dbaecdf3`, production
  `50bb6bf1-b41c-4680-9dd1-0c18a94c59c6` at 03:16:40 UTC (`check:deploy --checkout open` passed,
  `/privacy` live with the item). The way back is `140cd4a6-5e36-489d-a9c5-0bafb99b1d67`.

- **2026-11-30: an `error:` alert says the event may not have been applied** (Ahmad's words: "fix the
  alert wording for the case where the event was applied but saving the result failed. Make it say
  'may not have been applied, check the record' instead of 'was not applied'. Do the same for
  first-attempt 'error' alerts, since Whop retries"). An `error:` can come after the event's own
  writes (recording its result, for one), and Whop retries it, so every `error:` email now says "ended
  in an error (error:): it may not have been applied, check the record", that processing the event
  or recording its result failed, and that it may have been applied before the error or by a retry
  since. Its "What to do" starts with checking the record: the event's row (the result of the latest
  attempt; an `error:` there does not mean nothing was applied) and, by its ids, the top-up row of the
  payment (with `refunded_at`) or the account holding the membership (plan, status, `cancel_at`, the
  time of the last event applied), each with its `wrangler d1 execute` command; a `payment.failed`
  gets its row only. For a paid plan, "a buyer may have paid without getting what they bought" stays a
  "may": through our checkout the plan comes from the membership events, not the payment. The
  `ignored:` emails are unchanged (an `ignored:`
  event was deliberately not applied), and so are the subjects, the rate limit and the fields.
  Tests: `tests/whop-alert.test.ts` (a credited top-up and an applied membership whose result failed
  to record, a failure before anything was applied, a `payment.failed`, an `ignored:` email that keeps
  its wording). An independent review rendered every error: and ignored: email of the old and new code
  (1746 cases): no `error:` email says it was not applied, and every `ignored:` email is byte-identical.
  Deployed from commit `d576177` after typecheck, `npm test` (Workers 2911 passed, 1 skipped; Node 910
  passed), smoke (114 checks) and `check:golive`: staging `0565ddf9-9663-47d4-8fb1-7ad488f61a9f`,
  production `140cd4a6-5e36-489d-a9c5-0bafb99b1d67` at 03:04:09 UTC (`check:deploy --checkout open`
  passed; `/privacy` unchanged). The way back is `74355272-98f7-4c83-a884-8683a920da8e`.

- **2026-11-30: an email alert when a Whop payment or membership is not applied** (owner's words:
  "Yes, build the alert: email SUPPORT_EMAIL whenever a Whop payment or membership event for one of
  our plans ends in ignored: or error: (skip dashboard test events with placeholder plan ids,
  rate-limit)"). What alerts and what does not, the rate limit (one email per event id, 20 per UTC day
  per environment; a send that fails in transit is tried once more) and what the email holds: "Billing
  provider switch", "Alert on a payment or membership that was not applied". The webhook's answers are
  unchanged; so are its result strings. Privacy policy: one sentence in Resend's row of section 4,
  inside the `whop` block, so the default build and a Paddle build are unchanged. Ahmad approved it
  word for word ("Approved. Use exactly that sentence in the Resend row, privacy date 30 November
  2026"): "If a Whop payment or membership cannot be applied to an account, an alert with its Whop
  references, the account ID if there is one, and the buyer's email address if known also passes
  through Resend to our support mailbox. It never contains card details." So the email carries no
  account email (the review had added one), and the review's proposed section 5 line on how long an
  alert is kept was not approved and is not published: section 5 states no retention for these
  alerts yet (GO-LIVE.md section 9). `updated.whop` of `privacy.md` is now 2026-11-30, so the Whop
  build dates the privacy policy 30 November 2026 (the terms and the refund policy keep 29 November
  2026). No migration, binding or dependency. Deployed from commit `2bdfcc6`: staging version
  `78065dfa-0b4c-4bc4-84c4-97798c7830be` (02:27:58 UTC, `check:deploy --checkout closed` passed) and
  production version `74355272-98f7-4c83-a884-8683a920da8e` (02:30:26 UTC, `check:deploy --checkout
  open` passed, `/privacy` live with the sentence and the date); the way back is
  `da9c04f6-e856-42ba-81ef-fac04278cf08`. Before the deploy: typecheck, `npm test` (Workers 2907 passed,
  1 skipped; Node 910 passed), smoke (114 checks) and `check:golive` passed; the production build
  differed from `6dbce86`'s only in `privacy.html`, and the default and Paddle builds were unchanged.
  An independent check of the sentence against the code found it true and nothing blocking; its minor
  points: the alert also names the plan, the event type, the reason and the arrival time; an `error:`
  alert goes out on the first failed attempt, and also when only recording the result failed after the
  event was applied (the email then says "was not applied", although a retry or the row shows it was);
  an alert can name the id of an account deleted since its checkout. Open for Ahmad: a retention line
  for these alerts in privacy section 5, and naming the support mailbox's host (GO-LIVE.md section 9).

- **2026-11-29: production sells through Whop.** `npm run deploy:production` at 23:35:56 UTC from
  commit `6dbce86`: Worker `linktocard-production` version `da9c04f6-e856-42ba-81ef-fac04278cf08`
  (was `66f92e43-af32-40b0-b977-cb1c894711f9`, the earlier code with both Whop secrets, set at 23:34:58
  and 23:34:59 UTC; before them `07d4ff54-7e2d-41a6-a037-00114058a34a`). Staging got the same commit
  first (`eb6e1397-0e7a-4477-afc6-1f0142d6a3d6`). `check:deploy --checkout open` passed on both.
  Then, by Ahmad the same evening: staging's webhook and API key deleted in Whop and its
  `WHOP_API_KEY` Worker secret removed (step 3; staging `checkout_open` false); Whop's test
  `payment.succeeded` to the production webhook answered 200 `ignored:unknown_plan` at 23:46:25 UTC
  (check 4); the webhook `hook_rtIroeI9K5hzY` read in Whop: enabled, API version `2026-11-25`, the
  eight events, subaccount events off; the three plans read in Whop: $9/month, $29/month, $8
  one-time, USD, tax-exclusive, hidden from the store page; the real purchase of check 5 skipped for now, their decision ("the first real customer will
  be the test"); the new privacy sentence approved ("keep the new wording"). Paddle unchanged;
  `AI_ENABLED` unchanged (`"false"`).

- **2026-11-29: Whop go-live decisions, recorded before the production deploy** (owner's words: "Whop
  approved, go live"; GO-LIVE-WHOP.md "Before you start"). Ahmad's written answers in the Claude Code
  session the same day:
  - **Account-holder email: skipped.** Their answer: "Skip: it's my own account". Production has one
    account holder (the count query of GO-LIVE-WHOP.md, run on 2026-11-29), Ahmad's own, so the email
    that privacy section 11 and terms section 12 promise before a new processor takes effect would go
    only to them. This is the written decision the checklist asks for; the effective day of the Whop
    text is 2026-11-29 (`updated.whop` of the three legal pages).
  - **Whop tax mode of the live business:** "Whop collects and remits". It covers only the
    jurisdictions Whop supports (seller terms section 6A); tax owed anywhere else stays Ahmad's.
  - **Step 4** is commits `c9424f4` (production `BILLING_PROVIDER = "whop"`, `CHECKOUT_ENABLED = "true"`,
    the `whop` site feature in `deploy:production`) and `215331d` (review fixes: checkout needs
    `WHOP_WEBHOOK_SECRET` as well as the key; `check:deploy --checkout open|closed` checks the
    checkout and the webhook's 401; a Whop member keeps "Manage subscription" while checkout is closed;
    `legalUpdated` stays 2026-11-25 because `updated.whop` dates the Whop text). One sentence was changed
    after Ahmad's staging review: privacy section 2 no longer says payment details "never" reach us,
    because Whop's 2026-11-25 payment notifications include the card type, last four digits, expiry and
    billing address. It now says we never receive the full card number and do not store those details:
    no code reads them, and `webhook_events` keeps no payload. Ahmad approved it the same day ("keep
    the new wording"). `AI_ENABLED` is unchanged (`"false"`).

- **2026-11-29: Whop API version 2026-11-25.** The Whop webhook is registered on the dated API
  version `2026-11-25`, and the Worker now sends `Api-Version-Date: 2026-11-25` on every Whop API
  call (was `2026-11-13-1`). Checked against Whop's OpenAPI spec of that version: the fixtures of the
  eight events are its examples; the webhook reads what it delivers and keeps the older shapes as a
  fallback, logging a delivery on another version. Changed with it: a Starter or Pro payment from
  Whop's store page (production, matched by email) reads its membership from Whop and starts the plan,
  because a 2026-11-25 membership names no email (before, the plan never started when the
  membership's events came first, or when the account already held a billing customer id); a refund
  whose payment total is `null` is measured against the total noted when the top-up was credited
  (before, it was ignored), and refunds before a payment are added up in their own currency;
  renewals recorded as `subscription_update` or charged off-session no longer try to close a checkout
  link. `scripts/setup-whop.md` and `GO-LIVE-WHOP.md` now say to pick API version `2026-11-25` for the
  webhook and how to check it. No migration, no new dependency, no new permission, Paddle unchanged.

- **2026-11-29: Whop billing behind a provider switch** (owner's build request: "Staging only";
  on staging as Worker version `12fe79ed`, checkout closed until the Whop secrets are set). `BILLING_PROVIDER` per environment (`"whop"` in the staging configuration, `"paddle"`
  locally and in production), the Whop checkout created by the Worker (`POST /api/billing/checkout`),
  the webhook `POST /api/webhooks/whop`, "Manage subscription" to the buyer's Whop billing page, the
  dashboard's return page for `?checkout=whop`, and the site feature `whop` (pricing, home page,
  footer, terms, privacy and refund policy name Whop with its true role; `deploy:staging` only). The
  Paddle code, its webhook and its tests are unchanged in behaviour; production's configuration and
  build are unchanged (`BILLING_PROVIDER = "paddle"`, `CHECKOUT_ENABLED = "false"`, no `whop`
  feature). No migration (see "Billing provider switch"), no new dependency. New:
  `src/billing/entitlements.ts` (moved out of `paddle.ts` unchanged), `src/billing/whop.ts`,
  `src/routes/webhooks/whop.ts`, two secrets (`WHOP_API_KEY`, `WHOP_WEBHOOK_SECRET`), the variables
  `BILLING_PROVIDER`, `WHOP_ENVIRONMENT`, `WHOP_COMPANY_ID` and three `WHOP_PLAN_*`,
  `scripts/setup-whop.md` and `GO-LIVE-WHOP.md`. Staging uses the live Whop business and plans, so a
  staging checkout charges real money once `WHOP_API_KEY` is set there. Nothing has run against Whop.
  Where AI was used: all of it: the spec (from Whop's docs and terms read on 2026-11-29), the code,
  tests and docs were written by Claude Code, in parallel lanes; Ahmad reviews before release.
- **2026-11-28: AI image tools on the site, wired to the routes** (staging build only, not deployed to production).
  - **One script per page**, loaded by `scripts:`: `ai-cover.js` (free preview with Turnstile, then
    signed in the full cover from the previewed background, an optional logo upload, a new background,
    the meta tags with a copy button), `ai-qr.js` (free preview, refused links with their reason,
    then the PNG and the SVG; the "Report this QR code" form) and `ai-bulk.js` (a saved or new brand
    preset, a feed or a CSV file, a free preview of one title, the batch's progress, resume and ZIP).
    They share `ai-tools.js`: request builders, the words for every error code, the colour picker,
    Turnstile, uploads. Signed out, a preview survives the sign-in in `sessionStorage`.
  - **"Generate a cover"** in the six link preview checkers, in a `feature:ai` block, shown only when
    the check fails `og_image`, `og_image_reachable` or `og_image_dimensions`; it opens the cover
    page with the `check_id`, and the check's text fills the form. `og-checker.js` and
    `og-platform.js` carry the hook in every build; without the block it does nothing.
  - **Dashboard tab "AI images"** (`dashboard/ai.js`, shown while `/api/config` says `ai.enabled`):
    brand presets with an editor, batches with progress, ZIP, resume and cancel, recent AI images with
    copy and delete.
  - **`openapi.yaml` and `/docs/ai-images`** now match `src/routes/ai.ts`: preset create, read,
    change and delete, batch resume and cancel, 202 for a new batch, `site_name`, the batch and item
    fields, the QR `motif`, and the extra answer fields of covers and QR codes.
  - **Checked** in headless Chromium against `wrangler dev` (mock model): a check of a page with a
    broken `og:image`, "Generate a cover", a preview, 402 `ai_credits_required` on the Free plan
    without top-up images, the full cover with a logo after a local top-up; a QR link refused by the
    security resolver, a shortener and a link without a scheme, a QR preview, the paid PNG and SVG, a
    report; a three-row CSV batch to its ZIP; the dashboard tab; at 1366 and 390 pixels wide. This
    sandbox cannot reach Turnstile or Cloudflare's resolver, so the run answered those two hosts as
    Cloudflare documents them (test keys, blocked test domains).
  - **Where AI was used:** all of it: the scripts, the dashboard tab, the docs and tests and this
    entry were written by Claude Code from the build request and AI-SPEC.md.

- **2026-11-28: AI image tools on the site, static side** (owner's build request "AI image tools on
  Cloudflare": "Staging only until I approve."; staging build only, not deployed to production). The
  Worker side is in `src/ai/` behind `AI_ENABLED` (`"false"` in production). This entry is the site.
  - **Site feature `ai`**, added to `deploy:staging`; `deploy:production` is unchanged, so production
    publishes no AI page, tile, link, sentence, script or OpenAPI path, and its terms and privacy
    policy keep their text and dates (`updated.ai: 2026-11-28` dates the AI text on staging only).
  - **Three tool pages**, each with what it does and how, the form fields of the contract, a
    Turnstile container, a result area, a hidden "Examples" section to fill with real staging
    outputs (an HTML comment says so; nothing is shown until then), a FAQ that says what the tool
    does not do, and the shared `ai-tools.js` (a skeleton: request builders and the `/api/config`
    check) and `ai-tools.css`. The QR page says that the code sits on a solid plate over the AI
    picture, not blended into it. `/docs/ai-images` documents the API, credits, the free preview,
    limits, errors, content rules and retention. Every number comes from `AI` in `src/config.ts`
    through `scripts/ai-site-tokens.ts`.
  - **Build settings** `SITE_AI_INDEX` (noindex and no sitemap entry for the three pages until `on`)
    and `SITE_WEB_RISK` (the privacy policy's Google Web Risk sentence), both off by default.
  - **Elsewhere, with the feature:** three tiles in the Images column ("Free + credits"), an "AI
    images" block on `/tools`, terms section 4b (content rules, uploads, refusal and suspension,
    reports, the QR caveat, the model), the privacy policy's Workers AI, R2, resolver and retention
    text, the AI error rows of `/docs/api` and `openapi.yaml`, and true replacements for the "no AI"
    sentences of the home page, `/docs`, the terms and the Bannerbear comparison.
  - **Checked:** the production build, the build with every feature off and the staging build without
    `ai` are byte for byte the builds of the commit before the AI work (`d4dcd7b`), compared file by
    file. `tests/node/ai-site.test.ts` covers the rest; `GO-LIVE-AI.md` is the production checklist.
  - **Not done yet:** the page scripts against the live routes (until then the forms send nothing;
    without `AI_ENABLED` the pages say the tools are not switched on), the "Generate a cover" button in the six checkers, the bulk
    numbers (feed items, CSV rows, presets per account) until `AI` has them, real examples on the
    three pages, and screenshots. Nothing has run in a browser.
  - **Where AI was used:** all of it, as in "Where AI was used" below: the pages, docs, legal drafts,
    tests and this entry were written by Claude Code from the build request and AI-SPEC.md.

- **2026-11-28: Chart images on the site** (owner decision: "Chart images (API plus free chart
  maker): 1 credit per new chart, repeat views free"; staging build only, not deployed to
  production). The Worker side (renderer, charging, signed URL, API, free endpoint) is in
  `src/charts/` and `src/routes/charts.ts` behind `CHARTS_ENABLED`. This entry is the site.
  - **Site feature `charts`**, added to `deploy:staging`; `deploy:production` is unchanged, so
    production publishes no chart page, link, sentence, script or OpenAPI path
    (`tests/node/production-site.test.ts`).
  - **Four free pages, one script, one endpoint.** `/tools/chart-maker` (opens on a bar chart),
    `/tools/pie-chart-maker`, `/tools/bar-graph-maker` and `/tools/line-graph-maker` share
    `site/partials/chart-maker.html`, `site/public/assets/js/chart-maker.js` and
    `site/public/assets/css/chart-maker.css`, and post to `POST /api/tools/chart`. A table with add
    and remove for rows and series, pasting a tab- or comma-separated block, title, options, size
    presets (one for 600 pixel wide emails), a preview drawn by the server, "Download PNG" from the
    image already shown and "Copy chart JSON". The preview sends at most one request every two
    seconds, the newest input only; a 429 says when it tries again, a refused chart shows the
    server's message and marks the cell, and the last good image stays. Each page has its own text
    on its chart type, how to enter the data, and what the tool does not do. The image is shown from
    a `blob:` URL, which `img-src` already allowed: no change to the Content-Security-Policy.
  - **`/docs/charts`**: the chart JSON with every field, default and limit (tokens from `CHARTS`,
    `scripts/charts-site-tokens.ts`), signed chart URLs with a Node.js signer, `POST /v1/charts`,
    what counts, the Free mark, an email example, errors and what is not supported.
  - **Elsewhere, with the feature:** the "Chart images" tile (Images, "Free + credits"; the catalogue
    has a new `pages` field so the pie, bar and line pages need no tiles of their own), a "Charts"
    block on `/tools`, a counting rule, a section of `/docs/limits`, the chart scopes of the
    rate-limit table (`CHARTS.rateLimitScopes`), a line on `/pricing` and `/docs/api`, the two
    paths in `openapi.yaml`, and one line of the privacy policy, dated 28 November 2026 with
    `updated.charts`, so production's date does not move.
  - **Checked** in headless Chromium against a local `wrangler dev` at 1366 x 768 and 390 x 844:
    typing, editing a cell, pasting a block, switching type, a refused chart, the download (no second
    request), no horizontal scroll on the phone. Not looked at in Safari or Firefox, or on a real
    phone.
  - **Tests:** `tests/node/charts-site.test.ts` (new); `home-tools`, `production-site` and
    `site-features` follow the new feature.
  Where AI was used: written and checked with AI tools (Claude Code). Ahmad decided the feature and
  reviews the published wording before anything goes to production.
- **2026-11-28: The home page leads with every tool** (owner decision: "compact rows in category
  columns", in the look of the old page; not deployed). The first screen of `/` is a grid of tool
  tiles under the one h1, "Every tool, one click away.": a search box, filter chips with counts, a
  legend, and one column per category (Link previews, Images, PDF files, PDF documents,
  Automation). Under it the page is what it was, in the same order and with the same section ids;
  the old headline is now an h2.
  - **One catalogue.** `site/tools.catalog.ts` lists each tool once (name, phone name, one-line
    description, link, column, label, site features, search words, icon); its header documents the
    format. `scripts/tools-site.ts` prints the chips, the grid and the labels from it at build
    time, as the partials `tool-chips`, `tool-grid` and `tool-label-*`. Adding a tool is one new
    entry. The pictograms are our own drawings in `site/tool-icons.ts`; none is another company's
    mark.
  - **A tile follows the build.** It is printed only when every feature of its entry is on and the
    page it links to is published as launched: a docs page that `apidocs` publishes under its "not
    switched on yet" notice gets no tile. A column or chip without tiles is not printed, and the
    counts are counted. Production (`previews,localpdf,apidocs`) lists 11 tools in four columns,
    the staging list 19 in five.
  - **Labels.** "Free": a page that works without an account, at no cost. "Credits": needs an
    account and uses the plan's images, of which the Free plan has a monthly allowance. "Free +
    credits": a free page, plus an API that uses credits. There is no "Paid" label, because every
    tool listed can be used on the Free plan. The "Free only" chip keeps the tools with a free page
    (the first and the third label), the same tools `/tools` calls free.
  - **Zapier, Make and n8n are one tile**, "The API in a workflow step", linking to
    `/docs/integrations`, because the connectors are not published: three tiles named after the
    platforms would have presented three products that cannot be installed yet.
  - **Script and styles.** `site/public/assets/js/tool-finder.js` (about 3 KB) filters the static
    tiles: typing, the chips (`aria-pressed`), "/" to focus, Escape to clear, a polite live region
    and an empty state. The controls are printed disabled and switched on by the script; where
    scripts cannot run they are hidden (`@media (scripting: none)`) and every tile stays. The CSS
    is section 13 of `site.css`, built from the existing tokens, so the dark scheme follows.
  - **Measured in Chromium** at 1366 x 768, 1440 x 900 and 1280 x 720: every tile of the staging
    list is fully on the first screen and no name or description is cut. At 390 x 844, 16 of 19
    are; every chip is on the first screen. Not looked at in Safari or Firefox, or on a real phone.
  - **Tests:** `tests/node/home-tools.test.ts` (new); `site.test.ts`, `production-site.test.ts` and
    `coming-soon.test.ts` follow the new first screen.
- **2026-11-28: The top-up without a subscription** (owner decision: "$8 top-up without a
  subscription: yes, allow it"; not deployed). A Free account can buy the same one-time top-up as
  Starter and Pro: `topUps` is `true` on the Free plan in `src/billing/plans.ts`. Nothing about the
  top-up changed (price, size, validity, used only after the monthly allowance, never billed
  automatically), nothing in Paddle changed (the same `PADDLE_PRICE_TOPUP`, no catalog or webhook
  change), and nothing else about Free changed: an account that buys a top-up stays on Free, with
  the corner mark, 7 cache days, no custom fonts and the Free limits. Whether images paid by a
  top-up should lose the mark is an open question for the owner; it is not built.
  - **What already worked.** The quota engine and the webhook never looked at the plan: a
    completed top-up transaction credited any account, and a Free account with top-up images
    rendered from them. Only the site and the browser refused the purchase.
  - **Browser.** `checkoutAction` (`site/public/assets/js/checkout.js`) and the dashboard's buttons
    (`billingActions`) read `top_ups` of the account's plan from `/api/config` instead of testing
    for the Free plan. A Free account gets "Upgrade to Starter", "Upgrade to Pro" and "Buy top-up".
    The pricing page now stores what a checkout was for, as the dashboard did: before, a top-up
    started on `/pricing` by an account that stays on its plan would have left the return page
    waiting for a plan change.
  - **Messages.** `src/billing/offers.ts` decides what a 402 `quota_exceeded` message and a quota
    email may offer: an upgrade below the highest plan, and a top-up on a plan with `topUps` only
    while checkout is open on the deployment. While checkout is closed, as in production, the 402
    and the emails of a Free account read word for word as before.
  - **Site.** The pages say who can buy a top-up through the tokens `[[topup.plans]]`,
    `[[topup.keepsPlan]]` and `[[topup.keepsPlanShort]]`, computed from `topUps` and `watermark`
    of each plan, so no page names the plans by hand. Checkout is a switch of the Worker, not of
    the build, so each sentence that says a top-up can be bought ends with a hidden note
    (`data-checkout-closed`: "Top-ups are not on sale yet.", and "(coming soon)" right after the
    price on the plan cards) that `site.js` shows while `/api/config` reports no Paddle
    configuration. The pricing page's notice for that state now reads "Paid plans and top-ups are
    coming soon." Like the "Coming soon" buttons, the notes need JavaScript: without it a page
    reads as if checkout were open.
  - **Terms.** Two lines of section 6, in every build, dated 28 November 2026. Free, before:
    "When the monthly allowance is used up, new images are not rendered until the next month: it
    is a hard stop, and there are no charges." Now: "When the monthly allowance and any top-up you
    bought are used up, new images are not rendered until the next month: it is a hard stop, and
    nothing is charged automatically." Top-up, before: "... extra images, available on paid
    plans. ..." Now: "... extra images, available on every plan, Free included. ..." with one
    sentence added at the end: "A top-up adds images only: it does not change your plan, and
    Free-plan images keep their mark." The privacy policy and the refund policy are unchanged.
  - **Tests.** New: `tests/topup-free.test.ts` (through the Worker: a completed transaction
    credits a Free account; at its limit it renders from the top-up, charged to it, with the same
    bytes as a Free image from the allowance; a PDF paid from it as one block, with the Free
    footer line; the 402 and the emails with checkout open and closed; a refund) and
    `tests/node/topup-site.test.ts` (the built pages of the production, staging and all-off
    builds, the hidden notes and `site.js`, the checkout rule and its memo).
    Changed because the rule changed: `tests/email.test.ts`, `tests/api.test.ts`,
    `tests/pdftools-route.test.ts`, `tests/node/site.test.ts`, `tests/node/dashboard.test.ts`,
    `tests/node/coming-soon.test.ts`, `tests/node/legal-pages.test.ts`.
  - **Not verified.** A real sandbox checkout of the top-up by a Free account. The two halves are
    each proven on staging with other accounts (a Free account's first checkout carries its
    account id; a top-up's `transaction.completed` credits), and the tests replay Paddle's
    example event for a Free account. `scripts/seed-paddle-sandbox.md` section 8, step 5 has the
    check ("Buy a top-up without a subscription"), and GO-LIVE.md section 6 the same check for
    live Paddle.
- **2026-11-27: Owner decisions on analytics and the Terms** (deployed to staging, Worker
  `eea07147`, and production, Worker `65d05a46`, the same day; rollback `bb46082a`). Checked live on
  production: in Chromium the beacon loads and reports on every page tried, with no CSP violation,
  no cookie and no storage. Every built page is served byte for byte. The Terms show the
  counterfeit rule and 27 November 2026, and the privacy policy names Web Analytics. The earlier
  production checks still pass, and every switch, `CHECKOUT_ENABLED` included, is still `"false"`.
  - **Web Analytics.** The site's CSP allows Cloudflare Web Analytics, which the zone injects:
    `script-src https://static.cloudflareinsights.com`, `connect-src https://cloudflareinsights.com`.
    It reports to `/cdn-cgi/rum` on the same origin. The privacy policy names it as cookieless
    website statistics in section 2, in Cloudflare's row in section 4 and in the summary, which no
    longer says "we do not use analytics". Section 3 adds the statistics' country as the one use of
    IP addresses beyond security. Its date stays 27 November 2026. Checked in Chromium before the
    deploy, on the pages under `site/public/_headers`: the beacon loads and reports (204) with no
    CSP violation, no console error, no `Set-Cookie` and nothing in local or session storage. It
    reports page addresses and referrers without their query string. On `/v/` pages their own
    no-script policy blocks it, and the browser logs one CSP violation there (`/v/` is left as is).
  - **Terms.** The rule against counterfeit or misleading documents is in every build, dated 27
    November 2026. The suspension on report and "and other files" still wait for PDFs. The four
    `updated.<feature>` dates of the terms are gone: the page's own date is later in every build.
  - **Tests changed because the decisions changed behaviour:** `tests/node/legal-pages.test.ts`
    (production Terms are `89270a7` plus that one line, every legal date, the privacy lines that
    differ from `89270a7`, and new cases for the CSP and the analytics wording),
    `tests/node/site-features.test.ts` (the counterfeit rule is in every build) and
    `tests/node/site.test.ts` (the pinned `script-src`).
  - **Staging.** The two throwaway test accounts of the launch checks were marked for deletion.
    The daily clean-up deletes them with their files and records.

  Where AI was used: written and checked with AI tools (Claude Code) and independent AI
  reviewers. Ahmad decided both changes and reviews the published wording.
- **2026-11-27: Fixes from the live audit of that day's deploy** (deployed to staging, Worker
  `909574bd`, and production, Worker `bb46082a`, the same day; checked live: on both sites every built
  page is served byte for byte, and the legal, docs, `/v/` and revoke answers are the ones above; on
  staging, 10 simultaneous first opens of one value at 24 of 25 slots all got that value, 1 image
  counted, 1 slot taken, and the next value got the default card). An independent audit of the live sites confirmed six issues, and
  each fix was reviewed adversarially:
  - **Terms (F4).** Production had published the counterfeit-documents rule, the "always
    urgent" suspension and "and other files" under the old 25 November date. They are now `pdf`
    text that goes live with PDFs. The production Terms are again the `89270a7` text, and the
    test pins its git blob.
  - **Privacy (F4).** It keeps its two wording changes, which are true in production, and shows
    27 November through a new `updated:` front-matter key. Legal pages show the latest of
    `legalUpdated` and their own dates, so the staging Terms show 26 November for their v3 text.
  - **Docs (F1, F2, F3).** The production `/docs/bulk` and `/docs/pdf-tools` no longer point to an
    OpenAPI description that does not cover them. They state their real rate limits, and the toolkit
    limit comes from `RATE_LIMITS` through `[[toolkit.rateLimit]]`. The bulk preview no longer names
    a free PDF tool that production does not publish.
  - **Verification pages (F5).** The `/v/` "Verification unavailable" page and the not-found page
    without an ID no longer declare a canonical URL or `og:url`.
  - **Revoke routes (F6).** `POST /v1/certificates/{id}/revoke` and `/api/certificates/{id}/revoke`
    check `BATCH_ENABLED` before the rate limiter, key or session, so they answer 503
    `not_configured` while it is off, as `/v1/batches` does.
  - **Daily cap of email images (CHG-1, staging only, since `EMAIL_FIELDS_ENABLED` is off in
    production).** The cap now counts images, not requests. Before, simultaneous first opens of one
    value each held a slot while they rendered, so near the cap some readers of that value got the
    default card. The
    privacy text on staging now says what is kept: one-way hashes per site and day, not a count.
  - **Build.** It refuses `batch` or `toolkit` without `pdf`.

  Tests changed because a decision changed behaviour:
  - `tests/node/site-features.test.ts`: the counterfeit clause is expected in the PDF build only.
    Builds of `batch` or `toolkit` alone now add `pdf`, here and in `v3-site.test.ts` and
    `client-pdf-pages.test.ts`.
  - `tests/node/dashboard-bulk.test.ts`: the pinned revoke route line.
  - `tests/node/v3-site.test.ts`: the email privacy sentence.
  - `tests/email-fields.test.ts`, `email-charge-once.test.ts` and `email-fields-route.test.ts`: the
    storage of the daily cap. No assertion was weakened.

  New tests: `tests/email-daily-cap.test.ts`, `tests/node/legal-pages.test.ts`,
  `tests/node/production-docs-claims.test.ts` and `tests/node/email-daily-cap-privacy.test.ts`, plus
  new cases in `tests/verify-page.test.ts` and `tests/email-fields.test.ts`. Each new file fails
  against the code before the fix. A few cases are regression guards that pass before and after:
  production stays without the email sentence, a raised `legalUpdated` wins, and revocation is
  unchanged with `BATCH_ENABLED` on.

  Where AI was used: the audit, fixes and reviews were written with AI tools (Claude Code); Ahmad
  reviews before release.
- **2026-11-27: Owner decisions after build v3** (deployed to staging and production the same day). Production
  publishes only the approved free pages: `deploy:production` now builds the site with
  `SITE_FEATURES=previews,localpdf,apidocs SITE_PDF=off` (the tools hub, the five one-app preview
  checkers, Merge PDF and Image to PDF in the browser, and the docs pages of bulk documents, the PDF
  toolkit, cards from links and email images, each with a "Not switched on yet" notice, `noindex`;
  the connectors page `/docs/integrations` stays out of production). Two new site features, `localpdf` and `apidocs`, and the
  `unlaunched` front-matter key. Every v3 Worker switch and `PDF_ENABLED` stay `"false"` in
  production; Paddle, the webhook and `CHECKOUT_ENABLED` are unchanged; the connectors are not
  published. Email images are counted once per unique image: repeat opens cost nothing and a copy
  that expired is rendered again uncharged for `EMAIL_FIELDS.chargeMemoryDays` (400 days), recorded
  in `tool_usage` (no migration). The five social starter templates refuse the `email` size
  (1200 x 400) on the server with 400 `invalid_request` / `size_not_supported`, in the API, signed
  URLs, link cards and the dashboard's signing and preview; the dashboard's size picker offers a
  starter only the sizes it is laid out for (`GET /api/templates` sends each starter's `sizes`). The
  verification page's footer is the
  static site's own, with the new tool links. Every other number is unchanged (bulk limits, 1 image
  per started 10 toolkit pages, toolkit limits, certificate price). After review: an email image's
  charge record is written only inside the D1 batch that takes the image, so it exists if and only
  if the image was charged (before, a twin open of a claim that then failed for want of images
  remembered an unpaid image for 400 days, and a failed record write let one image be charged
  twice); the dashboard lists a free re-render as "Not counted (paid before)"; Merge PDF and Image
  to PDF no longer offer "Automate this with the API" where the toolkit is off; and the docs pages
  production publishes no longer send readers to pages it does not publish without saying so (the
  bulk and toolkit pages leave those sentences out; the email page's notice says that its guide is
  not published yet). Tests changed because a
  decision changed behaviour: `tests/email-fields-route.test.ts` (`POST /v1/images` with `blog` at the `email`
  size now expects 400, and inline HTML at that size still 200) and the deploy-script, feature-list
  and front-matter pins of the Node suite; after review, `tests/email-charge-once.test.ts` ("the
  record is written from a paid ledger row only, and restored from one charged before it existed"
  now asserts that a duplicate render writes no record, so an image charged before charge-once is
  charged once more after its row expires), `tests/node/client-pdf-pages.test.ts` (the no-toolkit
  page asserts that the API link is absent instead of present), `tests/node/production-site.test.ts`
  (no exemption for that link) and `tests/dashboard-api.test.ts` (starters carry `sizes`); none was
  weakened. Where AI was used: written with AI
  tools (Claude Code) by two parallel builders (site and cards) and an integration pass that wrote
  the docs and ran every suite, the dry runs and browser screenshots of the production site build;
  Ahmad reviews before release.

- **2026-11-26: Build v3 tools** (not deployed; every new Worker switch is `"false"` in production and
  production deploys build the site with no new feature). Bulk documents from rows through a
  Cloudflare Queue with ZIP downloads in parts and optional certificate verification pages
  (`/v1/batches`, `/v/{id}`, `/v1/certificates/{id}/revoke`, the dashboard's **Bulk documents** tab);
  a PDF toolkit without a browser (`/v1/pdf-tools/{op}`: merge, split, stamp, fill, fields,
  from-images, protect); cards from links (`/v1/cards/from-url`, `/v1/link/...`); personalized email
  images (open fields in signed card URLs, two email starters, the `email` size); connectors for
  Zapier, Make and n8n in `integrations/` (not published); and free pages (`/tools`, five one-app link
  preview checkers, in-browser Merge PDF and Image to PDF). New: migration `0008_batches.sql`, a
  queue per environment (`linktocard-batch-dev`, `-staging`, `-production`, which must be created
  before the next deploy of each), the `RL_PDF_TOOLS` limiter, four switches (`BATCH_ENABLED`,
  `PDF_TOOLKIT_ENABLED`, `LINK_CARDS_ENABLED`, `EMAIL_FIELDS_ENABLED`), the `SITE_FEATURES` build
  list, and dependencies `@cantoo/pdf-lib` 2.11.1 and `uqr` 0.1.3 (dev: `pdf-lib` 1.17.1, `esbuild`
  0.28.2), all exact. The docs, OpenAPI description, counting rules, limits, terms and privacy policy
  describe each tool behind its own site feature; built with every feature off, as production
  builds it, the site differs from the last release only by the `email` size in the size lists
  (also in the dashboard's size picker) and one sentence of the published OpenAPI description, and
  the terms and the privacy policy are unchanged. Decisions D1-D13 of the merge
  plan are in the code and the docs. Where AI was used: written with AI tools (Claude Code) by
  parallel builders, an integration pass, separate route, dashboard and connector passes and a
  docs alignment pass, each checked by its own tests; Ahmad reviews before release.

- **2026-11-26: PDF fixes after checking the round-3 fixes** (not deployed; PDFs are still off
  in production). CSS: an unquoted `url(` with `(` or a quote in it is removed with its
  declaration, and a rule with `url(` in its selector or at-rule prelude is removed: Chrome ends
  such a `url(` at its first `)`, so an `@page`, `@import` or remote `@font-face` behind it
  reached the browser unseen (a gap since the first PDF release). Failed renders of signed links
  also count for all sites of an account together (`PDF.maxFailedSignedRendersPerDay`), so a
  deleted and re-created site no longer starts a new count. Renders still running are told
  apart from failures: when they hold the last places the answer is a 429 of a few seconds that
  says so, and `HEAD` ignores them. A request that claims a PDF after waiting is dated at its
  claim; a paid PDF whose stored file is missing is rendered again by one request only; waiting
  requests of signed links pay the site's rate limit and read the ledger read-only. The free
  brake counts each render by the plan it was made on: migration
  `0007_browser_usage_plan.sql` (one nullable column; apply it before the next deploy, see
  GO-LIVE.md). The API reference's error list and the PDF guides now say how PDF failures are
  remembered and counted. Where AI was used: written with AI tools (Claude Code) after a
  separate AI verification pass; Ahmad reviews before release.
- **2026-11-26: PDF fixes after the second review** (not deployed; PDFs are still off in
  production). Free-plan headers and footers are printed as plain text with page numbers in a
  fixed style next to the mark, so no customer markup shares Chrome's footer with it; `@page`
  after `<!--` or `-->` is dropped like any other `@page`. A PDF over `PDF.maxPdfBytes` (20 MB)
  is refused with 422 and never buffered past that size; the page counter reads only windows of the file. One
  deadline covers the whole browser call. Identical requests wait for one render instead of
  rendering again. The daily failed-render cap counts only the document's own failures and
  402s after rendering, per account for `POST /v1/pdf` and per site for signed links, reserved
  before the browser runs; Browser Run's own failures never count. A failed document is
  remembered for `PDF.failedRenderMemoryMs` (10 minutes) and answered without rendering. The
  free brake counts the browser time of Free accounts and the free tools only. `HEAD` of a
  signed link answers what the `GET` would answer before rendering. No migration. Where AI was
  used: written with AI tools (Claude Code) by three parallel owners and an integration pass,
  after a second round of separate AI reviews; Ahmad reviews before release.
- **2026-11-25: PDF documents from HTML templates** (on staging; off in production until Ahmad approves).
  `POST /v1/pdf`, signed `/v1/pdf/...` links, stored PDFs under `/i/`, five PDF starter templates,
  `/docs/pdf`, three free tools and three guides, all behind `PDF_ENABLED` and the `SITE_PDF`
  site switch. Printed by Cloudflare Browser Run with JavaScript off and no network access;
  card images are still drawn without a browser. A PDF counts as images by its pages, charged as
  one block. New: migration `0006_pdf.sql` (production already has `0005`; apply `0006` before the next production
  deploy of any kind: `/api/me` and the daily cron read its tables even with PDFs off), three rate limiters
  (`RL_PDF_KEY`, `RL_PDF_FREE`, `RL_TOOLS_PDF`), the `BROWSER` binding on staging and production,
  `PDF_DAILY_BROWSER_MS_BUDGET` and a daily alarm email. The terms now forbid counterfeit or
  misleading documents (first in both site builds; since the owner decision of 2026-11-27 this rule,
  with the suspension on report, is `pdf` text that goes live with PDFs, and production keeps the
  Terms of `89270a7`). Where AI was used: the code, tests,
  templates, docs and copy were written with AI tools (Claude Code), in three parts with an
  integration pass, then reviewed by separate AI reviewers (security, billing, operations, content)
  whose confirmed findings were fixed, and checked with real renders on staging. Ahmad reviews
  before release.
- **2026-11-25: Free OG checker** (`/tools/og-checker`, `/v1/inspect`, five guides, `/bot`). The
  Worker fetches one public page on request (https only, 5 s, 2 MB, 3 redirects, private and
  metadata addresses refused, User-Agent `LinkToCardBot/1.0`), parses its share tags, probes the
  image and returns a checklist; images are shown through a proxy keyed by the check id, never by
  URL. 20 uncached checks per hour per IP; Turnstile after 5 once `TURNSTILE_SECRET_KEY` is set
  (GO-LIVE.md section 9b). Where AI was used: the code, tests, guides and copy were written with
  AI tools (Claude Code); a separate AI review attacked the fetch path and its fixes are tested.
  Ahmad reviews before release.

## Where AI was used

All of it. The code, tests, site design, documentation, legal page drafts and research
notes in this repository were written with AI coding tools (Claude Code), working from
Ahmad Shaaban's written build request. Ahmad reviews every deliverable before it ships and
submits every account application themselves.

What that means in practice:

- The legal pages are drafts, not legal advice. Have them read before relying on them.
- `research/` holds the AI-written working notes behind the factual claims, each with its
  own "unverified" list.
- The site footer says that AI tools were used.

## Licences and attribution

- Bundled fonts: Inter, Source Serif 4 and JetBrains Mono, each under the SIL Open Font
  License 1.1 (from the `@fontsource` packages).
- Build v3: @cantoo/pdf-lib (MIT; with culori, fflate and node-html-better-parser, MIT), uqr (MIT);
  in the browser bundle pdf-lib with @pdf-lib/standard-fonts, @pdf-lib/upng and pako (MIT) and tslib
  (0BSD), whose licence texts travel in `pdf-local.js`; esbuild (MIT) builds it.
- Email signature tool, two browser bundles built by esbuild (MIT): `signature-html.js` with htmlparser2 (MIT),
  domhandler, entities and domelementtype (BSD-2-Clause each); `signature-png.js` with @pdf-lib/upng (MIT) and pako
  (MIT AND Zlib). Their licence texts travel at the top of each file.
- Email signature tool, its pictures (round 2, 2026-12-16; on staging, and in production from the release of 2026-12-18; sources and brand rules in
  `scripts/signature-icons/SOURCES.md`). The served licence file is `/assets/signature-licences.txt`
  (`site/public/assets/signature-licences.txt`, published only with the site feature `signature`); the vendored
  notices sit beside the drawings in `scripts/signature-icons/`.
  - Network logos: drawn from [Simple Icons](https://simpleicons.org) 16.41.0, CC0-1.0, so no attribution is owed for
    the drawings. CC0 licenses no trademark: the logos stay their owners' marks, and each network's brand rules decide
    where and in which colours we show them (`src/signature/icon-catalog.ts`; brand pages listed in `SOURCES.md`).
    Their size is the slider's: since round 5 (owner's decision, 2026-12-17) every logo is drawn at 16 to 40 px, also
    below the smallest sizes that Instagram (29 px) and LinkedIn (21 px) give.
  - Contact icons: Google's Material Symbols (Rounded, weight 400) from `@material-symbols/svg-400` 0.51.0,
    Apache-2.0. The licence text travels in the served licence file, which also says that we rasterised and
    recoloured them.
  - Flags: [flag-icons](https://github.com/lipis/flag-icons) 7.8.0, MIT; its copyright and permission notice is in the
    served licence file.
  - Calling codes (which flag a "+<code>" number gets): from the metadata of libphonenumber-js 1.13.18 (MIT), whose
    data comes from Google's libphonenumber (Apache-2.0); both notices are in the served licence file.
  - LinkedIn logo: LinkedIn's own files (`LI-In-Bug.png`, `InBug-Black.png` and `InBug-White.png` of LinkedIn's brand
    kit, round 3, 2026-12-17) in `scripts/signature-icons/linkedin/`, LinkedIn's trademark; the owner accepted
    LinkedIn's brand terms when downloading them, and since round 5 (owner's decision, 2026-12-17) the logo is also
    drawn at 16 to 20 px, below the 21 px minimum of LinkedIn's guidelines (found via search); the repository's
    licence does not cover them (`scripts/signature-icons/linkedin/NOTICE`). The generator uses only the [in] square
    of each file: the registered-trademark sign is cropped off at the owner's decision (2026-12-17), nothing else is
    changed; section 3a of the served licence file says so. Only these three files are in the repository, unmodified.
  - Rasterised by `scripts/build-signature-icons.ts` with resvg-wasm (above); no package was added for them.
- Emoji graphics: [Twemoji](https://github.com/jdecked/twemoji), CC-BY 4.0. The site
  footer carries the attribution.
- Satori and resvg-wasm are MPL-2.0. jSquash is Apache-2.0. Hono, htmlparser2, harfbuzzjs
  and marked are MIT. domhandler and domutils are BSD-2-Clause.

This project's own licence is not set. Until Ahmad adds one, all rights are reserved.

## Maintenance notes

- **Satori is pinned to 0.63.2 on purpose.** `src/render/satori-workerd-shim.ts` makes it
  start inside `workerd` by answering two specific WebAssembly compilations with
  precompiled copies. An upgrade of `satori` or `harfbuzzjs` must be followed by
  `npm test` and `npm run smoke`; the shim fails loudly if the bytes no longer match.
- All dependency versions are exact. Upgrade one at a time.
- Prices and quotas change in `src/billing/plans.ts` only, and then in the Paddle catalog and the
  three Whop plans.
- The daily cron (`src/lib/cleanup.ts`; the 03:17 UTC run of the hourly cron, in production since 2026-12-04) removes expired sessions, sign-in tokens and
  stored images, and purges accounts marked for deletion. Since build v3 it also fails batch rows
  stranded for `BATCH.staleAfterDays`, deletes finished batches whose last PDF has expired, deletes
  revoked certificate records after `BATCH.revokedRetentionDays`, and deletes a deleted account's
  batches and certificate records before its users row.
- The connectors keep copies of the service's sizes, formats and PDF templates; change the Worker
  first, then `integrations/*`, and let the three `tests/node/*-connector-sync.test.ts` say what drifted.
- Database changes are numbered files in `src/db/migrations/`. Apply new ones with
  `npx wrangler d1 migrations apply DB --env <env> --remote` before deploying the code that
  needs them, and not for another deploy: it applies every pending file at once. Production's
  `0009_ai.sql` is applied at deploy 3 only (GO-LIVE.md section 12).

## Layout

```
src/index.ts            Worker entry: routes, error handling, cron
src/routes/             HTTP routes (og, pdf, api, images, playground, dashboard, studio, auth, tools, webhooks; batches, verify, pdf-toolkit, link)
src/render/             template language, CSS handling, Satori/resvg engine, image proxy, fonts
src/render/templates/   the five starter templates, and the two email starters
src/pdf/                PDF documents: template language, sanitiser, fonts, images, Browser Run call
src/pdf/templates/      the five PDF starter templates
src/batch/              bulk documents: rows, store, queue consumer, ZIP parts, certificates, verification page
src/pdftools/           the PDF toolkit operations (@cantoo/pdf-lib)
src/cards/              cards from links
src/lib/                signing, quota, images service, email, rate limits, cleanup
src/auth/               magic links, sessions, API keys, middleware
src/billing/            plans, entitlements (shared by both providers), Paddle, Whop
src/db/migrations/      D1 schema
site/                   pages, layouts, partials, Markdown content, static assets
site/tools.catalog.ts   every tool the home page lists, one entry each, in four groups (icons: site/tool-icons.ts;
                        the "Featured" tool: featuredTool in site/site.config.json)
site/partials/chart-maker*.html  the free chart maker, shared by the four chart pages (script: assets/js/chart-maker.js)
src/charts/             chart images: validation, renderer, signed URLs, charging (routes: src/routes/charts.ts)
src/signature/          the email signature tool's icons and logos: catalogue, recipes, PNG assembly, the /i/s3/ route
site/src-browser/       the in-browser PDF engine, bundled by scripts/build-browser-bundles.mts
site/src-browser/signature-*.ts  the email signature tool's two engines (HTML, PNG); its page and modules:
                        site/pages/tools/email-signature-generator.html, site/public/assets/js/signature*.js
scripts/                site build, sample renders, smoke test, Paddle catalog and Whop dashboard instructions
integrations/           Zapier, Make and n8n connectors, each its own package (not published)
examples/signing/       signed-URL examples in Node, PHP and Python
tests/                  Workers-runtime tests; tests/node/ for Node tests
research/               working notes behind the factual claims
openapi.yaml            API reference
GO-LIVE.md              the checklist for going live
GO-LIVE-WHOP.md         selling through Whop in production
```
