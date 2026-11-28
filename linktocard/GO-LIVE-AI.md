# Go-live: the AI image tools

For the day Ahmad approves the AI image tools for production (build request "AI image tools on Cloudflare" of 2026-11-28: "Staging only until I approve."). Until then nothing below is done: `AI_ENABLED` stays `"false"` under `[env.production.vars]`, and `deploy:production` builds no AI page, tile, sentence or OpenAPI path (`tests/node/production-site.test.ts`).
"Engineer" is the AI assistant. Staging first, and Ahmad says OK before every production deploy. No secret is typed into the chat. Checkout and Turnstile come first, from [GO-LIVE-PAID.md](GO-LIVE-PAID.md). The tools themselves: README.md ("Status, stated plainly", "Build-time settings for the site") and `/docs/ai-images`.

## Before you start

| What | How to check | Who |
| --- | --- | --- |
| Ahmad's words | He approves the three AI image tools for production by name. Two more answers, each his own choice: may search engines index the three tool pages (`SITE_AI_INDEX`), and should the Free plan's monthly images pay for AI images (`AI.freePlanAllowance` in `src/config.ts`, now `false`: only top-ups pay on Free) | Ahmad |
| Paddle | Both, in writing: Paddle approved the account (GO-LIVE-PAID.md), AND Paddle confirmed that AI image generation as these tools do it (backgrounds only, no people, faces or likenesses) is allowed for this account. Paddle's Acceptable Use Policy restricts some content generation. Without both answers, stop | Ahmad |
| Turnstile | Real widget keys for `linktocard.com` (GO-LIVE.md section 9b, GO-LIVE-PAID.md step 2): `TURNSTILE_SITE_KEY` under `[env.production.vars]` and the secret `TURNSTILE_SECRET_KEY`. Every free preview needs a passed check (`turnstile_token`, `/docs/ai-images`). The always-pass test keys are for staging only and never go to production | Ahmad |
| Budgets | The daily caps of estimated neurons are `AI.dailyNeuronBudget` and `AI.freeDailyNeuronBudget` in `src/config.ts` (the free previews stop at the second, everything at the first, until 00:00 UTC). Ahmad keeps them or names others; `AI_DAILY_NEURON_BUDGET` and `AI_FREE_DAILY_NEURON_BUDGET` under `[env.production.vars]` override them. `SUPPORT_EMAIL` gets an email at `AI.budgetAlertPercents` of each. Cloudflare has no hard spending cap for Workers AI. Whether the Workers spending limit of GO-LIVE.md section 5 stops Workers AI is not written in this repository: ask Ahmad | Ahmad |
| Web Risk (optional) | An API key from Ahmad's own Google Cloud project, with the Web Risk API on. Its price and free allowance: Google's pricing page. Without it, QR links are checked with Cloudflare's security resolver and `ai_url_blocklist` only | Ahmad |
| Staging | `npm run typecheck` and `npm test` pass. `npm run deploy:staging`; on staging, one free preview and one full-size image on each of the three pages, one small batch to its ZIP, one QR code scanned with two different phones, one refused QR link (a shortener). The day's cost in Cloudflare's analytics (`aiInferenceAdaptiveGroups`) is close to the estimates of `AI_MODELS` and `AI.outputCheck.estimatedNeurons` (both measured on staging on 2026-11-28: reports/ai-samples/cost.md). The "Examples" of the three pages are real staging outputs of 2026-11-28; replace them only with other real outputs. Ahmad looks and says OK | both |
| Which commit | As in GO-LIVE-PAID.md: everything new since the last production deploy is approved by Ahmad, held back by its own switch, or not on the deployed commit | both |
| Way back | `npx wrangler deployments list --env production` before step 1 and after every deploy: write down the full version id (GO-LIVE-PAID.md, "Way back") | Engineer |

## Switch on

One step at a time. Each step: the edit, `npm run typecheck` and `npm test`, Ahmad's OK, `npm run deploy:production`, then its check. The variables are in `wrangler.toml` under `[env.production.vars]`; the site build is the `deploy:production` line of `package.json`.

| Step | Change | Check |
| --- | --- | --- |
| 1. Database | `npx wrangler d1 migrations apply DB --env production --remote` applies `0009_ai.sql` (new tables only, unused while the switch is off). No deploy needed | `npx wrangler d1 migrations list DB --env production --remote` lists nothing |
| 2. Binding | Nothing to change: `[env.production.ai]` with `binding = "AI"` and `AI_PROVIDER = "workers-ai"` are in `wrangler.toml` already | both lines are there |
| 3. The tools | In one change: `AI_ENABLED = "false"` to `"true"`; `ai` added to `SITE_FEATURES=` of `deploy:production` (`previews,localpdf,apidocs,ai`, with the features already on by then); `legalUpdated` in `site/site.config.json` set to that day, so the terms and the privacy policy show the day their AI text went live; and the tests that pin production updated on purpose: `tests/node/production-site.test.ts`, `tests/node/home-tools.test.ts`, `tests/node/legal-pages.test.ts`, `tests/node/site.test.ts`, `tests/node/site-features.test.ts`, `tests/node/forbidden-deps.test.ts` and the production checks of `tests/node/ai-site.test.ts` | below |
| 4. Indexing | Only when Ahmad approves indexing: `SITE_AI_INDEX=on` in front of `npm run build:site` in `deploy:production` | the three pages have no `noindex` and are in `sitemap.xml` |
| 5. Web Risk (optional) | Ahmad runs `npx wrangler secret put WEB_RISK_API_KEY --env production` himself. Then `SITE_WEB_RISK=on` in `deploy:production`, and `updated.webrisk: <that day>` in the front matter of `site/content/privacy.md` | the privacy policy names Google as a fourth company; a QR preview still works |

Check of step 3: `npm run check:deploy -- https://linktocard.com` ends OK. `https://linktocard.com/api/config` (up to 5 minutes old) has `"ai": {"enabled": true, ...}` with the real `turnstile_site_key`. `/tools/og-image-generator`, `/tools/bulk-blog-covers`, `/tools/ai-qr-code-art` and `/docs/ai-images` answer 200 (404 before), and none of the three tool pages shows "The AI image tools are not switched on here yet." One free cover preview and one free QR preview, each after the Turnstile check. Signed in on Starter, Pro or with a top-up: one full-size cover (`credits_used` 1) and one QR code, scanned with two phones. A shortener link answers 422 `url_refused`.

## If something is wrong

Stop and tell Ahmad.

- Fast off: `AI_ENABLED` back to `"false"`, then `npm run deploy:production`. Every AI route answers 503 `not_configured` and nothing is charged. AI images already stored stay online under `/i/ai/`, so meta tags that name them keep working; but signed cover URLs answer 503 too, also for covers already made, so a page whose meta tag holds a signed cover URL shows no image until the switch is back on, and customers cannot delete their AI images meanwhile (`tests/review-ai.test.ts`). If it stays off, also take `ai` out of `SITE_FEATURES` and put the pinned tests back, so the site says nothing that is not true.
- Spending: lower `AI_DAILY_NEURON_BUDGET` or `AI_FREE_DAILY_NEURON_BUDGET` and deploy. Above a cap, requests answer 503 `ai_busy`, uncharged.
- A harmful QR destination: add its host to `ai_url_blocklist` (the comment of `0009_ai.sql` says how; a host also blocks its subdomains), and read the reports and refusals in `ai_abuse_log`.
- Turnstile cannot be passed: as in GO-LIVE-PAID.md ("If something is wrong"). The free previews stay unusable until it works.
- A bad deploy: `npx wrangler rollback <full-version-id> --env production -m "<why>"`, with an id from "Way back". It does not undo migration `0009_ai.sql`; its tables can stay. Then make `wrangler.toml` and `package.json` say what runs.

## Not part of this

- Paddle: the catalog, the prices, the client token, the webhook and `CHECKOUT_ENABLED` are not touched. No new Paddle product: bulk discounts are only a proposal (the per-image price already falls with the plan).
- Reference images stay off (`AI.referencesEnabled = false`) until a new trial shows they steer the style.
- The other tools' switches and site features. Afterwards: update README.md ("Status, stated plainly", the changelog) with the date and the Worker version.
