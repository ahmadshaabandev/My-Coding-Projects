# Go-live checklist

Everything here is done by Ahmad, in accounts that are in Ahmad's own name. Nothing in this
repository holds a secret; every key is typed into Cloudflare or Paddle directly.

Work top to bottom. Step 0 decides whether the rest is worth doing.

## 0. Go / no-go: can Paddle pay out to you? (do this first, it is free)

This is the one risk that can make the whole project pointless, and it could not be verified
from documentation.

What is known (from Paddle's published pages, read through search excerpts, not first-hand):

- Lebanon is **not on Paddle's list of unsupported seller countries**. No Paddle page says
  "Lebanon is supported" either. Support is by absence from the exclusion list.
- Paddle accepts individuals (no company needed) after identity verification.
- Payouts are monthly, by **wire transfer or Payoneer**, with a $100 minimum and a $15 fee
  on international (SWIFT) wires. No payout in LBP.

What is **not** known:

- Whether Paddle will actually approve an individual resident in Lebanon.
- Whether a USD wire from Paddle arrives in a Lebanese bank account, or whether Payoneer is
  usable for you.

Before buying the domain or paying for anything:

- [ ] Create the Paddle account as an individual, country Lebanon, and complete identity
      verification.
- [ ] Ask Paddle support in writing: "Do you onboard individual sellers resident in Lebanon,
      and can you pay out by USD wire to a Lebanese bank or to Payoneer?" Keep the answer.
- [ ] Ask your bank (and Payoneer, if you plan to use it) whether inbound USD from a UK
      payments company is accepted on your account.

If any answer is no, stop here. The product cannot collect money without Paddle or Whop (the
build requests rule out every other processor); selling through Whop instead is
[GO-LIVE-WHOP.md](GO-LIVE-WHOP.md).

## 1. Accounts to open

- [ ] **Cloudflare** account. Subscribe to **Workers Paid** ($5/month): rendering an image
      takes 100-400 ms of CPU and the free plan allows 10 ms per request, so the free plan
      cannot run this service, not even for staging renders.
- [ ] In Cloudflare, enable **R2** (free allowance: 10 GB storage; it asks for a payment
      method).
- [ ] **Domain** `linktocard.com` on your Cloudflare account (registered there or moved to
      Cloudflare nameservers). Optional: `link2card.com` as a redirect.
- [ ] **Resend** account. Add and verify the domain `linktocard.com` (DNS records Resend
      shows you). Sign-in emails are sent from `login@linktocard.com`.
- [ ] **Paddle**: a sandbox account (instant) and the live account from step 0.
- [ ] A working inbox for `support@linktocard.com`. Cloudflare Email Routing can forward it
      to your own mailbox for free.

## 2. Your legal name and address

Paddle's domain review checks that the seller named in the terms matches the Paddle account.

- [x] **Done 2026-11-23.** `site/site.config.json` names the seller as Ahmad Shaaban, trading
      as Link To Card, Nahr Street, Shehim, Chouf, Lebanon, contact support@linktocard.com. The
      terms, privacy policy and refund policy show all three; every page's footer reads
      "© 2026 Link To Card · Ahmad Shaaban · Shehim, Chouf, Lebanon · support@linktocard.com" with
      links to Terms, Privacy, Refunds and Pricing. Pricing, terms and refund policy state that
      Paddle is the Merchant of Record and handles payments and taxes. Verified live on staging.
- [ ] Check that the name matches your Paddle account exactly (Paddle compares them). If Paddle
      shows it differently, change `legalName` and redeploy.
- [x] `npm run check:golive` passes: no placeholder is left on any page.
- [ ] Read `/terms`, `/privacy` and `/refund` in full. They are drafts written with AI
      assistance. The choices that are yours to confirm are listed in README.md under
      "Assumptions to confirm". Have a lawyer read them if you can.

## 3. Staging deploy (Paddle sandbox)

**Done on 2026-11-22** in the Cloudflare account Names On Base: D1 `linktocard-staging`
(migrations 0001-0004 applied), R2 bucket `linktocard-staging`, the Worker at
https://linktocard-staging.names-on-base.workers.dev, and `SIGNING_MASTER_SECRET` set to a
random value that nobody has seen. That is fine: the dashboard shows each site's own secret,
and the master key is only ever needed by the Worker. Never change it while staging URLs
should keep working. A throwaway test account used for the live check is purged by the daily
cleanup. Also done on 2026-11-22: `RESEND_API_KEY` (sign-in mail verified in a real inbox), and
the Paddle sandbox catalog, client token, default payment link and webhook destination, created
through the Paddle API exactly as `scripts/seed-paddle-sandbox.md` describes, with both Paddle
secrets set. A sandbox checkout, plan switches, a top-up, the portal link and a period-end
cancellation were run on staging and worked. The commands are kept for reference:

```sh
npm install
npx wrangler login

npx wrangler d1 create linktocard-staging        # paste the printed id into wrangler.toml, [env.staging]
npx wrangler r2 bucket create linktocard-staging
npx wrangler d1 migrations apply DB --env staging --remote

npm run deploy:staging                            # prints https://linktocard-staging.<subdomain>.workers.dev
```

- [ ] Put the printed URL into `APP_URL` under `[env.staging.vars]` in `wrangler.toml`.
- [ ] Set the secrets (each command asks for the value; nothing is written to disk):

```sh
npx wrangler secret put SIGNING_MASTER_SECRET --env staging   # a long random string, e.g. `openssl rand -base64 48`
npx wrangler secret put RESEND_API_KEY --env staging
npx wrangler secret put PADDLE_API_KEY --env staging          # sandbox key
npx wrangler secret put PADDLE_WEBHOOK_SECRET --env staging   # sandbox notification secret
```

- [ ] Follow `scripts/seed-paddle-sandbox.md` to create the sandbox catalog, then paste the
      client token and the three price ids into `[env.staging.vars]`.
- [ ] `npm run deploy:staging` again.
- [ ] Check the live deployment: `npm run check:deploy -- https://linktocard-staging.names-on-base.workers.dev`
      (for a minute or two after a deploy, Cloudflare may still serve some pages from its cache;
      re-run before reading a failure as real)
      (public pages, headers and five real renders). After you can sign in, create a test API key
      and site and run it again with `LTC_API_KEY`, `LTC_SITE_ID` and `LTC_SITE_SECRET` set for the
      full check.
- [ ] Sign in on staging, create a site, open a signed URL, see the image.
- [ ] Do one sandbox checkout for Starter with a Paddle test card and confirm the dashboard
      shows the Starter plan within a minute. **This has never been run**: the test suite
      only replays correctly signed copies of Paddle's published example events.
- [ ] Cancel the sandbox subscription from the billing portal and confirm the account stays
      on Starter until the period end, then returns to Free.
- [ ] Open the browser console during checkout. If Paddle's overlay is blocked, the
      Content-Security-Policy line in `site/public/_headers` needs the missing host added.

`SIGNING_MASTER_SECRET` must never change once customers have signed URLs: every site secret
is derived from it. Store it in a password manager.

Note: `*.workers.dev` blocks some automated clients (Cloudflare's Browser Integrity Check
cannot be turned off there). Staging is for your own testing. Production must use the real
domain.

## 4. Production deploy

> **Before the next production deploy, whatever it is for** (opening checkout in section 6,
> Turnstile in 9b, a copy fix): `npx wrangler d1 migrations list DB --env production --remote`
> shows what is pending. A migration is applied before the deploy whose code needs it, and not for
> any other deploy: `npx wrangler d1 migrations apply DB --env production --remote` applies every
> pending file at once. On 2026-11-30 the only pending file was `0009_ai.sql`, which was applied at
> deploy 3 only (the exception below), on 2026-12-01; since then no migration is pending. History: production was set up at 0001-0004 and got `0005_og_checks.sql`
> with the OG checker; on 2026-11-26 `0006_pdf.sql` (`pdf_usage`, `browser_usage`) and
> `0007_browser_usage_plan.sql` (one nullable column, `browser_usage.plan`) were pending, and were
> applied on 2026-11-27 with `0008_batches.sql` (section 11). They only create tables, indexes and that column.
>
> Since build v3 (2026-11-26), two more things came first, whatever the deploy was for: the
> migration `0008_batches.sql` (tables `batches`, `batch_rows`, `certificates`; the routes use them
> only while `BATCH_ENABLED` is `"true"`, and the daily cleanup skips them while they are missing), and
> the production queue, which `wrangler.toml` binds as `BATCH_QUEUE`:
> `npx wrangler queues create linktocard-batch-production`. Without the queue, `npm run deploy:production`
> fails. Both were done on 2026-11-27; section 11 has the details.
>
> One exception, by your words of 2026-11-30: `0009_ai.sql` (the AI tables) is applied once, at deploy 3 only, right
> before it (section 12, step 5). It was: on 2026-12-01 at 11:31 UTC, right before deploy 3, and no other deploy ran it.
> Until deploy 3 the branch's `npm run deploy:production` was deploy 3, held by its guard; since deploy 3 the guard is
> out, and a production deploy is a normal `npm run deploy:production` again (section 12, "Another production deploy
> before deploy 3 (history)").

**Done on 2026-11-23**, with checkout off until live Paddle is approved:

- D1 `linktocard-production` (migrations 0001-0004), R2 bucket `linktocard-production` with
  the two expiry rules below, the Worker on https://linktocard.com, and a separate Worker
  `linktocard-www-redirect` (`redirect/`, `npm run deploy:www`) that answers every
  `www.linktocard.com` request with a 301 to the same path on `linktocard.com`.
- Secrets: `SIGNING_MASTER_SECRET` (a random value nobody has seen, different from staging;
  see the note in section 3) and `RESEND_API_KEY`. **No Paddle secret and no Paddle value is
  set**, so `/api/config` reports no Paddle configuration and the pricing buttons say
  "Coming soon". The Free plan and sign-in work normally.
- DNS: Cloudflare added one proxied `AAAA 100::` record each for `linktocard.com` and
  `www.linktocard.com` (Worker custom domains). The email records (Resend, Email Routing,
  DMARC) were not touched.
- Verified live: every page loads with the seller details and the Paddle wording;
  `npm run check:deploy` passed with a throwaway account (all templates, the API in three
  formats, a signed image, caching, counting); a sign-in email to a real address was
  accepted by Resend with no error; a browser sign-in, the dashboard and sign-out worked;
  `www` redirects. The throwaway account
  is removed by the next daily cleanup.

The commands, for reference or a rebuild:

```sh
npx wrangler d1 create linktocard-production      # paste the id into wrangler.toml, [env.production]
npx wrangler r2 bucket create linktocard-production
npx wrangler d1 migrations apply DB --env production --remote
npm run deploy:production                          # runs the placeholder check first
```

- [x] Secrets `SIGNING_MASTER_SECRET` and `RESEND_API_KEY` with `--env production`. The live
      Paddle key and webhook secret come in section 6.
- [x] Backstop for storage: expired images are deleted by a daily job; these rules remove
      anything it misses.

```sh
npx wrangler r2 bucket lifecycle add linktocard-production expire-renders r/ --expire-days 100
npx wrangler r2 bucket lifecycle add linktocard-production expire-playground p/ --expire-days 2
```

- [ ] Optional: a Cloudflare redirect rule from `link2card.com` to `https://linktocard.com`.

### 4a. Zone settings to change by hand (the deploy token cannot change zone settings)

- [ ] **Always Use HTTPS: on.** SSL/TLS > Edge Certificates. It was off at deploy time, so
      `http://linktocard.com` served pages without redirecting to HTTPS.
- [ ] **Minimum TLS version: 1.2.** Same page. It was 1.0.
- [x] **Web Analytics: on** for linktocard.com (owner decision of 2026-11-27; it had been on
      with automatic setup). Cloudflare injects its beacon script into the pages for browsers,
      `site/public/_headers` allows it, and the privacy policy names it. Checked in Chromium on
      2026-11-27: the beacon loads, reports to `/cdn-cgi/rum` (204), and sets no cookie or storage.
      Verification pages keep a policy without script, so it is blocked there (the browser logs one
      CSP violation on each `/v/` page; `/v/` is left as is by your decision). The beacon reports page
      addresses without their query string (`?token=...` of a sign-in link, `?url=...` of a checker
      never reach it; checked in Chromium). If you turn it off later, change the privacy policy's
      sentences that name it. Privacy section 11 and Terms section 12 promise an email to account
      holders before a significant change takes effect; on 2026-11-27 production had one account
      (free plan), presumably yours.
- [ ] Check the certificate: open https://linktocard.com and https://www.linktocard.com in a
      browser and look at the padlock. (The deploy session could not see the real certificate:
      its network proxy re-terminates TLS, and the token has no SSL read permission.)
- [ ] Optional later: HSTS (same page), once you are sure the site will stay on HTTPS.

## 5. Spending cap (do this on the day you deploy)

Cloudflare has no exact hard cap. Use all three layers:

- [ ] **Workers spending limit**: Cloudflare dashboard > Billing > Spend Management >
      Workers > set a monthly limit (for example $20) with blocking enabled. When reached,
      Cloudflare stops running the Worker (visitors see error 1103; static pages keep
      working). It reacts with a delay, so the bill can end slightly above the limit, and it
      does **not** cover R2 or D1.
- [ ] **Budget alert**: Billing > Billable Usage > create a budget alert (for example $10).
      Email only, arrives the next day, but it is the only alert that includes R2 and D1.
- [ ] Already in the code: a per-request CPU ceiling (`limits.cpu_ms` in `wrangler.toml`),
      rate limits per IP, per key and per account, and hard monthly quotas per customer.

Month-one cost with no customers: Workers Paid $5 plus the domain. R2 and D1 stay inside
their included allowances at this scale. Paddle has no monthly fee; it keeps a percentage of
each sale (check the current rate on Paddle's pricing page).

## 6. Paddle live

**State on 2026-12-01, deploy 3 of the rollout: production version `5584884f-60cf-4910-99d3-51617b908a95`**, deployed
11:31:50 UTC from commit `e71cec5`, right after `0009_ai.sql` was applied (11:31 UTC): the AI image tools (the OG image
generator, bulk blog covers and AI QR code art, `/docs/ai-images` and the `/v1/ai/...` API), the home page as a hub of
the tools, and the terms and privacy policy dated 1 December 2026 (section 12). `check:deploy --checkout open` passed
after it, and so did the live checks of section 12 step 9 but your paid test, still to do. Its way back is
`269d8f7f-bf0f-4d7c-9376-6b996659b5ea` (deploy 2, below; section 12 step 10 says when and how). Next: option B (the
top-up exemption from the free brake), as its own deploy.

**Before it, deploy 2 of the rollout: production version `269d8f7f-bf0f-4d7c-9376-6b996659b5ea`**, deployed 2026-11-30 at 10:19:54 UTC
from commit `d509abd`: PDF documents with HTML to PDF and the invoice and certificate generators, bulk
documents, the PDF toolkit API and email images (sections 10 and 11). Its way back is
`a94fefcc-4dd2-4277-9b65-0ac75675277f` (deploy 1), then `d04edfe7-8c3d-4b81-8029-df4df93da0d0` and the
versions below.

**Before it, deploy 1 of the rollout: production version `a94fefcc-4dd2-4277-9b65-0ac75675277f`**, deployed 08:55:55 UTC
from commit `c94badf`: cards from links, chart images and `/docs/integrations` (section 11). Its way
back is `d04edfe7-8c3d-4b81-8029-df4df93da0d0`.

**Before it: production version `d04edfe7-8c3d-4b81-8029-df4df93da0d0`**, deployed 07:05:36
UTC from commit `dfdede5` ("an account it names" in privacy section 5); before it
`50bb6bf1-b41c-4680-9dd1-0c18a94c59c6`, deployed 03:16:40 UTC from commit `ab8fa14` (privacy policy
section 5: how long our Whop alerts stay in the support mailbox; the weekly step is in section 7);
before it `140cd4a6-5e36-489d-a9c5-0bafb99b1d67`, deployed
03:04:09 UTC from commit `d576177` (an `error:` alert says the event may not have been applied, check
the record); before it `74355272-98f7-4c83-a884-8683a920da8e`, deployed 02:30:26 UTC from commit
`2bdfcc6`: the go-live code below plus the email alert on a Whop payment or membership that was not
applied, and its sentence in the privacy policy (dated 30 November 2026). `check:deploy --checkout
open` passed after each. The way back is `50bb6bf1-b41c-4680-9dd1-0c18a94c59c6` ("the account it
names"), then `140cd4a6-5e36-489d-a9c5-0bafb99b1d67` (privacy policy without the retention item), then `74355272-98f7-4c83-a884-8683a920da8e` (the alert's first
wording), then `da9c04f6-e856-42ba-81ef-fac04278cf08` (Whop route kept, no alert); the older versions
below remove the Whop route.

**State on 2026-11-29: checkout is open through Whop, not Paddle** (Ahmad's words "Whop approved, go
live"; [GO-LIVE-WHOP.md](GO-LIVE-WHOP.md)). Production Worker `linktocard-production`, version
`da9c04f6-e856-42ba-81ef-fac04278cf08`, deployed 2026-11-29 at 23:35:56 UTC from branch commit
`6dbce86`: `BILLING_PROVIDER = "whop"`, `CHECKOUT_ENABLED = "true"`, site feature `whop`; `AI_ENABLED`
and the other tool switches unchanged (`"false"`). Versions on the way there, for "Way back":
`07d4ff54-7e2d-41a6-a037-00114058a34a` (before go-live), `cd8a755e-5acb-4f9d-81e8-268e2a291baa` and
`66f92e43-af32-40b0-b977-cb1c894711f9` (the same code after each Whop `secret put`, 23:34:58 and
23:34:59 UTC). Rolling back to any of them removes `/api/webhooks/whop`: GO-LIVE-WHOP.md "If something
is wrong". `npm run check:deploy -- https://linktocard.com --checkout open` passed after the deploy.
Live Paddle below is unchanged (values, secrets, notification destination) and sells nothing while
`BILLING_PROVIDER` is `"whop"`; its "Left to do" items wait, and opening Paddle's checkout while any
Whop membership runs is Ahmad's decision (GO-LIVE-WHOP.md, Stage B).

**State on 2026-11-23: live account and code ready; checkout closed until Paddle approves the domain.**
For the day Paddle approves, follow [GO-LIVE-PAID.md](GO-LIVE-PAID.md): the short checklist that opens checkout and then, once you say "PDF approved, enable it", switches on the paid tools, in order.
To open checkout through Whop instead, for your words "Whop approved, go live", follow [GO-LIVE-WHOP.md](GO-LIVE-WHOP.md); the Whop dashboard settings are in `scripts/setup-whop.md`.

Done through the Paddle API with a temporary setup key (additive only, nothing edited or deleted):

| | Sandbox | Live |
| --- | --- | --- |
| Starter, $9/month | `pri_01m82bzchs8tna3fz949myr8fm` | `pri_01m84q5rxc7p4wemzgrmca6fg8` (product `pro_01m84q5rd785vnyj56k43d9dzb`) |
| Pro, $29/month | `pri_01m82bzcsrnsf4143bxmahcqpx` | `pri_01m84q5s5x5bwwdkj1rca0dc5d` (product `pro_01m84q5s1nzx5t7p3fzcmyrgkz`) |
| Top-up, $8 one-time | `pri_01m82bzd1t7wfsswxz18b9e81z` | `pri_01m84q5se0b8mmt14heam77enr` (product `pro_01m84q5s9m8n35sxnkv06bvcbk`) |

All prices: USD, tax added on top (`tax_mode: external`), quantity exactly 1. No discounts exist in
live. Client-side token `live_af7ed7091e4363c559f5abbf6fc` ("Link To Card production"). Notification
destination `ntfset_01m84q5ss0c74z9e6es9g2bpdx` -> `https://linktocard.com/webhooks/paddle`, the 11
events, traffic source "all"; its secret is the production `PADDLE_WEBHOOK_SECRET` (never recreate the
destination: that would rotate the secret). Payment methods: card, PayPal, Apple Pay (Bancontact
turned off). Live tax mode `location` and balance currency USD were read and left unchanged; every
price carries its own `external` tax mode, so the account default does not change what customers pay.

Production Worker: live token and price ids in `wrangler.toml`, `PADDLE_ENV = "production"`,
`PADDLE_API_KEY` (a live key with only `customer_portal_session.write` and `subscription.write`;
checked with a request that creates nothing) and `PADDLE_WEBHOOK_SECRET` as secrets,
`CHECKOUT_ENABLED = "false"`. Webhooks are accepted only from Paddle's live addresses (`GET
https://api.paddle.com/ips`, fetched by the Worker); a non-Paddle sender gets 403. Paddle Retain is
not used: Paddle.js tries to load Retain's script on live accounts and the CSP blocks it.

Left to do, in order:

- [ ] Wait for website approval of `linktocard.com` (submitted; `pending_review` on 2026-11-23). Then
      check Apple Pay's status for the domain on the same page (it read `unverified` while in review).
- [ ] After approval: set the default payment link to `https://linktocard.com/pricing`
      (`PATCH /settings/checkout-url`, or Checkout > Checkout settings).
- [ ] After approval: check the pending migrations (the note at the top of section 4; none is pending
      since deploy 3 applied `0009_ai.sql`), set
      `CHECKOUT_ENABLED = "true"` in `[env.production.vars]` and `npm run deploy:production`.
      The buttons stop saying "Coming soon".
- [ ] Bank details: Business account > Payouts > Payout settings.
- [ ] Delete the temporary setup key once nothing more is needed from it.


- [ ] Recreate the catalog in the **live** Paddle account with exactly the names and prices
      in `scripts/seed-paddle-sandbox.md` (the pricing page must match the catalog).
- [ ] Create the live notification destination pointing at
      `https://linktocard.com/webhooks/paddle` with the same events.
- [ ] Submit `linktocard.com` for **website approval** in Paddle. The site must already be
      live on the real domain with your legal name on it. Live checkout does not work until
      the domain is approved.
- [ ] After approval: set the default payment link to `https://linktocard.com/pricing`.
- [ ] Put the live client token and price ids into `[env.production.vars]`, set
      `PADDLE_API_KEY` and `PADDLE_WEBHOOK_SECRET` (live values) as secrets, deploy.
- [ ] Set your payout method and threshold in Paddle. A higher threshold means fewer $15
      wire fees.
- [ ] Buy your own Starter plan with a real card, check the plan flips, then refund it from
      Paddle. That proves checkout, webhook, entitlement and refund on live.
- [ ] From a second account that is on Free, buy the top-up (allowed without a subscription
      since 2026-11-28): the top-up images arrive, the account stays on Free and a new card still
      carries the corner mark. Refund it from Paddle. Run it in the sandbox on staging first
      (`scripts/seed-paddle-sandbox.md` section 8, step 5).

## 7. After launch

- [ ] Look at the `webhook_events` table weekly at first:
      `npx wrangler d1 execute DB --env production --remote --command "SELECT result, COUNT(*) FROM webhook_events GROUP BY result"`.
      `error:...` rows mean a webhook failed. `ignored:no_user` on a paid top-up means a
      customer paid and was not credited: fix it by hand and refund or credit them. While
      production sells through Whop, such a Whop payment or membership also emails
      `SUPPORT_EMAIL` (at most 20 a UTC day; README.md "Billing provider switch"), which does not
      replace this look: refunds, disputes and Paddle send no such email.
- [ ] Every week, with Whop: clear our Whop alerts out of the `support@linktocard.com` mailbox.
      Search it for the subjects that start `Link To Card (production): Whop` and
      `Link To Card (staging): Whop` (a payment or membership that may not have been applied) and
      for `Link To Card: a replaced Whop membership is still renewing` (the pending-cancel alarm).
      Delete each alert once its matter is handled, every alert that names a deleted account,
      and every alert older than 80 days, together with any reply or forward that quotes one;
      then empty the mailbox's Trash. Privacy policy section 5 promises it: "deleted from our
      support mailbox once the matter is handled or an account it names is deleted, and at the
      latest 90 days after the alert was sent". Nothing in the code deletes mail, so this step is
      what keeps that sentence true; a week's slack under 80 days stays within the 90.
- [ ] Every week, with the AI image tools: clear the AI abuse reports out of the same mailbox. The
      "Report this QR code" form emails each report to `SUPPORT_EMAIL` with the subject
      `Link To Card: AI image abuse report` (`reportAbuse` in `src/ai/service.ts`), with the reported
      link or image address, what the report says and, as reply-to, the reporter's email if given.
      Staging sends them already (`0009_ai.sql` applied, `AI_ENABLED = "true"`) and production does
      from section 12, step 5 on, both to `support@linktocard.com` under that one subject, so the
      search finds staging's and production's alike. Delete each report once its matter is handled
      (for a harmful link, its host in `ai_url_blocklist`: GO-LIVE-AI.md, "If something is wrong"),
      and every report older than 80 days, together with any reply or forward that quotes one; then
      empty the mailbox's Trash. Privacy policy section 5 promises it (draft 14, approved by Ahmad on
      2026-11-30): "Abuse reports in our support mailbox: deleted once the matter is handled, and at
      the latest 90 days after the report". Nothing in the code deletes mail (the daily cleanup
      deletes only the database copy in `ai_abuse_log`, after `AI.abuse.retentionDays` days), so this
      step is what keeps that sentence true. Deleting at 80 days, once a week, keeps every report
      under the 90 of `AI.abuse.retentionDays`; if that number changes, keep this one 10 under it.
- [ ] Changing a price id later orphans existing subscribers on the old price. Add a new
      price only together with a code change.

## 8. Deleting an account on request

The terms and the privacy policy promise deletion when a customer emails support. Check that the
request comes from the account's own email address.

- [ ] If the account has a paid subscription, cancel it in the Paddle dashboard first (and refund
      it if the refund policy applies). Deleting the account does not stop Paddle from billing.
- [ ] If the customer pays through Whop instead, cancel the membership in the Whop dashboard first
      (and refund it if the refund policy applies). Deleting the account does not stop Whop from
      billing either. A Whop membership is stored as a `mem_...` id in
      `users.paddle_subscription_id`, which holds either provider's id.
- [ ] Mark the account. This suspends it at once (API keys, signed URLs and the dashboard stop
      working) and queues it for the daily cleanup. Stored addresses are lower-case; the command
      lower-cases what you paste. It must print exactly one row (the account's id and email). No
      row means nothing was marked: retype the address in lower case and run it again.

```sh
npx wrangler d1 execute DB --env production --remote --command "UPDATE users SET suspended_at = CAST(strftime('%s','now') AS INTEGER) * 1000, suspended_reason = 'deletion requested', deletion_requested_at = CAST(strftime('%s','now') AS INTEGER) * 1000 WHERE email = lower(trim('customer@example.com')) RETURNING id, email"
```

- [ ] The next daily cleanup (03:17 UTC) deletes the account's rendered images and fonts from R2,
      then every database row of the account: sites, keys, templates, fonts, usage, top-ups,
      rendered-image and stored-PDF records, PDF counts, sessions, sign-in requests and its
      webhook log entries, and (since build v3) its batches, their rows and its certificate
      records, whose verification pages answer 404 from then on. Its rows of PDF browser time stay, without the account id, until they
      age out (`PDF.browserUsageRetentionDays`). An account
      with more than 6,000 stored images takes one more day per 6,000.
- [ ] With Whop, delete any alert in the support mailbox that names the account's id, the
      pending-cancel alarm included (privacy policy section 5: an alert is deleted when an
      account it names is deleted; section 7 has the weekly sweep).
      The end of its membership (canceled or expired), when Whop reports it later, sends no alert:
      no account holds it any more.
- [ ] Confirm the next day that the row is gone, then reply to the customer:
      `npx wrangler d1 execute DB --env production --remote --command "SELECT COUNT(*) FROM users WHERE email = lower(trim('customer@example.com'))"`
- [ ] Copies already cached at Cloudflare's edge or in browsers expire within 24 hours. Paddle
      keeps its own order records as Merchant of Record; deletion there is requested from Paddle.
      Whop keeps its own records of Whop purchases under its own obligations (its privacy policy,
      https://whop.com/privacy/); deletion there is requested from Whop.

## 9. Privacy policy upkeep

- [ ] The privacy policy names the outside companies that process personal data (Cloudflare,
      Resend, Paddle; Whop instead of Paddle in a site build with the `whop` feature). Whoever
      hosts the `support@linktocard.com` mailbox also receives personal data (contact-form
      messages, support email, with Whop the alerts on a payment or membership that was not
      applied, which can name the buyer's email, and, once `0009_ai.sql` is applied (section 12,
      step 5), the AI abuse reports sent with the "Report this QR code" form: the reported link or
      image address, what the report says and, as reply-to, the reporter's email if given;
      `reportAbuse` in `src/ai/service.ts`). Privacy policy section 5 says how long our Whop
      alerts stay there (approved by Ahmad on 2026-11-30); section 7 has the weekly step that keeps
      it true. That the AI abuse reports pass through Resend to the mailbox, and how long they stay
      there, are drafts 13 and 14: approved by Ahmad on 2026-11-30 and in `site/content/privacy.md`
      (section 12, step 1 (d)), printed in production from deploy 3 on. The mailbox copy of each
      report is deleted by section 7's weekly step for the abuse reports, which keeps draft 14 true.
      Once you have chosen the mailbox host, add it to
      `site/content/privacy.md` and rebuild. If it is Cloudflare Email Routing forwarding to your
      own mailbox, name your mailbox provider too. Checked 2026-11-30 through the Cloudflare API:
      the MX records of `linktocard.com` are `route1/2/3.mx.cloudflare.net`, so Cloudflare Email
      Routing receives the mail; where it forwards `support@` is not recorded here, and the deploy
      token cannot read the routing rules (403 "Authentication error"). Ahmad reads it in the
      Cloudflare dashboard: `linktocard.com`, Email, Email Routing, Routing rules.

## 9b. Turnstile for the OG checker (optional, recommended)

Without it the checker allows 20 uncached checks per hour per IP and nothing else. With it,
visitors are asked to confirm they are human from the 6th check in an hour.

Prepared, not switched on (2026-11-30): production has neither key, and deploy 2 of the tool rollout
went out without them on 2026-11-30, as Ahmad's words allowed; the site key is still to come from
them. The free AI previews of deploy 3 (section 12) need it on every preview: until both keys are set they
are refused (503 `not_configured`), and production's AI pages offer none (`SITE_AI_FREE_PREVIEWS=off`); paid AI
images do not need it. The steps, what visitors see after each, and the way back are in GO-LIVE-PAID.md, "Step 2 in
detail", and README.md, "Turnstile". The order matters: the site key deployed first, the secret only
after.

- [ ] Cloudflare dashboard > Turnstile > Add widget: hostname `linktocard.com`, mode Managed.
- [ ] Put the site key (public) in `wrangler.toml` under `[env.production.vars]` as
      `TURNSTILE_SITE_KEY = "..."`, check the pending migrations (the note at the top of section 4; none is
      pending since deploy 3), then `npm run deploy:production`. The site's Content-Security-Policy already allows
      `https://challenges.cloudflare.com`. Visitors see no change yet. Deploy 3 is out (2026-12-01, section 12),
      so this is a normal deploy of the branch. `check:golive` refuses Cloudflare's
      test site keys (`1x00000000000000000000AA` and the like) under `[env.production.vars]`. The free AI
      previews also need `SITE_AI_FREE_PREVIEWS=on` in `deploy:production`, after the secret (section 12,
      "Free previews, later").
- [ ] Only then set the secret key: `npx wrangler secret put TURNSTILE_SECRET_KEY --env production`
      (Ahmad, outside the chat). From then on the checks are asked for.

## 10. PDF documents (staging first; production only after Ahmad approves)

PDF documents are built and tested against a mocked Browser Run binding; Browser Run cannot be
reached from the build environment. Real renders were checked on staging on 2026-11-25 and 26
(README.md, "Not verified"). The fixes of 2026-11-26 (README changelog) have not been deployed
to staging yet, so run the staging list below again after the next staging deploy. Production
has PDFs on since deploy 2 of the tool rollout (deployed 2026-11-30, version
`269d8f7f-bf0f-4d7c-9376-6b996659b5ea`; `PDF_ENABLED = "true"`, site built with `SITE_PDF=on`), with
HTML to PDF and the invoice and certificate generators, bulk documents, the PDF toolkit and email
images (section 11), and with the caps you approved: "Deploy 2 caps: approved. 10 free PDFs a day per
network plus a 20-minute daily free browser cap, failed renders on paid accounts 20 and 40. Free plan
images keep paying for PDFs, so draft 11 is not needed." Below, [x] marks what deploy 2 did and what
was checked on production with it.

Staging, for the first real renders:

- [ ] Apply the new migration (and any earlier one not applied yet):
      `npx wrangler d1 migrations apply DB --env staging --remote`. It adds `0006_pdf.sql` and
      `0007_browser_usage_plan.sql` (the plan each render was made on, read by the free brake).
- [ ] `npm run deploy:staging`. It builds the site with `SITE_PDF=on` and deploys the Worker with
      the `BROWSER` binding (`[env.staging.browser]` in `wrangler.toml`).
- [ ] `/api/config` on staging reports `"pdf_enabled": true`.
- [ ] Make a PDF on `/tools/html-to-pdf`, `/tools/invoice-generator` and
      `/tools/certificate-generator`, then one with `POST /v1/pdf` for each of the five starter
      templates (`/docs/pdf` has the request), and open one signed PDF link.
- [ ] Watch `npx wrangler tail --env staging` meanwhile, and work through the PDF list under
      "Not verified" in README.md. The two that would stop every PDF: the document itself
      must load with `allowRequestPattern: ['^data:']`, and the page count must be readable
      (a log line "page count cannot be read" means every PDF fails with 500).
- [ ] Browser time is recorded per attempt:
      `npx wrangler d1 execute DB --env staging --remote --command "SELECT source, status, browser_ms, pages FROM browser_usage ORDER BY created_at DESC LIMIT 10"`
- [ ] Remote images are fetched by the Worker only: put an image at an address whose requests
      you can see (a request-logging service, or a file on a server you control) in a
      document's `<img src>` and in a CSS `url()`, make the PDF, and check the log: each address
      was requested once, by the Worker's image fetcher (no Chrome User-Agent). This does not
      test `allowRequestPattern`: the sanitiser replaces every address it can see with a
      `data:` URI before the browser gets the document, so a browser request cannot happen here.
- [ ] `allowRequestPattern: ['^data:']` itself, the safety net for a gap in the sanitiser: call
      Browser Run directly, not through Link To Card, so that nothing rewrites the HTML. With an
      API token that has Browser Run - Edit (the deploy token does not), `POST
      https://api.cloudflare.com/client/v4/accounts/<account id>/browser-run/pdf` (Cloudflare's
      Browser Run docs, "PDF endpoint", have the curl form) with
      `{"html": "<link rel=stylesheet href=https://<logger>/a.css><img src=https://<logger>/b.png><style>p{background:url(https://<logger>/c.png)}</style><p>x</p>", "allowRequestPattern": ["^data:"], "setJavaScriptEnabled": false}`.
      Expect a PDF and no request at all in the logger. Any request means a sanitiser gap would
      reach the open web: keep PDFs off until it is understood.
- [ ] A Free account's PDF with a header and a footer (the `/docs/pdf` example footer): both
      print as plain text in the fixed style, with the page numbers, above the "Made with Link To
      Card" line on every page, and the response warns that their markup and styles were not
      used. The same request on a Starter account prints them as written, without the line.
- [ ] A PDF over the size limit (`PDF.maxPdfBytes`): print a document with one
      `data:image/png` made of identical noise rows, about 12000 x 1500 pixels (locally in
      Chromium that made a 54 MB PDF). Expect 422 `template_error` "The PDF is larger than 20 MB,
      ..." with `details.max_bytes`, nothing charged, and a `browser_usage` row with status 200,
      `pages` empty and `wall_ms` set. Whether Browser Run sends `Content-Length` on PDF answers
      is not known; it only decides whether the body is refused before or while it is read.
- [ ] The same failing request twice within `PDF.failedRenderMemoryMs` (10 minutes): the second
      answer is the same 422 with
      "(An identical request failed like this at ...)" at the end of the message, and no new
      `browser_usage` row.
- [ ] Optional, to see the budget alarm once: set `PDF_DAILY_BROWSER_MS_BUDGET = "1"` under
      `[env.staging.vars]`, deploy, make one PDF, and expect the email "Link To Card: PDF browser
      time over budget" at `SUPPORT_EMAIL` after the next run of the cron (every hour at minute
      17 since section 17; daily at 03:17 UTC before), naming the accounts that used the most
      browser time (account id, plan, minutes; no email address). If the `tool_usage` row
      `pdf-budget-alarm` has `expires_at` in the future and a positive `count` (an email went out
      in the 6 hours before), it comes on the first run after that row expires; with a negative
      `count` (an earlier attempt without a clear answer) the next run retries it, and it comes then
      unless the earlier one went out. A budget that
      low engages the automatic brake (below) only once free-tool PDFs and those Free accounts made
      while they held no top-up images have used that much browser time; a paid account's API, signed or
      bulk PDF does not (its Bulk preview, made by the free PDF tool, does). While it is on,
      free-tool PDFs (the Bulk preview included, on every plan) and the Free-plan PDFs of accounts
      that hold no top-up images answer 429 on staging with `Retry-After: 3600`. Remove the line
      and deploy again; the brake then lifts within a minute.
- [ ] Staging is public (workers.dev) with PDFs on as soon as it is deployed: the limits below
      apply there too, and its browser time is billed like production's.

Production, only when you approve PDFs:

- [x] Migrations: already applied before an earlier deploy (the note at the top of section 4);
      `npx wrangler d1 migrations list DB --env production --remote` should list nothing. Before
      deploy 2 (2026-11-30): `0001`-`0008` applied; only `0009_ai.sql` is pending, which waits for
      deploy 3 and was not applied.
- [ ] Turnstile was to come first (section 9b). Your words of 2026-11-30: "Turnstile: I'll get the
      widget created and send you the site key. Prepare deploy 2 to use it, but deploy 2 may go out
      without it, relying on the caps." Without it the free tools are limited only per IPv4 address
      or IPv6 /64: `PDF.toolPdfsPerHour` (5) PDFs per hour and `PDF.toolPdfsPerDay` (10) per UTC day
      from each, so one visitor with many IPv6 networks gets 10 from each network; the brake on free
      browser time (below: 20 minutes in 24 hours for the free tools and the Free-plan PDFs together; since
      option B, section 13, only Free-plan PDFs made without a top-up image count) bounds them all.
      Deploy 2 went out without Turnstile on 2026-11-30; it is still not set in production.
- [x] `wrangler.toml`, `[env.production.vars]`: `PDF_ENABLED = "true"` (deploy 2, with
      `BATCH_ENABLED`, `PDF_TOOLKIT_ENABLED` and `EMAIL_FIELDS_ENABLED`).
- [x] `package.json`: in `deploy:production`, change `SITE_PDF=off` to `SITE_PDF=on` (deploy 2:
      `SITE_FEATURES=previews,localpdf,apidocs,whop,linkcards,charts,integrations,pdf,batch,toolkit,email SITE_PDF=on`). Together
      with the legal dates below, update the tests that pin the production build and the legal dates on purpose, so that each launch is
      a deliberate change: `tests/node/site-features.test.ts` (the script), `tests/node/v3-site.test.ts`,
      `tests/node/production-site.test.ts`, `tests/node/production-docs-claims.test.ts` (what the
      production docs pages say while their tool is off), `tests/node/legal-pages.test.ts` (the
      production Terms equal to `89270a7` plus the counterfeit rule, the top-up lines, the four card sizes and the cards-from-links and chart blocks of deploy 1, `legalUpdated` 2026-11-25 and each
      legal page's date) and the date pins in `tests/node/site.test.ts`. They fail until updated: that is
      their job. Deploy 2 updated them, with `tests/node/helpers/production-switches.ts`, `home-tools`,
      `whop-site` and `pdf-site`, and `legal-pages` pins the exact pdf, batch, toolkit and email lines.
- [x] Deploy 2 dates the legal text instead of raising `legalUpdated` in `site/site.config.json`
      (it stays 2026-11-25): `updated.pdf`, `updated.batch`, `updated.toolkit` and `updated.email`
      2026-11-30 in the front matter of `terms.md` and `privacy.md`, with the drafts you approved
      ("Deploy 2 legal: approved, the existing text plus file drafts 1, 7 and 10"). Otherwise: set
      `legalUpdated` to the launch date. The PDF parts of the terms
      and the privacy policy go live with the PDF pages: in the terms, the immediate suspension when
      a counterfeit document is reported ("always urgent") and "and other files" in section 5. The
      rule against counterfeit or misleading documents itself has been in force in every build since
      2026-11-27 (owner decision). Saying "PDF approved" approves that text too; decide whether section 12
      of the terms calls for an email to account holders. The pages' own `updated:` dates need no
      change: the later date wins.
- [x] `npm test`, then `npm run deploy:production` (deploy 2, 2026-11-30: `npm test` passed with
      Workers 2920 passed, 1 skipped, and Node 926 passed; version
      `269d8f7f-bf0f-4d7c-9376-6b996659b5ea` deployed at 10:19:54 UTC; `check:deploy --checkout open`
      passed). Then `/api/config` reports `"pdf_enabled": true`: read on linktocard.com at 10:39 UTC,
      with `"batch": {"enabled": true, ...}`; a free HTML to PDF there answered 200 `application/pdf`
      (1 page, with "Made with Link To Card"). Not checked: a PDF through `POST /v1/pdf` (it needs an
      API key of your account).
- [ ] Turnstile (section 9b) also covers the free PDF tools: with `TURNSTILE_SECRET_KEY` set,
      they ask for it after `PDF.toolTurnstileAfterPdfs` PDFs per client and hour. With or without
      it, they make at most `PDF.toolPdfsPerHour` PDFs per client and hour and
      `PDF.toolPdfsPerDay` per client and UTC day (`src/pdf/limits.ts`; 429 with `Retry-After` to
      the next hour or to 00:00 UTC). A PDF counted there stays counted when its print fails.
- [ ] Cost: Browser Run is billed by browser time beyond what Workers Paid includes (check
      Cloudflare's current Browser Run pricing). What you were told on 2026-11-30: $0.09 per browser
      hour after 10 included hours a month; 0.23-1.2 s per PDF measured on staging, so about
      $0.000006-$0.00003 per PDF; a print that cannot finish about 61 s, or $0.0015. What bounds it,
      all in `src/config.ts` `PDF`:
      - The cron emails `SUPPORT_EMAIL` when the last 24 hours went over
        `PDF_DAILY_BROWSER_MS_BUDGET` (default `PDF.dailyBrowserMsBudget`): since section 17 it runs
        every hour (minute 17) and sends at most one email every 6 hours (`PDF.budgetAlarmEveryHours`), with the 5 accounts that
        used the most browser time in those 24 hours (account id, plan, minutes, render attempts;
        no email address); before, once per UTC day after 03:17 UTC, with the totals only. Attempts
        Browser Run reports no time for (timeouts, errors) count with their measured length.
      - Browser time per day (section 17): every render that reaches the browser, whatever its
        result, uses the account's `PDF.maxBrowserMsPerDay` (15, 60 and 180 minutes on Free,
        Starter and Pro, a Free account with top-up images at the Free value) for `POST /v1/pdf`
        and bulk rows, and `PDF.maxSignedBrowserMsPerDay` (15 and 60 minutes) for the signed links of
        all of its sites together; once less than 75 s of it is left, 429 until 00:00 UTC. That
        bounds Browser Run's own errors too: about 30 minutes ($0.045) per account and UTC day on Free
        and 4 hours ($0.36) on Pro (up to about twice that in a 24-hour window across 00:00 UTC).
      - Renders that reach the browser and fail because of the document (more than
        `PDF.maxPages` pages, a PDF over `PDF.maxPdfBytes`, a timeout, a document the browser
        cannot render, an unreadable page count), or need more images than are left (402 after
        rendering), are capped at `PDF.maxFailedRendersPerDay` per UTC day (20 on every plan since
        your caps of 2026-11-30):
        per account for `POST /v1/pdf`, and per site for signed PDF links, so visitors of a
        failing link can stop only that site's new signed PDFs. Signed links of all of an
        account's sites together have `PDF.maxFailedSignedRendersPerDay` (40 on every plan; a
        re-created site starts no new count), so one account's counted failures stay below
        `maxFailedRendersPerDay + maxFailedSignedRendersPerDay` (60) a day: at the measured 61 s
        of a print that cannot finish, about 1 browser hour, or $0.09, a day at worst on any plan
        for those failures (10 hours on a paid plan before 2026-11-30, with 200 and 400).
        Then 429 until 00:00 UTC. A render cut off before it ends counts as a failure.
        Browser Run's own errors (5xx that is not a timeout, 400, unreachable, busy, a body that
        stopped) do not count, so an outage on Cloudflare's side locks nobody out. They are not in
        that $0.09 bound either, and the brake bounds them only for the free tools and the Free
        accounts without top-up images. What bounds them: the browser time per day above (section 17,
        once deployed); the limit on renders at once (section 14, once deployed): at most 3 browser
        calls in flight per account on Free, top-up holders included, and 10 on Starter and Pro
        (`PDF.maxRendersInFlight`; `POST /v1/pdf`, bulk rows and signed links together), each place
        taken in the reservation batch before `RL_PDF_FREE` and the image downloads; and, under that
        limit, each render holds its place under the caps until its browser call ends, so the
        failed-render places alone allow one account at most 20 + 40 browser calls in flight at once
        (`POST /v1/pdf` and bulk rows; signed links; the places are counted per UTC day, so for at
        most a few minutes after 00:00 UTC, while calls that took their place the day before are
        still running, up to twice that), and Free API and signed renders, top-up holders'
        included, have the Free render rate limit (10 a minute). Whether a customer can make Browser
        Run fail like that on purpose is not verified: the report made after deploy 3, answered by
        the browser time per day (its option B, section 17) once that is deployed.
      - A failed document is remembered for `PDF.failedRenderMemoryMs` and the identical
        request is answered without rendering, so a failing signed link opened again and again
        uses the browser once per 10 minutes. Identical requests at the same time render once.
      - The automatic brake: while the browser time of the free tools (the dashboard's Bulk
        preview included, on every plan) and of Free-plan renders made without a top-up image (by
        the plan and top-up status recorded with each) in the last 24 hours is over `PDF.freeBrakeBudgetMultiple` times the daily budget
        (1 since your caps of 2026-11-30: 20 minutes of browser time with the default budget, about
        $0.03 a day at most, 10 hours a month, the amount included; 5, or 100 minutes, before), the
        free tools and the Free-plan renders of accounts that hold no top-up images answer 429; it
        lifts as that use ages out of the 24 hours. The API, signed and bulk PDFs of Starter and
        Pro keep rendering and their browser time never counts toward it. Since option B (section
        13) the same PDFs of a Free account that holds a top-up image keep rendering, and the browser
        time of those it makes while it holds one (checked once per request, before it renders or
        waits) never counts, also after it stops holding one
        (it is recorded with each render, `browser_usage.plan` `free_topup`); those it made while it
        held none count, also after it buys one. Stored PDFs keep being served. Lowering
        `PDF_DAILY_BROWSER_MS_BUDGET` and deploying engages it on purpose once tool PDFs and the
        Free-plan PDFs made without a top-up image have used that much browser time.
      - To stop PDFs completely, set `PDF_ENABLED = "false"` and deploy. That is a full stop:
        stored PDFs (`/i/...pdf`) and every signed `/v1/pdf` link, including PDFs customers
        have already paid for and invoice links already emailed, answer 503 until it is
        switched back.

## 11. Build v3 tools (staging first; production feature by feature)

Built and tested locally on 2026-11-26 and checked on staging the same day (README.md, "Build v3
tools" and "Not verified"). Each tool has a Worker switch in `wrangler.toml` and a site feature in
`SITE_FEATURES`. Turning a tool on in production is your approval, one tool at a time.

**What production has, by your decision of 2026-11-27** (deployed 2026-11-27, Worker version `f0eb445e`;
the audit fixes deployed the same day as `bb46082a`, then the analytics and Terms decisions as
`65d05a46`, then the new homepage and top-up wording on 2026-11-28 as
`7ad2e85a-6eec-42a6-8b69-41cf25c0fd9a`, then the cache fix the same day as `07d4ff54-7e2d-41a6-a037-00114058a34a`; roll
back to `7ad2e85a-6eec-42a6-8b69-41cf25c0fd9a`, or `65d05a46-7193-40bf-9a84-c4c2e3f2f7d8` before the new homepage):

- **On since the deploy of 2026-11-27 (`npm run deploy:production`):** the site build
  `SITE_FEATURES=previews,localpdf,apidocs SITE_PDF=off`. It publishes the tools hub `/tools`, the
  five one-app preview checkers (`/tools/x-card-validator`, `/tools/linkedin-post-preview`,
  `/tools/slack-link-preview`, `/tools/discord-embed-preview`, `/tools/whatsapp-link-preview`),
  `/tools/merge-pdf` and `/tools/image-to-pdf` (in the browser, nothing uploaded or counted), and
  the docs pages `/docs/bulk`, `/docs/pdf-tools`, `/docs/link-cards` and `/docs/email-images`
  (`/docs/integrations` stayed out; deploy 1 below publishes it). Each docs page opens with a
  notice that its API is not switched on yet on linktocard.com, is `noindex` and is left out of
  `sitemap.xml` and the docs navigation. The footer of every page, the verification page's
  included, gains Merge PDF, Image to PDF and All free tools; the pricing page gains two lines that
  say the free tools count nothing. `tests/node/production-site.test.ts` proves that nothing else
  on the site changes.
- **Off until deploy 2 of the rollout (deployed 2026-11-30, below):** PDF documents (`PDF_ENABLED`),
  bulk documents (`BATCH_ENABLED`), the PDF toolkit API (`PDF_TOOLKIT_ENABLED`) and email images
  (`EMAIL_FIELDS_ENABLED`) were `"false"` in production, and their site features (`pdf`, `batch`,
  `toolkit`, `email`) out of its site build, waiting for your words "PDF approved, enable it"; your
  words of 2026-11-30 approved the four tools for deploy 2 (below).
- **Deploy 1 of the tool rollout (deployed 2026-11-30, version `a94fefcc-4dd2-4277-9b65-0ac75675277f`):** your words of 2026-11-30, "Approved: turn
  on all 12 staging tools in production, in three deploys". Deploy 1 is cards from links
  (`LINK_CARDS_ENABLED = "true"` under `[env.production.vars]`, site feature `linkcards`), chart images
  (`CHARTS_ENABLED = "true"`, site feature `charts`) and the Zapier, Make and n8n docs page (site
  feature `integrations`, no switch): `deploy:production` builds
  `SITE_FEATURES=previews,localpdf,apidocs,whop,linkcards,charts,integrations SITE_PDF=off`. It adds
  the four chart maker pages, `/docs/charts` and `/docs/integrations`; `/docs/link-cards` loses its
  notice and joins the sitemap and the docs navigation; the terms and the privacy policy print their
  existing cards-from-links and chart maker blocks, whose wording and dates wait for your OK before
  the deploy. The invoice and certificate generators are not in it: they render PDFs with Browser Run
  and share `PDF_ENABLED` and the `pdf` site feature with HTML to PDF, so they come with deploy 2.
  The Worker version is recorded here and in README.md after the deploy.
- **Deploy 2 of the tool rollout (deployed 2026-11-30, version `269d8f7f-bf0f-4d7c-9376-6b996659b5ea`):** your words of 2026-11-30, "Any use that
  costs us money must draw on the Whop plans or credits (Starter, Pro, top-up). Give free users only a
  small free allowance with a hard daily cap."; "Deploy 2 caps: approved. 10 free PDFs a day per network
  plus a 20-minute daily free browser cap, failed renders on paid accounts 20 and 40. Free plan images
  keep paying for PDFs, so draft 11 is not needed."; "Deploy 2 legal: approved, the existing text plus
  file drafts 1, 7 and 10." Deploy 2 is HTML to PDF and the invoice and certificate generators
  (`PDF_ENABLED = "true"`, site feature `pdf`), bulk documents (`BATCH_ENABLED = "true"`, `batch`), the
  PDF toolkit API (`PDF_TOOLKIT_ENABLED = "true"`, `toolkit`) and email images
  (`EMAIL_FIELDS_ENABLED = "true"`, `email`) under `[env.production.vars]`: `deploy:production` builds
  `SITE_FEATURES=previews,localpdf,apidocs,whop,linkcards,charts,integrations,pdf,batch,toolkit,email SITE_PDF=on`.
  It adds `/docs/pdf`, the three free PDF tool pages, the three PDF guides and the email images guide;
  `/docs/bulk`, `/docs/pdf-tools` and `/docs/email-images` lose their notice and join the sitemap and the
  docs navigation; the terms and the privacy policy print their pdf, batch, toolkit and email blocks
  with drafts 1, 7 and 10, dated `updated.pdf`, `updated.batch`, `updated.toolkit` and `updated.email`
  2026-11-30 (`legalUpdated` stays 2026-11-25). The caps, in `src/config.ts` `PDF`: the free PDF tools
  `toolPdfsPerHour` 5 and, new, `toolPdfsPerDay` 10 per network; `freeBrakeBudgetMultiple` 1 (20 minutes
  of free browser time in 24 hours); `maxFailedRendersPerDay` 20 and `maxFailedSignedRendersPerDay` 40 on
  every plan. Turnstile is prepared, not switched on (section 9b): deploy 2 went out without it.
  Already in place: the `BROWSER` binding, the queue and migrations `0006`-`0008` (11a); the
  `{{open}}` query of 11c ran on production on 2026-11-30 and returned 0 rows. `AI_ENABLED` stays
  `"false"`. Deployed 2026-11-30 at 10:19:54 UTC from commit `d509abd` (staging
  `cb70e5d1-085a-4918-9451-842d82dcacf5`), after typecheck, `npm test`, smoke and `check:golive`
  passed; production's D1 had `0001`-`0008` applied, and only `0009_ai.sql`
  (deploy 3) pending, not applied. After it `check:deploy --checkout open` passed and the live checks
  in README.md ("Status, stated plainly") held: one free HTML to PDF, the new pages without a notice,
  401 `invalid_api_key` for a bad key on `/v1/batches`, `/v1/pdf-tools/merge` and `/v1/pdf`, and 404
  for `GET /v/<unknown id>`. Not checked, as each needs an API key of your account: a PDF through
  `POST /v1/pdf`, a real batch, a toolkit merge and an email-image URL with `open`. Still yours to
  decide (README.md, "Free use, capped"): a Free account that holds top-up images counts as Free for
  the free brake (since decided, 2026-12-01: option B, section 13), and about 20 prints that hit
  Browser Run's ~61 s timeout engage the brake for all free use for up to 24 hours (since option B:
  for the free tools and the Free accounts without top-up images). The way back is `a94fefcc-4dd2-4277-9b65-0ac75675277f` (deploy 1):
  after it, `/v1/pdf`, `POST /api/tools/pdf`, `/v1/batches`, `/api/batches` and `/v1/pdf-tools/...`
  answer 503, and so does every stored `/i/...pdf`; `/v/...` answers its 503 notice page; batch rows
  still queued fail, uncharged; and the open-field images of emails sent since answer 403 once caches
  let the request through.
- **Not approved:** publishing the Zapier, Make and n8n connectors on the three platforms (your work,
  `integrations/README.md`); their docs page says they are being prepared for listing.
- **Deploy 3 of the rollout (deployed 2026-12-01, version `5584884f-60cf-4910-99d3-51617b908a95`):** the AI image tools, built on 2026-11-28 and on
  staging since then. Your words of 2026-11-30 approve their numbers, drafts 8 and 9, indexing and migration
  `0009_ai.sql` "once, at deploy 3 only", and hold the deploy until you confirm Whop's rules on AI images and do the
  phone QR scan. Whop's rules: confirmed in writing on 2026-11-30 (section 12, step 1 (a)); the phone QR scan:
  passed on 2026-12-01 (step 1 (b)). The change is live: `AI_ENABLED = "true"` under `[env.production.vars]`, and `ai` in `SITE_FEATURES=`
  of `deploy:production` with `SITE_AI_INDEX=on` and `SITE_WEB_RISK=off`. The runbook, in order, with each step's result, is section 12; the
  checklist of the tools themselves is [GO-LIVE-AI.md](GO-LIVE-AI.md).
- **Unchanged:** Paddle, the webhook and `CHECKOUT_ENABLED`.

### 11a. Before the next deploy of each environment (whatever it is for)

- [x] Create the queue the environment's `wrangler.toml` section binds, once per environment, or
      `wrangler deploy` fails (staging 2026-11-26, production 2026-11-27):

```sh
npx wrangler queues create linktocard-batch-staging
npx wrangler queues create linktocard-batch-production
```

- [x] Apply the migrations before the code that uses them. Production had `0001`-`0005`;
      `0006_pdf.sql`, `0007_browser_usage_plan.sql` and `0008_batches.sql` were applied on 2026-11-27
      before that day's deploy (section 4); the D1 Time Travel bookmark taken just before was
      `00000010-00000000-00005130-f91334fbd3a021a4216f5f2af1d966f7`, and the Worker version before
      the deploy `69b021dd-7ff5-421a-9ce5-ac708078a28d`. `0009_ai.sql` (the AI tables) is not for these tools: it is applied once, at deploy 3 only (section 12). The charge-once records of email images are rows of
      `tool_usage` (migration `0005`), and the free pages need no migration of their own.

```sh
npx wrangler d1 migrations apply DB --env staging --remote
npx wrangler d1 migrations apply DB --env production --remote
```

- [ ] The production queue must exist even with `BATCH_ENABLED = "false"`: `wrangler.toml` binds it in
      `[env.production]` whatever the switches say, and `wrangler deploy --env production` fails
      without it. Check with `npx wrangler queues list`.
- [ ] Know what goes live with any production deploy, switches or not: the approved free pages above;
      the `email` size (1200 x 400) in the API, the size lists of the docs and the dashboard's size
      picker, which the five social starter templates refuse with 400 `invalid_request`
      (`details.reason` `size_not_supported`; the dashboard's URL builder and preview answer it too,
      and its size picker offers a starter only the sizes it is laid out for, falling back to Link
      preview); the charge-once code of email images, which
      does nothing while `EMAIL_FIELDS_ENABLED` is `"false"`; the verification page's footer read
      from the static site (`/assets/partials/footer.html`); `/api/sign` refusing
      `open` as a data name; `/v/*` reaching the Worker, which answers a "not available" page (503)
      while `BATCH_ENABLED` is `"false"` (with no canonical URL), and the certificate revoke routes
      answering 503 `not_configured` before any key or session check; the Terms of `89270a7` plus the
      counterfeit rule, dated 27 November 2026, and the privacy policy of the same date, which names
      Cloudflare Web Analytics; the site's CSP that lets the Web Analytics script run. With deploy 1
      of the rollout (deployed 2026-11-30): cards from links, chart images, `/docs/integrations`,
      and the cards-from-links and chart maker blocks of the terms and the privacy policy. With deploy
      2 of the rollout (deployed 2026-11-30): PDF documents with the three free PDF tools, bulk documents, the PDF toolkit API and
      email images, their pages and docs, and their blocks of the terms and the privacy policy. With deploy 3 (deployed
      2026-12-01, section 12): the AI image tools, their four pages (indexed), the dashboard's AI images tab, the
      `/v1/ai/...` API, and their blocks of the terms and the privacy policy with drafts 8 and 9; it needs
      `0009_ai.sql` applied first. The two email starter templates do not: they answer 404
      everywhere while `EMAIL_FIELDS_ENABLED` is `"false"`, and the free playground never offers them. The bundle is about
      3.2 MB gzipped (README.md, "Deploying").

### 11b. Staging

- [ ] 11a for staging, then `npm run deploy:staging` (all nine site features, `localpdf` and `apidocs`
      included, and `SITE_PDF=on`; all four switches are `"true"` under `[env.staging.vars]`).
- [ ] `/api/config` on staging reports `"pdf_enabled": true` and a `batch` block with `"enabled": true`.
- [ ] **Bulk documents:** in the dashboard's **Bulk documents** tab, upload a CSV of a few
      certificates, preview row 1, start the batch, follow it to Finished, download the ZIP, open
      a verification page, revoke one and check `/v/{id}.json` says revoked. Repeat with the
      `POST /v1/batches` quickstart of `/docs/bulk`. Print one certificate and scan its QR code with
      a phone. Make one verified certificate on a Free account: the free mark and the QR code must
      both be readable. Watch `npx wrangler tail --env staging`, and
      `npx wrangler d1 execute DB --env staging --remote --command "SELECT source, status, wall_ms FROM browser_usage ORDER BY created_at DESC LIMIT 10"`
      should show `batch` rows.
- [ ] **PDF toolkit:** run each operation of `/docs/pdf-tools` once, with a `url`, a `pdf_id` and an
      upload; open a result's `url`; a Free account's result carries the mark on every page. Try a
      `url` file near the input limit: a download must finish within the image fetcher's timeout
      (`LIMITS.imageFetchTimeoutMs`); if large files time out, give the toolkit its own timeout in
      `src/config.ts`.
- [ ] **Cards from links:** `POST /v1/cards/from-url` for one of your own pages, and a signed
      `/v1/link/...` URL in a page's `og:image`, checked with the OG checker.
- [ ] **Email images:** sign the worked example of `/docs/email-images` with your staging site's
      secret, put it into a test email of your email platform with its merge tag, and send it to a
      contact named `Zoë & Jo`.
- [ ] **Free pages:** `/tools`, the five one-app preview pages, `/tools/merge-pdf` and
      `/tools/image-to-pdf` in Chrome, Firefox and Safari and on a phone.
- [ ] **Connectors:** test each one against staging with a staging API key, as
      `integrations/README.md` ("Before any of them") describes.
- [ ] Emergency brakes on staging, once: `BATCH_ENABLED = "false"` and a deploy makes rows that
      arrive fail with `not_configured`, uncharged; `npx wrangler queues pause-delivery linktocard-batch-staging`
      holds the queue's messages without failing them (`resume-delivery` continues). Both are
      listed by the installed Wrangler's `wrangler queues --help`.

### 11c. Production, one tool at a time

For each tool you approve, in one change:

1. `wrangler.toml`, `[env.production.vars]`: its switch to `"true"`.
2. `package.json`, `deploy:production`: add its site feature to `SITE_FEATURES=`, keeping
   `previews,localpdf,apidocs` (for example `SITE_FEATURES=previews,localpdf,apidocs,batch` with
   `SITE_PDF=on`: the build refuses `batch` or `toolkit` without `pdf`), and
   update the tests that pin the production build and the legal dates on purpose, so that each launch is
   a deliberate change: `tests/node/helpers/production-switches.ts` (each switch's production value
   and the `deploy:production` site build, one entry per switch; deploy 1 changed `LINK_CARDS_ENABLED`
   and `CHARTS_ENABLED`, deploy 2 `PDF_ENABLED`, `BATCH_ENABLED`, `PDF_TOOLKIT_ENABLED` and
   `EMAIL_FIELDS_ENABLED`), `tests/node/site-features.test.ts` (the script), `tests/node/v3-site.test.ts`,
   `tests/node/production-site.test.ts`, `tests/node/production-docs-claims.test.ts` (what the
   production docs pages say while their tool is off), `tests/node/legal-pages.test.ts` (the
   production Terms equal to `89270a7` plus the counterfeit rule, the top-up lines, the four card sizes and the cards-from-links and chart blocks of deploy 1, `legalUpdated` 2026-11-25 and each
   legal page's date) and the date pins in `tests/node/site.test.ts` (with step 3). With its feature on, the tool's docs page loses its
   "Not switched on yet" notice and joins the docs navigation and the sitemap by itself.
3. `site/site.config.json`: set `legalUpdated` to the launch day when the tool has text in the terms
   or the privacy policy (bulk documents, the PDF toolkit, cards from links, email images). That text
   goes live with the tool's site feature, and the date tells readers that the pages changed. Deploys
   1 and 2 dated it per feature instead (`updated.<feature>` in the page's front matter, the same
   effect on the pages that print the text), and left `legalUpdated` at 2026-11-25.
4. 11a done for production; then `npm test` and `npm run deploy:production`.

| Tool | Needs first | Switch | Site feature | Then check |
| --- | --- | --- | --- | --- |
| Bulk documents (deploy 2 of 2026-11-30) | PDFs on in production (section 10), 11a | `BATCH_ENABLED` | `batch` | `/api/config` has `"batch": {"enabled": true, ...}`; one small batch |
| PDF toolkit (deploy 2 of 2026-11-30) | PDFs on as well: its results are served under `/i/...pdf`, which answers 503 while `PDF_ENABLED` is off | `PDF_TOOLKIT_ENABLED` | `toolkit` | one merge, and its `url` opens |
| Cards from links (deploy 1 of 2026-11-30) | nothing | `LINK_CARDS_ENABLED` | `linkcards` | one card from your own page |
| Email images (deploy 2 of 2026-11-30) | the `{{open}}` query below (0 rows on 2026-11-30) | `EMAIL_FIELDS_ENABLED` | `email` | one open-field URL in a test email |
| One-app preview pages and `/tools` | nothing; approved for production on 2026-11-27 | none | `previews` | the six pages load |
| Merge PDF and Image to PDF (in the browser) | nothing; approved for production on 2026-11-27 | none | `localpdf` | both make a PDF from two files |
| The docs pages of tools that are off, with their notice | nothing; approved for production on 2026-11-27 | none | `apidocs` | each opens with its notice |
| Connectors page (deploy 1 of 2026-11-30) | the connectors published (below) or still "being prepared" | none | `integrations` | the page's status line matches reality |
| Chart images (deploy 1 of 2026-11-30) | your OK (below) | `CHARTS_ENABLED` | `charts` | `/tools/chart-maker` draws a chart; one signed chart URL and one `POST /v1/charts` each answer, and their second request says `X-LTC-Credits-Used: 0` |

- **Connectors.** Publishing them is your work in your own accounts; the steps, the accounts each
  platform needs and what could not be tested here are in `integrations/README.md` ("Publishing:
  what Ahmad does"). A step whose tool is off in production stops with "... is not enabled yet.", so
  switch the tool on first or leave the step out of that version. `/docs/integrations` says the
  connectors are being prepared for listing; when one is listed, change that text and the test in
  `tests/node/v3-docs-draft.test.ts` that forbids saying so.
- **Chart images (built 2026-11-28; your OK of 2026-11-30, deploy 1, deployed 2026-11-30).** The
  change is made, together with cards from links and the connectors page: `CHARTS_ENABLED = "true"`
  under `[env.production.vars]` in `wrangler.toml`; `charts` in `SITE_FEATURES=` of
  `deploy:production` (`previews,localpdf,apidocs,whop,linkcards,charts,integrations`); and the tests
  that pin the production build updated on purpose (`tests/node/helpers/production-switches.ts`,
  `site-features`, `production-site`, `home-tools`, `charts-site`, `forbidden-deps`, `wrangler-v3`,
  `whop-site`, `ai-site`, `legal-pages`, `production-docs-claims` and `v3-site` under `tests/node/`).
  The privacy policy's chart maker line is dated with `updated.charts` (28 November 2026), earlier
  than the Whop date production prints (30 November 2026), so production's date does not move;
  production's Paddle build would show 28 November. No migration is needed (the charge records are
  rows of `tool_usage`).
- **Cost.** A batch's documents are PDFs: Browser Run time, the PDF cost alarm (hourly since section 17)
  and the free brake (section 10) cover them, the failed-render cap counts them per account like `POST /v1/pdf`, and
  each environment's queue consumer renders at most `BATCH.maxConsumerConcurrency` rows at a time,
  each at least `BATCH.minRowMs`. The toolkit runs in the Worker (CPU, no browser) behind `RL_PDF_TOOLS`
  per key; link cards behind the daily page checks per key or site; email images behind
  `EMAIL_FIELDS.maxUniqueRendersPerDay` per site.
- **Before turning email images on in production:** a URL that a customer's own code signed with a
  parameter named `open` (allowed while the switch is off, though `/api/sign` refuses it) is read
  differently once it is on. When its value is not a list of field names (`open=Mon-Fri 8-18`) it
  keeps working as before; when it is one (`open=daily`), the field it names becomes unsigned and
  `{{open}}` renders empty. Look for custom templates that use it:
  `npx wrangler d1 execute DB --env production --remote --command "SELECT id, user_id FROM templates WHERE deleted_at IS NULL AND (html LIKE '%{{open}}%' OR html LIKE '%{{ open }}%')"`,
  and tell their owners to rename the parameter first. Ran on production on 2026-11-30, before deploy
  2: 0 rows (the one production account is a Free account).
- **Stopping a tool:** its switch to `"false"` and a deploy: since deploy 3 (2026-12-01) the branch's
  `npm run deploy:production`, or a `wrangler rollback` where that is enough (section 12, "Another production
  deploy before deploy 3 (history)"). What stopping a tool does to things customers already have, not only
  to new requests:
  - **Bulk documents** (`BATCH_ENABLED`): rows still queued fail with `not_configured`, uncharged.
    `GET /v1/batches`, a batch's status and its ZIP downloads answer 503, finished and paid batches
    included; each document's own `/i/...pdf` link keeps working while `PDF_ENABLED` is on.
    Verification pages answer a "not available" page; printed QR codes work again once it is back
    on. To hold rows instead, `npx wrangler queues pause-delivery linktocard-batch-production`
    keeps their messages, but only for the queue's message retention (4 days by default, up to 14
    when configured, per Cloudflare's Queues limits page; `src/config.ts` BATCH assumes 4): messages older than
    that are deleted, and the daily cleanup fails the rows of batches older than
    `BATCH.staleAfterDays` (5) days, uncharged. Resume within that time.
  - **PDF toolkit** (`PDF_TOOLKIT_ENABLED`): new requests answer 503; stored results stay under
    `/i/...pdf` while `PDF_ENABLED` is on.
  - **Cards from links** (`LINK_CARDS_ENABLED`): every `/v1/link/...` URL answers 503, stored cards
    included, so the `og:image` of every page that uses one breaks until it is back on.
  - **Email images** (`EMAIL_FIELDS_ENABLED`): every open-field image in emails already sent
    answers 403 `invalid_signature` (values already rendered and paid for included) once the edge
    and the mail providers' image caches let the request through, so readers see broken images. The
    email starters answer 404 for any URL that names them. Turn it off only when a broken image is
    better than what it stops. Charge records stay for up to 400 days
    (`EMAIL_FIELDS.chargeMemoryDays`). If the tool is switched back on, images that were already
    counted re-render without being counted again.

## 12. Deploy 3: the AI image tools (deployed 2026-12-01)

**State: deployed on 2026-12-01.** Production Worker `linktocard-production`, version
`5584884f-60cf-4910-99d3-51617b908a95` at 100% (created 11:31:50 UTC), deployed with `npm run deploy:production` from
branch commit `e71cec5` (section 6); migration `0009_ai.sql` applied to production's D1 at 11:31 UTC (step 5), D1
time-travel bookmark before it `00000034-00000000-00005134-9088580a311f05c67cd6989dbf76a52e`; staging ran the same
commit first, version `86da1772-ad9d-4b1c-85c5-ccff849c503c` (step 3). `check:deploy --checkout open` passed and the
live checks of step 9 passed; the paid test of step 9, yours, is still to do. The rollback target is deploy 2,
`269d8f7f-bf0f-4d7c-9376-6b996659b5ea` (step 10). Your words of 2026-12-01: "QR scan result: all codes worked on both iPhone and Android, including code 4 (the link ended in last=END-OF-LINK-7Q4Z) on the printed A4 page 1 at 7 cm, and all four on-screen PNGs. Deploy 3 is approved for production, built from the recorded commit, with the hub homepage and the legal changes, and the AI pages' date set to the deploy day. Set the migration variable and apply 0009_ai.sql once. Rollback target is 269d8f7f. Print-size line: ship it with the 0.5 mm numbers per your rule. After deploy 3 is verified live, ship option B (the brake) as its own deploy."
Option B (the top-up exemption from the free brake) comes next, as its own deploy; it is not part of deploy 3.
Your words of 2026-11-30: "Deploy 3: numbers approved (Workers AI,
1 credit per image, Free plan images don't pay, 3 previews per IP per day, $2.20 daily global cap, 100 per account per
day). Lower the staging AI cap. Drafts 8 and 9 approved. AI pages may be indexed. I allow migration 0009_ai.sql to be
applied once, at deploy 3 only. Do not deploy 3 until I confirm Whop's rules on AI images and do the phone QR scan."
Whop's rules on AI images: confirmed in writing on 2026-11-30 (step 1 (a)). The phone QR scan: passed on 2026-12-01
(step 1 (b)).
Deploy 3 is the OG image generator, bulk blog covers and AI QR code art (`/tools/og-image-generator`,
`/tools/bulk-blog-covers`, `/tools/ai-qr-code-art`), `/docs/ai-images` and the `/v1/ai/...` API. The change is in the
repository and in production: `AI_ENABLED = "true"` under `[env.production.vars]` (`AI_PROVIDER = "workers-ai"` and `[env.production.ai]`
were there already), and `deploy:production` builds
`SITE_FEATURES=previews,localpdf,apidocs,whop,linkcards,charts,integrations,pdf,batch,toolkit,email,ai SITE_PDF=on SITE_AI_INDEX=on SITE_WEB_RISK=off SITE_AI_FREE_PREVIEWS=off`
(the four AI pages indexed and in `sitemap.xml`; no Web Risk text, as the Worker has no `WEB_RISK_API_KEY`; no free AI
preview on the pages, as production has no Turnstile yet). The
terms and the privacy policy print their AI text with drafts 8 and 9, and the privacy policy with drafts 12 to 15 too
(draft 15 since 2026-12-01 in draft 16's wording, step 1 (d)); since 2026-12-01 both also print drafts 16 to 19 (the
privacy policy 16 and 18, the terms 17, 17b and 19, step 1 (d)), dated `updated.ai` 2026-12-01, the deploy day ("The
legal date"). Since 2026-12-01 the privacy policy also says, in every build, where the playground's previews come from
(section 5: "the playground of the share card builder", step 1 (d)), dated by its own `updated`, also 2026-12-01.

**The deploy 3 guard (your words of 2026-11-30: "land the pre-deploy guard first, so npm run deploy:production refuses
deploy 3 until I confirm"), taken out on 2026-12-01, once deploy 3 was live.** Until then `deploy:production` ran
`scripts/deploy3-guard.ts` first, then `check:golive`, and both held deploy 3 until the shell set
`DEPLOY3_OWNER_CONFIRMED=whop-ai-rules,phone-qr-scan` (after step 1 (a) and (b)) and `DEPLOY3_MIGRATION=0009_ai.sql`
(after step 5); they were set in step 6, in the one shell of step 7, and unset after it. The commit that recorded
deploy 3 took the hold out ("After the deploy", at the end of this section): `deploy:production` is now
`npm run check:golive`, then the build and `wrangler deploy`, and needs no variable. It kept the checks of how
`wrangler.toml` is read: `check:golive` reads it line by line and also as wrangler itself reads it for
`--env production` (wrangler's own `unstable_readConfig`, on this machine, with no network and no login), and refuses
where the two disagree on `AI_ENABLED`, `TURNSTILE_SITE_KEY` or a daily AI budget (a quoted key with an escape, for
example), where wrangler cannot be loaded (run `npm ci`) or cannot read the file, and where `wrangler deploy` would read
another file than `wrangler.toml` (a `wrangler.json` or `wrangler.jsonc` here or in a directory above, which wrangler
prefers): `goLiveWranglerReadProblems` (`unreadVarProblems` and `wranglerVarProblems` of `scripts/deploy3-guard.ts`)
and `wranglerConfigFileProblems`. It also refuses a Cloudflare Turnstile test site key (staging's
`1x00000000000000000000AA` and the like) under `[env.production.vars]` (`goLiveTurnstileProblems`), which reads only
the line form, so the readers above are what catch a `TURNSTILE_SITE_KEY` that wrangler reads otherwise.
`tests/node/deploy3-guard.test.ts` and `tests/node/deploy3-golive.test.ts` pin them. They guard the npm script only:
a bare `wrangler deploy --env production` runs none of them.

**Another production deploy before deploy 3 (history).** Until deploy 3 was out, the branch's
`npm run deploy:production` was deploy 3, and any other production deploy was to be built from deploy 2's state (a git
worktree at `6779ffa`, the last deploy-2 commit, plus the one change). None was made: production ran deploy 2,
`269d8f7f-bf0f-4d7c-9376-6b996659b5ea`, until deploy 3 replaced it. From deploy 3 on, any later production deploy (a
switch-off from GO-LIVE-PAID.md or GO-LIVE-WHOP.md, a tool stopped as in 11c, the Turnstile site key, option B) is a
normal `npm run deploy:production` from the branch, after `npm test` and with your OK. The rollback target for the next
production deploy is deploy 3's version, `5584884f-60cf-4910-99d3-51617b908a95`
(`npx wrangler rollback 5584884f-60cf-4910-99d3-51617b908a95 --env production -m "<why>"`; GO-LIVE-PAID.md, "Way
back"); `269d8f7f-bf0f-4d7c-9376-6b996659b5ea` stays deploy 2's version, for the record and for step 10.

The approved numbers, where they live and what enforces them (nothing in `wrangler.toml` overrides them for
production; staging keeps its lower budgets, `AI_DAILY_NEURON_BUDGET = "20000"` and `AI_FREE_DAILY_NEURON_BUDGET = "2000"`).
The tests in the last column check the defaults and how the code enforces them; `tests/ai-turnstile-off.test.ts` runs
the Worker with production's variables as the test writes them, not as `wrangler.toml` has them.
`tests/node/deploy3-golive.test.ts` reads `wrangler.toml` itself: production may set no budget above the defaults (or one
the Worker would ignore), and staging must keep 20,000 and 2,000.

| Approved | In the code | Enforced by, and the test |
| --- | --- | --- |
| Workers AI | `AI_PROVIDER = "workers-ai"` and the `AI` binding of `[env.production.ai]`; the model and the check model in `AI` of `src/config.ts` | `src/ai/provider.ts` |
| 1 credit per image | `AI.creditsPerImage` (1) | `src/ai/service.ts` charges it per cover, QR code, batch cover and first view of a signed cover URL; `tests/ai-covers.test.ts`, `tests/ai-turnstile-off.test.ts`. The credit is held before the first model call (`holdAiCredit`) and the charge takes it in the same batch, so with credits for one image, parallel requests make one image and the others answer without a model call: 402 once the credit is spent, 503 `ai_busy` (`credits_held`) while it is only held. The paid work runs in `waitUntil`, so a client that goes away after the model call still has its image stored and charged; a hold whose request called the model and whose Worker stopped before the charge lasts `AI.modelCreditHoldMs` (5 minutes from the request's start, longer than any request may still run: `AI.modelRequestMs`, 3 minutes), so the credit is not taken and cannot pay for another model call meanwhile; until it expires, the account's requests that need it answer 503 `credits_held` with `details.held_until`, and a bulk item waits for it and never fails for it (it pauses the job after `AI.bulkHeldCreditsWaitMs`, 10 minutes). A cover with a fixed id (signed cover URL, bulk item) is made by one request at a time (`claimCover`), and other views of it wait for that one but never make it themselves (only a bulk item does); `tests/ai-credit-hold.test.ts`, `tests/ai-stopped-requests.test.ts`. An AI cover or QR code is served from `/i/ai/` and listed only once it is charged: the batch that takes its credit marks it (`markAsset` in `src/lib/quota.ts`, `servedSql` in `src/ai/storage.ts`), and a bulk delivery charges, with no model call, a cover that an earlier delivery stored but could not charge (`takeOverPendingBefore`), with the credit hold that delivery kept for it (`keep`, when its take failed without an answer); a bulk item whose cover was charged is never failed or cancelled and ends done, counted in the job's `credits_used`: every batch that writes an item's status runs the paid-cover rule in the same transaction (`SETTLE_PAID_SQL` in `bookkeeping`, `src/ai/batches.ts`: a retry, the last try, the kill switch, an account that is gone, a pause, a resume, a cancel, a delivery that makes nothing, the daily sweep, which goes by a job's last activity, and the owner's deletion of the cover, which settles its item first: `settleBeforeDelete`), with `paidPresetCover` before an item would fail; a delivery that finds an item claimed by a try that stopped without writing it waits for the claim to time out, also in a paused or cancelled job, and then makes it, queues it again or cancels it (`waitForClaim`); `tests/ai-unpaid-images.test.ts`, `tests/ai-paid-items.test.ts`. Since the change of section 15 (prepared, not deployed), one that is still unpaid after `AI.unpaidImageKeepDays` (7) days is deleted by the daily cleanup (`deleteUnpaidAiImages` in `src/ai/storage.ts`), and the take requires the exact image row it read (`AI_ASSET_STORED` in `src/lib/quota.ts`), so a deleted image is never charged; `tests/ai-unpaid-cleanup.test.ts` |
| Free plan images don't pay | `AI.freePlanAllowance` (`false`) | 402 `ai_credits_required` unless Starter, Pro or top-up images pay (`src/ai/service.ts` `holdAiCredit` before a model call, `assertCanPay` where none is called); `tests/ai-uploads-retry.test.ts`, `tests/ai-turnstile-off.test.ts`, `tests/ai-credit-hold.test.ts` |
| 3 free previews per IP a day | `AI.freePreviewsPerIpPerDay` (3; and 1 per page, `AI.freePreviewsPerPagePerIpPerDay`) | `src/ai/limits.ts` `reserveFreePreview`, per IPv4 address or IPv6 /64 and UTC day, 429 after; `tests/ai-covers.test.ts` |
| Free previews need Turnstile | both `TURNSTILE_SITE_KEY` and the secret `TURNSTILE_SECRET_KEY` | `src/ai/limits.ts` `assertTurnstile`: without both, every free preview answers 503 `not_configured` (`details.reason` `turnstile_not_configured`) before anything is counted or drawn; `tests/ai-turnstile-off.test.ts`. In production, Cloudflare's test values count as none (`freePreviewsReady`; `tests/ai-billed-output.test.ts`), and `check:golive` refuses a Turnstile test site key under `[env.production.vars]` (`tests/node/deploy3-golive.test.ts`). The site offers free previews only when built with `SITE_AI_FREE_PREVIEWS=on`; `deploy:production` sets `off` (`tests/node/production-site.test.ts`, `tests/node/ai-site.test.ts`) |
| $2.20 daily global cap | `AI.dailyNeuronBudget` (200,000 estimated neurons a day, about $2.20 at $0.011 per 1,000) | `src/ai/budget.ts` `reserveBudget`: 503 `ai_busy` until 00:00 UTC, nothing charged; `tests/ai-covers.test.ts` ("spend cap"). Every model call that may be billed counts its estimate: one that answered, an answer with no usable image included (`BilledModelError` in `src/ai/provider.ts`), and one that ran out of time (`src/ai/checks.ts`; `tests/ai-billed-output.test.ts`). `AI_DAILY_NEURON_BUDGET` in `wrangler.toml`: `tests/node/deploy3-golive.test.ts` |
| Free previews' share | `AI.freeDailyNeuronBudget` (20,000) | the same, for the free previews only; `AI_FREE_DAILY_NEURON_BUDGET` in `wrangler.toml`: `tests/node/deploy3-golive.test.ts` |
| 100 per account per day | `AI.maxImagesPerAccountPerDay` (100, retries counted) | `src/ai/budget.ts` `reserveAccountImage`, 429; `tests/ai-covers.test.ts`. A generation that answered with no usable image stays counted (`tests/ai-billed-output.test.ts`) |

**Turnstile is not set up in production** (no site key, no secret; section 9b). Deploy 3 went out without it: the free
previews fail closed (step 9 checked it). `/api/config` then says `"free_previews": false`, and `POST /api/tools/ai/cover-preview` and
`/api/tools/ai/qr-preview` answer 503 `not_configured`. `deploy:production` builds the site with
`SITE_AI_FREE_PREVIEWS=off`, so the AI pages and the pages that point to them offer no free preview: each image needs an
account and a credit. Signed in, the cover and QR pages make the full-size image with credits; signed out, they lead to
the sign-in. Paid images with credits never ask for Turnstile. When your site key arrives, it goes out with a normal
`npm run deploy:production` (below); the secret comes only after the site key is deployed.

**Free previews, later.** They come with Turnstile, in this order: the site key first, the secret only after
(GO-LIVE-PAID.md, "Step 2 in detail", says why), and the pages last.

- The site key: `TURNSTILE_SITE_KEY = "<the site key you send>"` under `[env.production.vars]`, the key of the
  production widget for `linktocard.com` (`check:golive` refuses Cloudflare's test keys); `npm test`, your OK,
  `npm run deploy:production`. `/api/config` shows the key, still with
  `"free_previews": false`.
- The secret: you run `npx wrangler secret put TURNSTILE_SECRET_KEY --env production`. With deploy 3 in production,
  `/api/config` then says `"free_previews": true` (up to 5 minutes later) and the Worker makes free previews, each after
  the check. The pages' script offers them; their text still describes paid images only.
- The pages: `SITE_AI_FREE_PREVIEWS=off` to `on` in `deploy:production`, with the pins `npm test` names
  (`PRODUCTION_BUILD_ENV` in `tests/node/helpers/production-switches.ts` and the script in
  `tests/node/site-features.test.ts` among them); your OK, `npm run deploy:production`. The AI pages, `/tools`, the home
  page and the checkers' cover link then offer the free preview. Not before the secret: the pages would offer free
  previews that the Worker refuses.
- The check: `https://linktocard.com/api/config` has `"free_previews": true`; signed out, one free preview on
  `/tools/og-image-generator` and one on `/tools/ai-qr-code-art`, each after the Turnstile check.

Draft 12 (approved on 2026-11-30, step 1 (d)) is the privacy policy's Turnstile sentence for the time before this.

**The legal date.** `updated.ai: 2026-12-01` in the front matter of `site/content/terms.md` and
`site/content/privacy.md`, and the privacy policy's own `updated: 2026-12-01`, were provisional until deploy 3 went out on that day, so they are final: 2026-12-01 is the day
you approved drafts 16, 17, 17b, 18 and 19, the last change to the AI text (drafts 8 and 9, and 12 to 15, were approved
on 2026-11-30), and the corrected 17b and the privacy policy's playground line (no feature's text, so it dates the
privacy policy in every build). Your words of 2026-11-30: "Use the actual
deploy day as the date.", and of 2026-12-01: "set the AI pages' legal date to the deploy-3 day". So the first part of step 2, (a), sets `updated.ai` on both pages,
and `updated` on the privacy policy, to the deploy day (UTC) and updates the pins that name the date, and its suites,
(b), run on that commit: `tests/node/legal-pages.test.ts` (the `updated.ai` lines of the front matter, the privacy
policy's `updated` line, and "Last updated" of the terms and the privacy policy in production, on staging, in
production's Paddle build and, for the privacy policy, in every other build it lists), `tests/node/ai-site.test.ts`
(`updated.ai`), `tests/node/whop-site.test.ts` ("Last updated" of the terms and the privacy policy, on staging, in
production, in production's Paddle build and, for the privacy policy, in the plain build) and
`tests/node/charts-site.test.ts` (the privacy policy's "Last updated", on staging, in production and in the build with
the chart maker alone).
`npm test` names the ones of the day. If deploy 3 goes out on 2026-12-01, nothing changes. Step 9 checks the date the
pages show. No email to account holders goes out (step 1 (c)). Deploy 3 went out on 2026-12-01: nothing changed, and
both pages say "Last updated: 1 December 2026" (step 9).

In this order, each step after the one before has passed (all run on 2026-12-01; each step's result is under it):

1. **Your decisions** (yours, in writing; without (a) and (b), stop). (a) Whop's rules on AI images: **confirmed on
   2026-11-30**, in your words: "Whop confirmed in writing (support email, 30 Nov 2026): AI image tools are not on the prohibited or restricted list, they're fine to sell through our existing plans and credits, no prior approval is needed, and there's no AI-specific disclosure requirement beyond the ToS (no adult content, deepfakes or IP infringement). Whop doesn't issue formal sign-offs, so record this as the Whop confirmation in the runbook. The Whop blocker is cleared." This is the Whop
   confirmation: a support email, not a formal sign-off, which Whop does not issue. Its three ToS limits and how the
   tools keep them: no adult content (the image check refuses nudity, in generated backgrounds and in uploads); no
   deepfakes (the prompt is built from fixed style, motif and colour lists, with no text a visitor typed; the check
   refuses faces, people and bodies); no IP infringement (the check refuses brand logos in generated backgrounds; a logo
   the customer uploads is theirs to have rights to, Terms section 4 and "You are responsible for your content"). If
   Whop's rules change before deploy 3, this confirmation no longer holds: stop and ask again.
   (b) The phone QR scan of [GO-LIVE-AI.md](GO-LIVE-AI.md) ("Real phones"): every code opens exactly its URL, on an
   iPhone and an Android phone, printed and on screen. **Passed on 2026-12-01**, in your words: "QR scan result: all codes worked on both iPhone and Android, including code 4 (the link ended in last=END-OF-LINK-7Q4Z) on the printed A4 page 1 at 7 cm, and all four on-screen PNGs."
   The print sizes the pages give (`AI.qr.printModuleMm` 0.5 mm, `AI.qr.printLongLinkChars` 240) were set with it
   ("Print-size line: ship it with the 0.5 mm numbers per your rule."). (c) The email to account holders: **decided on 2026-11-30**,
   in your words: "Skip the account-holder email if the only production account is mine". Production's only account is
   yours (checked read only on 2026-11-30: one row in `users`, the Free plan, no top-up, no render), so no email goes
   out. Before step 4, before anything that cannot be undone, you list the accounts again, read only, in your own
   terminal (it prints their email addresses):
   `npx wrangler d1 execute DB --env production --remote --command "SELECT id, email, created_at FROM users WHERE deletion_requested_at IS NULL"`.
   Go on only if it prints exactly one row and that row is your own account (the address you sign in with). Any other
   row, or none: stop before step 4, and the email to account holders is decided again first ("If it belongs to anyone
   else, tell me first"). **On 2026-12-01** the list (run read only by the engineer, without printing the addresses)
   returned two rows, not one, and both are your own accounts: one created 2026-11-23 on the Free plan, one created
   2026-11-30 on the Pro plan (the Pro one is the account you sign in with; the other is an address you have said is yours). Neither has a
   render, an AI image, a top-up or a billing customer. Your rule, "Skip the account-holder email if the only production
   account is mine", holds in substance, as no account belongs to anyone else, so no email went out.
   (d) The legal drafts of deploy 3's review: **approved on 2026-11-30 and in `site/content/privacy.md`**,
   word for word: draft 13 (the Resend row: a "Report this QR code" report passes through Resend to our support
   mailbox), draft 14 with 90 days (section 5: the mailbox copy of an abuse report is deleted once handled, at the
   latest `AI.abuse.retentionDays` days after the report; `AI.abuse.retentionDays` in `src/config.ts` is 90, so the
   database copy and the refused QR links are deleted after 90 days too; nothing in the code deletes mail, so the
   mailbox copy is deleted by section 7's weekly step for the abuse reports, which holds from step 5 on), draft 15
   (a refused QR link keeps the signed-in account's ID, removed when the account is deleted; since 2026-12-01 no longer
   in the page word for word: draft 16 below replaced its sentence) and draft 12 (the cookies section's Turnstile
   sentence). Drafts 16, 17, 17b, 18 and 19: **approved on 2026-12-01** ("Drafts 16, 17, 17b, 18
   and 19: all approved as worded in your re-checked version"), as worded in the recheck of 2026-12-01 at `bd248a0`,
   and in the pages word for word: in `site/content/privacy.md`, draft 16 (a refused QR link keeps the account ID if it
   came from a full-size QR code request, signed in or with an API key; a refused free preview keeps none) and draft 18
   (section 5: a full-size AI image whose charge could not be completed is not shown or served until it is paid for);
   in `site/content/terms.md`, draft 19 (an image whose count could not be completed when it was made), draft 17 (a
   request whose answer does not reach you continues on our side and counts if it finishes) and draft 17b (a request
   that answers with an error from our side after its image was counted; since 2026-12-01 in its corrected wording,
   below). Also **approved on 2026-12-01**, in your
   words: "Approved: privacy line 198 → "playground of the share card builder", and the corrected 17b grammar
   ("…also counts")": in `site/content/terms.md`, draft 17b now reads "A request that answers with an error from our
   side after its image was counted also counts; that image is in the AI images tab too."; in
   `site/content/privacy.md` (section 5, every build), "Previews from the playground of the share card builder: about
   one day." in place of "on the home page", so the privacy policy's own `updated` is 2026-12-01 ("The legal date").
   They are pinned in `tests/node/legal-pages.test.ts`. Why first: (a) and (b) are your
   conditions for deploy 3, the migration of step 5 is allowed once, at deploy 3 only, and (c) and (d) decide what goes
   out with it.
   `DEPLOY3_OWNER_CONFIRMED` (step 6) stands for (a) and (b) only.
2. **The legal date, then the suites** (engineer). (a) Your words: "Use the actual deploy day as the date." The deploy
   day is the UTC day steps 2 to 7 run on, so start early in it. Set `updated.ai` in the front matter of
   `site/content/terms.md` and `site/content/privacy.md`, and `updated` in that of `site/content/privacy.md`, to that
   day, update the pins "The legal date" lists, and commit; on 2026-12-01 there is nothing to change. (b) Then, on that commit, which is the commit to deploy:

   ```sh
   npm run typecheck
   npm test
   npm run smoke
   npm run check:golive
   ```

   Why: `npm test` builds the production site exactly as `deploy:production` will and checks it page by page
   (`tests/node/production-site.test.ts`), with the Workers tests of the fail-closed free previews; `smoke` runs the
   Worker in `wrangler dev`. `check:golive` stops `deploy:production` on a placeholder, a billing mismatch or a
   Turnstile test key, and held deploy 3 until the commit that recorded it. Here it had to fail on the deploy 3 hold
   alone: one "Go-live check FAILED: this deploy:production would ship deploy 3" with its `DEPLOY3_...` lines, and no
   other `FAILED` line. It passed in step 7.
   If the deploy slips to another UTC day before step 5, do (a) again with the new day, then (b) and step 3 on the new
   commit. Steps 5 to 7 run on the day (a) set: start step 5 only with at least an hour left before 00:00 UTC; with
   less, stop before step 5, and on the next UTC day do (a), (b) and step 3 again first. From step 5 on, steps 6 and 7
   follow at once and do not wait for a new date: if step 7 still ends after 00:00 UTC, the pages keep the day (a) set,
   and step 9 says what then.
   **Done on 2026-12-01:** the deploy day was 2026-12-01, so (a) changed nothing. (b) on commit
   `e71cec5a663b1e73a82af477bfa6416529bfb629`, in a clean checkout: typecheck passed; `npm test` passed (Workers: 109
   files, 3061 passed, 1 skipped; Node: 45 files, 1036 passed); smoke OK (115 checks); `check:golive` exited 1 on the
   deploy 3 hold alone (one `FAILED` line), as it had to. (Since the commit that recorded deploy 3 there is no hold, and
   `check:golive` passes.)
3. **Staging** (same code, every feature), then its check:

   ```sh
   npm run deploy:staging
   npm run check:deploy -- https://linktocard-staging.names-on-base.workers.dev --checkout closed
   ```

   Why: the last run of this exact commit on Cloudflare before production, before anything changes in production's
   database: if staging fails, deploy 3 waits and production is not migrated. Staging's checkout stays closed (its Whop
   API key is removed, GO-LIVE-WHOP.md step 3). **Done on 2026-12-01:** staging version
   `86da1772-ad9d-4b1c-85c5-ccff849c503c`; `check:deploy OK (https://linktocard-staging.names-on-base.workers.dev)`.
4. **Read only: what production's database still needs.**

   ```sh
   npx wrangler d1 migrations list DB --env production --remote
   ```

   It must list exactly one migration, `0009_ai.sql`. Anything else: stop and ask. Optional, also read only, for the
   record: `npx wrangler d1 time-travel info DB --env production` prints the bookmark of the database as it is now.
   **Done on 2026-12-01, 11:31 UTC:** it listed exactly `0009_ai.sql`. The bookmark before the migration:
   `00000034-00000000-00005134-9088580a311f05c67cd6989dbf76a52e`.
5. **Apply `0009_ai.sql`, once.**

   ```sh
   npx wrangler d1 migrations apply DB --env production --remote
   ```

   Wrangler asks for a yes before it applies to the remote database, and records the migration, so running it again
   applies nothing; `npx wrangler d1 migrations list DB --env production --remote` then lists none. Why now, right
   before the deploy: the AI routes of deploy 3 store every image in these tables, so the code must not run without
   them (if it did, each AI route would answer 503 `not_configured` before any model call, credit hold or free-preview
   count: `assertAiTables` in `src/ai/storage.ts`, `tests/ai-migration-lag.test.ts`). Why it is safe for the deploy-2 Worker that is still running: `0009_ai.sql` only creates six new tables
   (`ai_assets`, `ai_presets`, `ai_batches`, `ai_batch_items`, `ai_url_blocklist`, `ai_abuse_log`) and six indexes on
   those new tables. It has no `ALTER`, `DROP`, `INSERT`, `UPDATE` or `DELETE`, and no index on a table that exists; its
   foreign keys point at `users (id)` but declaring them changes nothing in `users`. The only moment it holds the
   database is the instant it takes to create six empty tables, as any write does. With `AI_ENABLED` `"false"` the
   running code uses the new tables in four places: the daily cleanup's AI part (today it logs "ai_assets is missing:
   apply migration 0009_ai.sql" and skips), `GET /api/me` (`ai_read_only`, false with no AI image), the AI routes that
   keep working while off (`GET /api/ai/assets` and the like, which answer empty lists instead of 503), and the public
   "Report this QR code" route, `POST /api/tools/ai/report`. From now on that route accepts reports (202 instead of
   503): it stores each in `ai_abuse_log` (the reported address, the reason and the reporter's email if given) and
   emails it to the support mailbox, while deploy 2's site has no page with the form and its privacy policy no AI text.
   It needs a same-origin request, so only a hand-made one reaches it; still, steps 6 and 7 follow at once. An account
   deletion cascades into the new tables. **Done on 2026-12-01, 11:31:24 UTC:** `0009_ai.sql` applied (13 commands);
   `migrations list` then said "No migrations to apply".
6. **The guard's two variables**, in the shell that runs step 7, now that both are true (the guard is out since the
   commit that recorded deploy 3; this step is the record):

   ```sh
   export DEPLOY3_OWNER_CONFIRMED=whop-ai-rules,phone-qr-scan
   export DEPLOY3_MIGRATION=0009_ai.sql
   ```

   `DEPLOY3_OWNER_CONFIRMED` only after step 1 (a) and (b), `DEPLOY3_MIGRATION` only after step 5. Not in a profile or a
   file: they are for this one deploy. **Done on 2026-12-01:** both set in that shell only, and unset after step 7.
7. **Production**, at once, with your OK:

   ```sh
   npm run deploy:production
   ```

   On 2026-12-01 it ran the guard and `check:golive` (both passed with the two variables), built the site with `ai`,
   `SITE_AI_INDEX=on` and `SITE_AI_FREE_PREVIEWS=off`, and deployed; the `Current Version ID` it printed was written
   down (also `npx wrangler deployments status --env production`), and that shell's
   `DEPLOY3_OWNER_CONFIRMED DEPLOY3_MIGRATION` were unset. Since the commit that recorded deploy 3 there is no guard:
   `deploy:production` runs `check:golive` alone, then the build and `wrangler deploy`, and needs no variable.
   **Done on 2026-12-01:** production Worker version
   `5584884f-60cf-4910-99d3-51617b908a95` at 100%, created 11:31:50 UTC; the two variables unset after it.
8. **The check:**

   ```sh
   NODE_USE_ENV_PROXY=1 npm run check:deploy -- https://linktocard.com --checkout open
   ```

   `NODE_USE_ENV_PROXY=1` lets Node use the HTTPS proxy of a Claude cloud session; on a machine without a proxy it
   changes nothing. It must end with `check:deploy OK (https://linktocard.com)`. **Done on 2026-12-01:** 36 ok, 0
   failed, the API key and signed URL checks skipped (no key set), `check:deploy OK (https://linktocard.com)`.
9. **Live checks** (read only, no account, nothing charged, but for the last one, yours):
   - `/tools/og-image-generator`, `/tools/bulk-blog-covers`, `/tools/ai-qr-code-art` and `/docs/ai-images` answer 200
     (404 before); none has `<meta name="robots" content="noindex">`, and all four are in
     `https://linktocard.com/sitemap.xml`.
   - `https://linktocard.com/api/config` (up to 5 minutes old) has `"ai": {"enabled": true, "turnstile_site_key": null,
     "free_previews": false, ...}`.
   - A free preview is refused while Turnstile is not set up: a `POST` to `https://linktocard.com/api/tools/ai/cover-preview`
     with the headers `origin: https://linktocard.com` and `content-type: application/json` and the body
     `{"title":"Test","style":"geometric","turnstile_token":"x"}` answers 503 `not_configured` with
     `"details": {"reason": "turnstile_not_configured"}`. No image is drawn and nothing is counted. In a browser, the
     tool pages offer no free preview and show no check: each image needs an account and a credit.
   - The API is on: `POST /v1/ai/covers` with `Authorization: Bearer ltc_invalid` and the body `{}` answers 401
     `invalid_api_key` (503 `not_configured` before). `/v1/ai/usage` is no route: it answers 404 now (503 before); the
     account's usage is `GET /v1/usage`.
   - Legal: `/terms` has section 4b with draft 9 ("we do not promise that it can be protected by copyright") once;
     `/privacy` has draft 8 ("a batch and its items ... are kept until your account is deleted" and "kept for 400 days
     from that count"); both say "Last updated: " with the day step 2 (a) set, exactly, which step 2 keeps the day
     step 7 ran (UTC): 1 December 2026 if (a) changed nothing. Another date: the deployed commit is not the one of
     step 2 (b), so stop and tell Ahmad. If step 7 ended after 00:00 UTC (the one case step 2 leaves), the day (a) set
     is the day before the deploy day: the deploy stays, as its text is the approved one; tell Ahmad, who decides
     whether a later deploy moves the date.
   - Yours, with your account (1 credit each), **still to do**. It needs images that pay for AI images: Free plan
     images do not (`AI.freePlanAllowance` is `false`). The account you sign in with is on the Pro plan now (step 1 (c),
     2026-12-01), so no top-up is needed first: its Pro images pay. Without images that pay, a cover answers 402
     `ai_credits_required`: that is the approved rule, not a broken deploy, and no reason for step 10. Then one
     full-size cover and one QR code with credits, the QR code scanned with two phones. Then the queries of
     GO-LIVE-AI.md ("How often the safety check refuses") with `--env production`.

   **Done on 2026-12-01** (read only, all but the last): the four AI pages answer 200, none has `noindex`, and all four
   are in `sitemap.xml`; `/api/config` has `"ai": {"enabled": true, "turnstile_site_key": null, "free_previews":
   false, ...}`; the free cover preview answers 503 `not_configured` with `"reason": "turnstile_not_configured"`;
   `POST /v1/ai/covers` with `Bearer ltc_invalid` answers 401 `invalid_api_key`, and `/v1/ai/usage` 404. `/terms` has
   section 4b with draft 9 and draft 17b's corrected sentence, and `/privacy` draft 8 and the playground line; both say
   "Last updated: 1 December 2026". The home page's `og:image` and `twitter:image` are `og-home.png` (served 200,
   1200 x 630, byte for byte the repository's file), `/tools/share-card-builder` keeps `og.png`, and the print-size
   line is live. Production's D1 after the deploy, read only: `ai_assets` 0, `ai_batches` 0, `ai_abuse_log` 0,
   `ai_presets` 0, `ai_url_blocklist` 0. Your paid test (the last item) is still to do.
10. **The way back.** Once production holds any AI image, batch or report (the paid cover and QR code of step 9 will
    be some; read right after the deploy, it held none: step 9), the way back is the soft off: `AI_ENABLED = "false"` under `[env.production.vars]`, keeping `ai`, `SITE_AI_INDEX=on` and the other
    settings of `deploy:production`; the pin of `AI_ENABLED` in `tests/node/helpers/production-switches.ts` and whatever
    else `npm test` names; your OK; `npm run deploy:production` (GO-LIVE-AI.md, "Fast off"; since the hold is out it
    needs no variable). New AI images stop (503 `not_configured`) and nothing is charged; what was made
    stays reachable; the site keeps the approved AI text of the terms and the privacy policy, which describes the AI data
    production still holds, and the dashboard's AI images tab, read-only ("New AI images are paused.": Copy link,
    Delete, finished batches with their ZIP); the "Report this QR code" form keeps working.

    `npx wrangler rollback 269d8f7f-bf0f-4d7c-9376-6b996659b5ea --env production -m "<why>"` brings back deploy 2 (the
    version deploy 3 replaced), site and Worker. Use it only for a Worker that is broken, and follow it at once with the soft-off deploy above, from a
    commit without the fault: a fault outside the AI routes stays with `AI_ENABLED = "false"`, so fix it first, the
    same day. It does not undo `0009_ai.sql`, and need not: the tables stay (step 5). What it does, read from the code
    (`src/routes/ai.ts`, `tests/ai-switch-off.test.ts`): deploy 2 has `AI_ENABLED = "false"`, so every AI route that
    would generate, check or upload answers 503 `not_configured` (the free previews, covers, QR codes, uploads, batch
    starts and `resume`, preset changes); what was made stays: images under `/i/ai/`, signed cover URLs of covers
    already paid for, and the account routes that read, delete, cancel or download (they find the tables). Queued batch
    covers fail, uncharged. Until the soft-off deploy, the site is deploy 2's, and that breaks three things:
    - The terms lose section 4b and the privacy policy its AI text (still dated 30 November 2026), while production
      keeps full-size AI images until they are deleted, batches and their items until the account is deleted, signed
      cover records for `AI.signedCover.chargeMemoryDays` days, and refused QR links and reports, with the reporter's
      email, for `AI.abuse.retentionDays` days. The privacy policy then leaves out data that production holds.
    - The dashboard has no AI images tab, so customers cannot see or delete the AI images they paid for in the page;
      only the API and their `/i/ai/` links reach them.
    - The four AI pages answer 404, but the "Report this QR code" route (`POST /api/tools/ai/report`) still accepts
      reports, stores them and emails them to the support mailbox, with no page and no privacy text for it.

    Only while production holds no AI image, batch or report (this read-only query answers 0, 0 and 0:
    `npx wrangler d1 execute DB --env production --remote --command "SELECT (SELECT COUNT(*) FROM ai_assets) AS images, (SELECT COUNT(*) FROM ai_batches) AS batches, (SELECT COUNT(*) FROM ai_abuse_log) AS log"`)
    may a rollback stay: then put `wrangler.toml` (`AI_ENABLED = "false"`), `package.json` (`deploy:production` without
    `ai`, `SITE_AI_INDEX`, `SITE_WEB_RISK` and `SITE_AI_FREE_PREVIEWS`) and the pinned tests back to deploy 2's, so the
    next deploy does not switch it on again. While any exists, `ai` stays in `deploy:production`.

After the deploy (done on 2026-12-01, in the commit that recorded deploy 3): README.md ("Status, stated plainly", the
changelog, and your decisions of step 1), this section and section 6 got the date and the Worker version, and the same
commit took the hold out and kept the checks of how `wrangler.toml` is read ("The deploy 3 guard", above):

- Out: `tsx scripts/deploy3-guard.ts && ` at the start of `deploy:production`; the `goLiveDeploy3Problems` call and
  its output in `checkGoLive` (`scripts/build-site.ts`), with `goLiveDeploy3Problems` and `DEPLOY3_HOLD_HELP`; the
  hold's code in `scripts/deploy3-guard.ts` (`deploy3Problems`, `deploy3Headline`, `deploy3Part`,
  `productionSiteFeatures`, the names of the two variables and the command-line part); and the tests of the hold: those
  that called `deploy3Problems`, `deploy3Headline` or `goLiveDeploy3Problems`, ran the guard or `check:golive` with and
  without the `DEPLOY3_...` variables, or pinned the guard in `deploy:production` or the hold's call in `checkGoLive`.
  The other tests that ran `check:golive` with both variables set (`tests/node/site.test.ts`,
  `tests/node/site-features.test.ts`, `tests/node/home-tools.test.ts`) run it with none now.
- Kept, with their tests: `goLiveWranglerReadProblems` (`unreadVarProblems` and `wranglerVarProblems`) and
  `wranglerConfigFileProblems`, which `checkGoLive` runs on their own, `goLiveTurnstileProblems`, and the readers of
  `scripts/deploy3-guard.ts` they use. Their tests are those that call them, and the budget test of
  `tests/node/deploy3-golive.test.ts` (`budgetProblems`), which reads `wrangler.toml` through `unreadVarProblems` and
  `wranglerVarProblems`. No test called both kinds, so each test went or stayed whole; the check that said so stays,
  with the hold's names taken out of it. After the commit, `npm run check:golive` passes with no `DEPLOY3_...`
  variable, and still refuses a quoted key with an escape under `[env.production.vars]`, a `wrangler.json` next to
  `wrangler.toml` and a Turnstile test site key under `[env.production.vars]` (each tried with a scratch edit, put back
  byte for byte).

## 13. Option B deploy (top-up exemption from the free brake)

**State: deployed on 2026-12-01 (built on branch `b-brake`, on top of the deploy 3 records since merge `2dbbd26`;
review round 2 the same day), from commit `90f8513`: production Worker `a1d5479d-152a-4ebb-a910-f9864a3e1cad` at 100%,
created 18:17:55 UTC. No migration.** How it ran: step 1 on `90f8513` in a clean checkout: typecheck, `npm test`
(Workers 110 files, 3082 passed, 1 skipped; Node 46 files, 1034 passed), smoke (115 checks) and `check:golive`
(passed, no `FAILED` line). Step 2: staging version `d533e53f-53bd-471c-8c60-7eb7dced5723`, `check:deploy --checkout
closed` OK (36 ok, 0 failed). Step 3: the read-only check answered `topups` 0 and `rows` 0 (at 18:08 and again at
18:17 UTC), then `npm run deploy:production`. Step 4: `check:deploy --checkout open`: 36 ok, 0 failed (API key and
signed URL checks skipped, no key set), `check:deploy OK (https://linktocard.com)`. Step 5: `/terms` has the approved
Top-up line once and no "adds images only" (the edge served the old page for about 30 seconds after the deploy),
"Last updated: 1 December 2026"; `/pricing` and `/docs/limits` the approved `topup.keepsPlan`; the home page the
approved short line three times; `/docs/pdf` the new "Limits" sentence and no "never engage it" or "Starter and Pro
are not affected"; `/api/config` unchanged. The way back is deploy 3, `5584884f-60cf-4910-99d3-51617b908a95` (step 6). Your words of 2026-12-01: "2. Brake:
option B, as its own small deploy right after deploy 3. Its three wording changes (Terms line 183, the pricing page and
/docs/limits, and the short homepage/counting-rules version) are approved as written, plus the matching 429 message,
docs/pdf.md and OpenAPI. Run the full suite before shipping it. 3. Fix the Bulk preview wording (Starter/Pro previews do
hit the brake) in the same B deploy."

What it changes: a Free account that holds at least one usable top-up image (not refunded or revoked, not expired, at
least one image left) is not paused by the free brake, and the browser time of the PDFs it makes while it holds one
(checked once per request, before it renders or waits for an identical one) never counts toward the brake, also
after it stops holding one (`src/pdf/service.ts` `preRenderChecks`, `src/pdf/guard.ts`). Whether a render counts is
decided when it is made and recorded with it: `browser_usage.plan` is
`free_topup` for a Free render of an account that held a usable top-up image (review round 2; before it, holders' rows
were left out only while they still held one, so a holder that used up its top-up, or whose top-up expired or was
refunded, brought its last 24 hours back into the sum at once). A Free account's PDFs made while it held none count,
also after it buys a top-up. Rows already recorded before this deploy say `free` for every Free render, holders'
included, and count as they do under deploy 3. The free tools, the dashboard's Bulk preview included, stay braked on
every plan; Free accounts without a top-up, Starter and Pro are as before. The approved
wording of the terms, the pricing page, `/docs/limits`, the home page and the counting rules, and the texts made true to
match (the brake's 429, `/docs/pdf`, `openapi.yaml`, the Bulk preview hint): README.md changelog, 2026-12-01 "Option B".
One more fact is recorded per render: the record of each PDF render already holds the account's plan at the time, and
`free_topup` in that column also says that the Free account held a usable top-up image then. The top-up records show
that for a past render only while its ledger rows last (7 days on Free), and `browser_usage` rows are kept
`PDF.browserUsageRetentionDays` (90) days. The privacy policy is not changed in this deploy (its records-of-PDF-renders line says "its plan at the
time"; whether to name the top-up there is yours to decide). `/api/config` does not change.

**The legal date.** The terms' Top-up line is text every build prints (`updated`) with a sentence on PDFs in a
`feature:pdf` block (`updated.pdf`); both are 2026-12-01 in the front matter of `site/content/terms.md`, the provisional
day of this deploy. If it goes out on a later UTC day, set both to that day first, update the pins `npm test` names
(`tests/node/legal-pages.test.ts`, `tests/node/whop-site.test.ts`: the terms' "Last updated" and `featureDates`), and
commit; the live terms must then say "Last updated: " with that day.

Steps (engineer, with your OK for step 3):

1. **The commit.** This change is on top of the commit that records deploy 3 (section 12, "After the deploy": the
   deploy 3 hold is out of `deploy:production` and `check:golive`; merge `2dbbd26`). Record the hash you deploy. On it:

   ```sh
   npm ci
   npm run typecheck
   npm test
   npm run smoke
   npm run check:golive
   ```

   All four pass; `check:golive` ends without a `FAILED` line. (Before the merge of the deploy 3 records, `check:golive`
   failed on the deploy 3 hold alone: never deploy a commit of the branch from before `2dbbd26`.)
2. **Staging**, then its check:

   ```sh
   npm run deploy:staging
   npm run check:deploy -- https://linktocard-staging.names-on-base.workers.dev --checkout closed
   ```

3. **Production**, with your OK. First, read only: no Free render of the last 24 hours may come from an account that
   holds or held a top-up, because rows recorded before this deploy say `free` for holders too and would count, which
   the brake's 429 and `/docs/pdf` ("made while their accounts held no top-up images") would then not say:

   ```sh
   npx wrangler d1 execute DB --env production --remote --command "SELECT (SELECT COUNT(*) FROM topups) AS topups, (SELECT COUNT(*) FROM browser_usage AS b WHERE b.created_at > (unixepoch() - 86400) * 1000 AND (b.plan = 'free' OR b.plan IS NULL) AND b.user_id IN (SELECT user_id FROM topups)) AS rows"
   ```

   It must answer `rows` 0 (with `topups` 0 nothing can be a holder at all). Otherwise wait until those rows are more
   than 24 hours old. Then:

   ```sh
   npm run deploy:production
   ```

   Write down the `Current Version ID` it prints (also `npx wrangler deployments status --env production`); it goes
   into README.md ("Status, stated plainly", the changelog) and this section. In "Status, stated plainly", deploy 2's
   item then drops its open question on whether a Free account that holds top-up images counts as Free for the free
   brake (option B decided it); its question on about 20 timed-out prints stays.
4. **The check:**

   ```sh
   NODE_USE_ENV_PROXY=1 npm run check:deploy -- https://linktocard.com --checkout open
   ```

   It must end with `check:deploy OK (https://linktocard.com)`.
5. **Live checks** (read only, no account, nothing charged):
   - `/terms`: once, "A top-up adds images; it does not change your plan, and Free-plan images keep their mark. While
     you hold top-up images, PDFs you make on the Free plan are not paused by the daily limit on free PDF rendering.",
     and "Last updated: " with the day of "The legal date" (1 December 2026 if it is still 2026-12-01).
   - `/pricing` and `/docs/limits`: "A top-up adds images: it is not a subscription and it does not change your plan.
     On Free, what you make with top-up images still carries the watermark, and the plan's cache time, fonts and other
     limits stay the same, except one: while you hold top-up images, your PDFs are not paused by the daily brake on
     free PDF rendering."
   - The home page (the line under the pricing cards, the FAQ and the counting rules): "A top-up adds images: it does
     not change your plan, and on Free the watermark stays."
   - `/docs/pdf` ("Limits"): "When the free tools and the PDFs made on the Free plan while their accounts held no
     top-up images have together used their daily allowance of browser time in the last 24 hours, new PDFs in the
     free tools (the dashboard's Bulk preview included: the free PDF tool makes it, on every plan) and on the Free plan
     answer 429 rate_limited, ..." and no "never engage it" or "Starter and Pro are not affected".
   - `https://linktocard.com/api/config` is the same as before step 3 (save it before; it may be up to 5 minutes old).
6. **The way back.** No migration, so a rollback is clean:
   `npx wrangler rollback 5584884f-60cf-4910-99d3-51617b908a95 --env production -m "<why>"` brings back deploy 3, site and Worker: Free
   accounts with top-up images are braked again and the pages say so as before. The only new data are the
   `browser_usage` rows with plan `free_topup` written in the meantime: deploy 3's brake counts `free` rows and rows
   without a plan, so it leaves those out, and they age out of its 24-hour window within a day (the daily cleanup
   deletes them with the other rows after `PDF.browserUsageRetentionDays`). Then put the branch back to deploy 3's
   state for the next deploy.

## 14. PDF renders at once (interim limit)

**State: live in production since 2026-12-04 10:33 UTC (version `9a11e570-5523-4449-95c7-7d22e4c23c80`, from commit `7c09065`; section 18). Before that: prepared on branch `pdf-inflight` (on top of `1d56d0b`, the records of option B), not deployed; merged with
sections 15, 16 and 17 on branch `integrate-dec4`, at the base order of the reservation (below), to go out in one
staging round and one production deploy, in the order of section 18. No migration.** Your words of 2026-12-01: "4. Browser time: approved. Ship the interim concurrency limit now (3 renders at
once on Free incl. top-up holders, 10 on paid). Then build the per-account daily browser-time cap with your draft limits
(API/Bulk: Free 15, Starter 60, Pro 180 min; signed links: Free 15, paid 60) plus the hourly per-account cost alert,
along with your Terms sentence. No staging crash test needed for now; the cap covers it either way." and "Run the full
suite and review as usual, deploy to staging, then send me the results before production." This section is the first
part, the limit on renders at once; the daily browser-time cap and the hourly alert are section 17.

What it changes: an account can have at most `PDF.maxRendersInFlight` PDF renders in the browser at the same time
(`src/config.ts`: 3 on Free, also while it holds top-up images, and 10 on Starter and Pro), for `POST /v1/pdf`, its bulk
rows and the signed links of all of its sites together. A render takes its place in the same D1 batch as its
failed-render places and its browser time for the day (section 17), in that order (`src/pdf/guard.ts`
`reserveFailedRender`), at the place where the failed-render places were always taken: after the 402, failed-render
cap, browser-time and brake checks, before the Free render rate limit (`RL_PDF_FREE`), the template and the image
downloads. It frees it when the render has ended, whatever the result, and also when the request stops before the
browser (a template or an image that fails, `RL_PDF_FREE`); a render cut off before it ends stops holding it 3 minutes
(`PDF_PENDING_STALE_MS`) after it was taken. A render still running always holds it: all of its images must be
downloaded within 60 seconds of the reservation (`PDF.maxAssetDownloadMs`, `src/pdf/assets.ts`; past that the request
answers 422 `image_fetch_failed` with reason `timeout`, before the browser, and nothing is counted), and the browser
call stops after 75 seconds (`CALL_TIMEOUT_MS`), well inside the 3 minutes. The free tools and the dashboard's Bulk
preview take no place and have no such deadline: each of their images keeps only its own timeout, as before. While it holds the place, a request downloads its images and builds its
document, so the limit also bounds an account's image downloads at once. More answer 429 `rate_limited` with
`Retry-After: 5`, without using an `RL_PDF_FREE` request or downloading anything; a bulk row that meets the limit goes
back to the queue without using one of its tries (only the daily stale sweep, `BATCH.staleAfterDays` after the batch
was accepted, or a queue that cannot take it back fails such a row). Identical requests that wait for one render, `HEAD` of a signed link, the free tools and the
dashboard's Bulk preview take no place. Why: before section 17, Browser Run's own failures counted under no daily cap,
and the only bound on them per account was the 60 failed-render places (20 for the API and bulk, 40 for signed links), about
60 x 24 h x $0.09 = $129.60 a day per account at most if each call ran 75 s around the clock (the report after deploy
3). With this limit alone it is about 3 x $2.16 = $6.48 a day on Free and 10 x $2.16 = $21.60 on Starter and Pro;
section 17's browser time per day bounds it further. Pages:
`/docs/pdf` (a "Renders at once" bullet under "Limits", a row of its limits table, the 429 row of its error table, a
sentence on `HEAD`, and a sentence in "Images and fonts" on the 60 seconds for all of a PDF's images together, for
`POST /v1/pdf`, bulk documents and signed links),
`/docs/bulk` and `openapi.yaml`; two new API messages: the 429 `rate_limited` of the limit on renders at once "3 PDF
renders are already running for this account, the most that may run at once on your plan. Retry in a few seconds: a
render that ends frees its place." (10 on Starter and Pro), and the 422 `image_fetch_failed` (reason `timeout`) "The
images in this document did not finish downloading within 60 s together. Use faster hosts, or fewer or smaller
images." (for `POST /v1/pdf`, bulk documents and signed links only). The terms do not change: their line on the documented limits
already covers it. `/api/config` does not change.

Steps (engineer, with your OK for step 3):

1. **The commit.** Record the hash you deploy (the integration commit of sections 14 to 17). On it, in a clean checkout:

   ```sh
   npm ci
   npm run typecheck
   npm test
   npm run smoke
   npm run check:golive
   ```

   All four pass; `check:golive` ends without a `FAILED` line.
2. **Staging**, then its check:

   ```sh
   npm run deploy:staging
   npm run check:deploy -- https://linktocard-staging.names-on-base.workers.dev --checkout closed
   ```

3. **Production**, with your OK:

   ```sh
   npm run deploy:production
   NODE_USE_ENV_PROXY=1 npm run check:deploy -- https://linktocard.com --checkout open
   ```

   Write down the `Current Version ID` (also `npx wrangler deployments status --env production`) for README.md and
   this section. The check must end with `check:deploy OK (https://linktocard.com)`.
4. **Live checks** (read only, no account, nothing charged):
   - `/docs/pdf` ("Limits"): the bullet "Renders at once. An account can have at most 3 PDF renders running at the
     same time on Free, also while it holds top-up images, and 10 on Starter and Pro (API, bulk documents and signed
     links together); more answer 429 rate_limited for a few seconds. Identical requests render once and do not use
     extra places. ..."
   - `https://linktocard.com/api/config` is the same as before step 3 (save it before; it may be up to 5 minutes old).
5. **The way back.** No migration and no new kind of data (the places are `tool_usage` rows that expire within 3
   minutes), so a rollback is clean: `npx wrangler rollback a1d5479d-152a-4ebb-a910-f9864a3e1cad --env production -m
   "<why>"` brings back option B, site and Worker, without the limit (and without sections 15 to 17: see their own
   "way back" for what a rollback leaves).

## 15. Unpaid AI images: 7-day clean-up

**State: live in production since 2026-12-04 10:33 UTC (version `9a11e570-5523-4449-95c7-7d22e4c23c80`, from commit `7c09065`; section 18). Before that: prepared on 2026-12-01 on branch `ai-unpaid` (on top of `1d56d0b`, production's code since option B), not
deployed; merged with sections 14, 16 and 17 on branch `integrate-dec4`, to go out in one staging round and one
production deploy, in the order of section 18 (do not deploy it alone). No migration.** Your words of 2026-12-01: "5. Unpaid AI images: approved. Delete them after 7 days, with the
charge-code guard so a deleted image can never be charged, plus drafts 20 and 21 as written." and "Run the full suite
and review as usual, deploy to staging, then send me the results before production."

What it changes:

- **The clean-up.** The daily cleanup (03:17 UTC) deletes every full-size AI cover and QR code of an account whose
  charge never completed and that is still not paid for once it is `AI.unpaidImageKeepDays` (7) days old, with its
  SVG file, its R2 objects and its stale `pending` ledger row, and QR SVG files left without their PNG
  (`deleteUnpaidAiImages` in `src/ai/storage.ts`, from `cleanAi` in `src/lib/cleanup.ts`; at most
  `CLEANUP_LIMITS.aiUnpaidDeletesPerRun`, 500, a run; the run's report says `aiUnpaidImages`). "Not paid" is the rule
  that already hides such an image (`paidSql`): no paid mark, no paid ledger row, no `paid_before`, no live charge
  record. Rows go first, and each `DELETE` checks "still unpaid" again in its own statement; only the objects of the
  rows it deleted go after. A paid image is never deleted: the charge marks it paid in the batch that takes its
  credit. A failed R2 delete is tried once more and its keys are logged; such objects stay under the account's prefix
  until account deletion.
- **The guard.** An AI charge (a cover, a QR code, a batch cover, the first view of a signed cover) takes a credit only
  while the exact image row it read (its id, account and R2 key) is still stored (`LABEL_LEDGER_PLAN_AI_SQL`,
  `LABEL_LEDGER_TOPUP_AI_SQL`, `AI_ASSET_STORED` in `src/lib/quota.ts`). If the clean-up deleted it in the meantime,
  nothing is taken and the view or try looks again, finds no image and makes a new cover, charged once; a `POST`
  cover or QR code answers that nothing was charged. Card, email image, chart and PDF charges run their statements as
  before.
- **What customers see.** A later view of a deleted signed cover URL, or a later try of its batch item, makes a new
  picture under the same limits and checks as a first one (budget, daily caps, rate limit, output check), and charges
  it once. A signed cover made in the other plan mark (the plan changed between views) under the first mark's live
  charge record is stored with `paid_before`, which counts as paid for good: the clean-up never deletes it, also after
  the customer deletes the first mark's cover (which deletes the record); a later view in that mark then charges that
  stored cover once and serves it (as today; this change leaves it as it was). Only a rarer cover can become unpaid: one
  in the other mark that was stored unpaid (its charge did not complete) before the first mark's charge, and is served
  only while that charge record is live (it has no `paid_before`). When the customer deletes the first mark's cover, the
  record goes with it and that cover becomes unpaid again; unless a later view charges it first, the clean-up deletes
  it after it is 7 days old, and a later view in that mark then makes a new one, charged once (accepted).
- **The wording, as approved.** Draft 20 (privacy policy, section 5, "Full-size AI images"): "An image that is still not
  paid for is deleted by our daily clean-up after it is 7 days old.", in place of "Otherwise it is kept until your
  account is deleted." Draft 21 (terms, the "AI images" paragraph), after "Any other such image is never counted or
  shown.": "An image still not counted is deleted by our daily clean-up after it is 7 days old. A later view of that
  signed cover URL, or a later try of that batch item, then makes a new cover, when one can be made at that time, and
  it is counted once, like a first view." Both print the 7 from `AI.unpaidImageKeepDays` through the token
  `[[ai.unpaidKeepDays]]`; `/docs/ai-images` says the same in four places (README.md changelog: 2026-12-01 "Unpaid AI
  images" for three, and the 2026-12-04 integration entry for "Batches").

**The legal date.** Drafts 20 and 21 are AI text (in `feature:ai` blocks), so `updated.ai` dates them on both pages:
`2026-12-04` since the integration of 2026-12-04 (it was `2026-12-01`), which is provisional. It must be the day this
goes to production (UTC): if that is a later day, set `updated.ai` in the front matter of `site/content/terms.md` and
`site/content/privacy.md` to that day first, with the other keys of the release (section 18, "The legal dates"),
update the pins `npm test` names (`tests/node/legal-pages.test.ts` and the other `updated.ai` pins), and commit; the
live pages must then say "Last updated: " with that day.

Steps (engineer, with your OK for step 4):

1. **The suites**, on the commit you deploy (record its hash):

   ```sh
   npm ci
   npm run typecheck
   npm test
   npm run smoke
   npm run check:golive
   ```

   All pass; `check:golive` ends without a `FAILED` line.
2. **Read only, staging and production:** how many images the first clean-up run will delete (unpaid, older than 7
   days, and QR SVG files without their PNG; at most 500 of them go in one run, the rest in the next ones):

   ```sh
   npx wrangler d1 execute DB --env staging --remote --command "SELECT COUNT(*) AS unpaid FROM ai_assets a WHERE (a.owner_id IS NOT NULL AND a.expires_at IS NULL AND a.created_at <= ((unixepoch() - 7 * 86400) * 1000) AND ((a.kind IN ('cover', 'qr') AND COALESCE((a.charged_to IS NOT NULL OR EXISTS (SELECT 1 FROM renders r WHERE r.cache_key = a.id AND r.user_id = a.owner_id AND r.r2_key LIKE 'ai/%' AND r.charged_to IN ('plan', 'topup')) OR (a.kind = 'cover' AND CASE WHEN json_valid(a.meta) THEN json_extract(a.meta, '$.paid_before') END = 1) OR (a.kind = 'cover' AND CASE WHEN json_valid(a.meta) THEN json_extract(a.meta, '$.signed') END = 1 AND EXISTS (SELECT 1 FROM tool_usage t WHERE t.bucket = 'emailpaid:' || a.owner_id || ':' || CASE WHEN json_valid(a.meta) THEN json_extract(a.meta, '$.charge_key') END AND t.expires_at > (unixepoch() * 1000)))), 0) = 0) OR (a.kind = 'qr_svg' AND NOT EXISTS (SELECT 1 FROM ai_assets p WHERE p.id = a.parent_id))))"
   npx wrangler d1 execute DB --env production --remote --command "SELECT COUNT(*) AS unpaid FROM ai_assets a WHERE (a.owner_id IS NOT NULL AND a.expires_at IS NULL AND a.created_at <= ((unixepoch() - 7 * 86400) * 1000) AND ((a.kind IN ('cover', 'qr') AND COALESCE((a.charged_to IS NOT NULL OR EXISTS (SELECT 1 FROM renders r WHERE r.cache_key = a.id AND r.user_id = a.owner_id AND r.r2_key LIKE 'ai/%' AND r.charged_to IN ('plan', 'topup')) OR (a.kind = 'cover' AND CASE WHEN json_valid(a.meta) THEN json_extract(a.meta, '$.paid_before') END = 1) OR (a.kind = 'cover' AND CASE WHEN json_valid(a.meta) THEN json_extract(a.meta, '$.signed') END = 1 AND EXISTS (SELECT 1 FROM tool_usage t WHERE t.bucket = 'emailpaid:' || a.owner_id || ':' || CASE WHEN json_valid(a.meta) THEN json_extract(a.meta, '$.charge_key') END AND t.expires_at > (unixepoch() * 1000)))), 0) = 0) OR (a.kind = 'qr_svg' AND NOT EXISTS (SELECT 1 FROM ai_assets p WHERE p.id = a.parent_id))))"
   ```

   Write both numbers down: the first run deletes them, and nothing brings them back. And how many covers and QR codes
   are paid only by their ledger row, with no paid mark (code before commit `3ec32a6` of 2026-11-30 could leave them;
   staging ran such code from 2026-11-28; production's AI code, from deploy 3 on, always had the mark):

   ```sh
   npx wrangler d1 execute DB --env staging --remote --command "SELECT COUNT(*) AS ledger_only FROM ai_assets a WHERE a.owner_id IS NOT NULL AND a.kind IN ('cover', 'qr') AND a.expires_at IS NULL AND a.charged_to IS NULL AND EXISTS (SELECT 1 FROM renders r WHERE r.cache_key = a.id AND r.user_id = a.owner_id AND r.r2_key LIKE 'ai/%' AND r.charged_to IN ('plan', 'topup'))"
   npx wrangler d1 execute DB --env production --remote --command "SELECT COUNT(*) AS ledger_only FROM ai_assets a WHERE a.owner_id IS NOT NULL AND a.kind IN ('cover', 'qr') AND a.expires_at IS NULL AND a.charged_to IS NULL AND EXISTS (SELECT 1 FROM renders r WHERE r.cache_key = a.id AND r.user_id = a.owner_id AND r.r2_key LIKE 'ai/%' AND r.charged_to IN ('plan', 'topup'))"
   ```

   Those images were paid for. They count as paid while their ledger row is there, but the daily cleanup deletes that
   row once it expires (after the plan's cache days); from then on they count as unpaid, and the clean-up deletes them. If either answers more than 0, stop and tell Ahmad before
   step 3; marking them from their ledger row is a write and needs their OK. This count cannot see such an image whose
   ledger row has already expired and been deleted: nothing then records that it was paid, it cannot be told apart
   from an unpaid one, and it is part of the `unpaid` number above. On staging that can happen from about 2026-12-05 on
   (a Free plan's ledger rows expire after 7 days, and staging's AI code before `3ec32a6` ran from 2026-11-28), so
   run this step there as early as you can, and tell Ahmad, with the numbers, that staging's `unpaid` number may
   include such images. Production is not affected (its AI code always had the mark).
3. **Staging**, then its check:

   ```sh
   npm run deploy:staging
   npm run check:deploy -- https://linktocard-staging.names-on-base.workers.dev --checkout closed
   ```

   It must end with `check:deploy OK`. Send Ahmad the results (the suites, the numbers of step 2, the staging version)
   before step 4.
4. **Production**, with Ahmad's OK, after "The legal date" above:

   ```sh
   npm run deploy:production
   ```

   Write down the `Current Version ID` it prints; it goes into README.md ("Status, stated plainly", the changelog) and
   this section.
5. **The check:**

   ```sh
   NODE_USE_ENV_PROXY=1 npm run check:deploy -- https://linktocard.com --checkout open
   ```

   It must end with `check:deploy OK (https://linktocard.com)`.
6. **Live checks** (read only, no account, nothing charged):
   - `/privacy`: once, "An image that is still not paid for is deleted by our daily clean-up after it is 7 days old.",
     and no "Otherwise it is kept until your account is deleted."
   - `/terms`: once, "An image still not counted is deleted by our daily clean-up after it is 7 days old. A later view of
     that signed cover URL, or a later try of that batch item, then makes a new cover, when one can be made at that
     time, and it is counted once, like a first view."
   - Both: "Last updated: " with the day of "The legal date" (4 December 2026 if it is still 2026-12-04).
   - `/docs/ai-images`: "our daily clean-up deletes it once it is 7 days old" under "What is kept".
7. **The way back.** No migration, so a rollback is clean:
   `npx wrangler rollback a1d5479d-152a-4ebb-a910-f9864a3e1cad --env production -m "<why>"` brings back option B's
   version, site and Worker: no clean-up of unpaid images and no guard, and the pages say again that such an image is
   kept until the account is deleted. A rollback does not bring deleted images back: what the clean-up deleted stays
   deleted (a later view of a signed cover URL or a later try of a batch item makes a new cover, charged once, as
   before). Then put the branch back to option B's state for the next deploy.

## 16. Approved wording of 2026-12-01 (evening)

**State: live in production since 2026-12-04 10:33 UTC (version `9a11e570-5523-4449-95c7-7d22e4c23c80`, from commit `7c09065`; section 18). Before that: prepared, not deployed (branch `legal-wording`); merged with sections 14, 15 and 17 on branch
`integrate-dec4`, to go out in one staging round and one production deploy, in the order of section 18 (do not deploy
it alone).** It goes out in the same staging round as the other changes
prepared that day, and to production only after Ahmad has seen the staging results. Ahmad's words of 2026-12-01:
"Approved 1–3 exactly as written: the Bulk preview clause in the Terms Top-up line, the privacy "Records of PDF
renders" row, and the print-size wording on the tool page and /docs/ai-images (wording fix, no per-code size display
for now). Dates move to the day it ships. Include them in the same staging round and send me the results before
production."

**What and where.**

1. `site/content/terms.md`, the Top-up line of section 6. In a build with bulk documents (`batch`), the sentence on
   PDFs ends ", except the "Preview row 1" check in the Bulk documents tab of your dashboard, which the free PDF tool
   makes." (a `feature:batch` block between the `feature:pdf` sentence and a `feature:pdf` full stop). A build with
   PDFs and without bulk documents prints the sentence as before.
2. `site/content/privacy.md`, section 5, the "Records of PDF renders" row (`feature:pdf`): "... its plan at the time,
   including whether a Free account held top-up images then, whether it worked, ...". The retention stays the token
   `[[pdf.browserUsageRetentionDays]]` (90 days).
3. `site/pages/tools/ai-qr-code-art.html` (the "Long links make denser codes" bullet) and
   `site/content/docs/ai-images.md` (the "It is read back before you get it." bullet): the print bands count the link
   as the code holds it, `encoded_url`. Numbers through the `ai.qrPrint*` tokens, unchanged.

**The dates.** "Dates move to the day it ships": `updated.batch` of `terms.md` (the clause is bulk text) and
`updated.pdf` of `privacy.md` (the row is PDF text) are 2026-12-04, the provisional ship day of the one release of
sections 14 to 17 (section 18), set by the integration of 2026-12-04 with the other keys of that release. If production
ships on a later UTC day, the lead sets all of them to that day first (section 18, "The legal dates"), and with them
what names them: `tests/node/legal-pages.test.ts` (`featureDatesOf` and the deploy 1 front-matter check of the terms,
which lists `updated.batch`) and the README's dates paragraph ("Today `terms.md` has ...", which `legal-pages.test.ts`
checks against the front matter), then runs `npm test`. The printed "Last updated" of both pages moves with them in
every build with PDFs, bulk documents or AI images, so these "Last updated" pins move too:
`tests/node/legal-pages.test.ts` (those of the terms and the privacy policy in such builds),
`tests/node/whop-site.test.ts` ("Last updated" of the terms and the privacy policy on staging, in production and in
production's Paddle build; the plain build has none of those features) and `tests/node/charts-site.test.ts` (the
privacy policy's "Last updated" on staging and in production; the build with the chart maker alone has no PDFs).

**Live checks after production** (read only, no account, nothing charged):

- `/terms`: once, "While you hold top-up images, PDFs you make on the Free plan are not paused by the daily limit on
  free PDF rendering, except the "Preview row 1" check in the Bulk documents tab of your dashboard, which the free PDF
  tool makes.", and "Last updated: " with the ship day.
- `/privacy`: once, "Records of PDF renders (when, which account if any and its plan at the time, including whether a
  Free account held top-up images then, whether it worked, the pages and the browser time; no document content): 90
  days.", and "Last updated: " with the ship day.
- `/tools/ai-qr-code-art`: "... or 11.5 cm if the link the code holds is longer than 240 characters. That is the link
  shown after "the code opens" under your code; spaces and accented or non-Latin letters make it longer than you typed
  it. Print the SVG at least 4 cm wide, ..."
- `/docs/ai-images`: "... print the PNG at least 7 cm wide for a link of up to 240 characters as the code holds it (the
  `encoded_url` of the answer; spaces and accented or non-Latin letters make it longer than the link you sent), and at
  least 11.5 cm for a longer one."

## 17. PDF browser time per day and the hourly cost alarm

**State: live in production since 2026-12-04 10:33 UTC (version `9a11e570-5523-4449-95c7-7d22e4c23c80`, from commit `7c09065`; section 18). Before that: prepared on branch `pdf-timecap` (on top of `1d56d0b`, what production runs since option B), not deployed;
merged with sections 14, 15 and 16 on branch `integrate-dec4`, to go out in one staging round and one production
deploy, in the order of section 18. No migration.** Your words of 2026-12-01: "4. Browser time: approved. Ship the interim concurrency limit now (3
renders at once on Free incl. top-up holders, 10 on paid). Then build the per-account daily browser-time cap with your
draft limits (API/Bulk: Free 15, Starter 60, Pro 180 min; signed links: Free 15, paid 60) plus the hourly per-account
cost alert, along with your Terms sentence. No staging crash test needed for now; the cap covers it either way." and
"Run the full suite and review as usual, deploy to staging, then send me the results before production."

What it changes:

- **Browser time per account and UTC day** (`src/pdf/guard.ts` "Browser time per day", numbers in `src/config.ts`
  `PDF.maxBrowserMsPerDay` and `PDF.maxSignedBrowserMsPerDay`): `POST /v1/pdf` and bulk rows of one account together
  have 15 minutes on Free (a Free account with top-up images too), 60 on Starter and 180 on Pro; the signed links of
  all of an account's sites together have 15 minutes on Free and 60 on Starter and Pro. Every call that reaches the
  browser uses it, whatever its result: a PDF, a document failure, Browser Run's own failures (5xx, 400, unreachable, a
  body that stopped) and busy answers. A render holds 75 seconds (`CALL_TIMEOUT_MS`) of it from the D1 batch that takes
  its failed-render places and its place among the renders at once (section 14; the time is taken last in that batch,
  before the Free render rate limit, the template and the image downloads) until its call ends, so requests at the
  same time cannot pass it together; then its measured time (the larger of `X-Browser-Ms-Used` and the call's length,
  as `browser_usage` counts it) replaces the 75 seconds. A request that stops before the browser (a template or an
  image that fails, the Free render rate limit) gives the 75 seconds back whole. A render cut off before it ends keeps
  the 75 seconds. Once less than 75 seconds of it is left: 429 `rate_limited`
  until 00:00 UTC (a few seconds
  while renders still running hold the rest); a bulk row fails with that message and uses no image. Stored PDFs, the
  free tools and the dashboard's Bulk preview are not affected; `HEAD` of a signed link answers the 429 and holds
  nothing. Counters in `tool_usage` (`pdfbt:<user>:<day>`, `pdfbto:<user>:<day>`, count = ms), kept until the end of
  the next UTC day and then removed by the daily cleanup, like the failed-render counters. The worst case per account per UTC day becomes about 30 minutes ($0.045) on Free, top-up
  holders included, about 2 hours ($0.18) on Starter and about 4 hours ($0.36) on Pro, at $0.09 per browser hour, down
  from about $129.60 (the report after deploy 3); at most a little more, by how far the renders still running at the
  limit run over their 75 s: with the limit on renders at once (section 14) at most 3 such renders run at the same
  time on Free and 10 on Starter and Pro (pdf-timecap's review, before that limit, measured about 2 s in all for 12
  Free timeouts at once). A 24-hour
  window across 00:00 UTC can hold up to about twice that: the end of one UTC day's budget and the start of the next.
- **The cost alarm runs every hour** (`src/pdf/alarm.ts`): the cron is `17 * * * *` in every environment of
  `wrangler.toml`; `src/index.ts` `scheduled()` runs the daily jobs (the cleanup, the Whop period-end retries) only on
  the 03:17 UTC run (`DAILY_JOBS_UTC_HOUR`, by the run's `scheduledTime`), so nothing daily runs 24 times. The budget
  check is unchanged (the last 24 hours against `PDF_DAILY_BROWSER_MS_BUDGET`, default 20 minutes); the email goes out at
  most once every 6 hours (`PDF.budgetAlarmEveryHours`, your decision of 2026-12-04: "cap at one per 6 hours instead of
  hourly, and keep the hourly check and the top-5 list"; one `tool_usage` row `pdf-budget-alarm` that lasts until the
  hour the next email may go) and names the 5
  accounts with the most browser time in those 24 hours: account id, the plan recorded with their renders, minutes and
  render attempts, no email address. While the last 24 hours stay over the budget that is up to 4 emails a day (after
  one at 07:17 UTC the next at 13:17 UTC at the earliest), per environment: staging and production each have their own
  row and both write to `SUPPORT_EMAIL`. Each claim has its own Resend `Idempotency-Key`
  (`pdf-budget-<env>-<claim time in ms>`). A first try Resend clearly refused (a 4xx other than 409, including 429; or
  no `RESEND_API_KEY`) frees the row and the next hourly run claims again. A try without a clear answer (no answer
  within 10 seconds, a network error, a 5xx, 409 `concurrent_idempotent_requests`), or a Worker stopped mid-send, leaves
  the row pending, and each next hourly run that is still over the budget retries it under the same key until the row
  expires (then a new claim): the retry first moves the row to 6 hours past its own hour, only if the row still holds
  what that run read (one retry at a time), so every attempt that may have gone out starts the 6 hours. Resend keeps a
  key 24 hours and answers 409 `invalid_idempotent_request` to a repeated key with another payload: if an earlier
  attempt went out, nothing arrives twice (a claim whose retries get no clear answer for more than a day could
  deliver a second copy, at least 24 hours after the first); if none did, the retry goes out. A retry that clearly
  did not go out (that 409, or a clear refusal) gives its hour back, so the next email waits 6 hours from the last
  attempt that went out or may have (no clear answer). The new row does not see the old
  code's rows (`pdf-budget-alarm:<day>` in production, `pdf-budget-alarm:h<hour>` on staging since 2026-12-04), so right
  after a deploy the first email could come sooner than 6 hours after one the old code sent. The old production code
  sends only at 03:17 UTC, so deploy production at 08:20 UTC or later (after that day's 08:17 run): the new code's first
  run is then 09:17 or later, 6 hours or more after 03:17. A rollback works the other way: the old alarm does not see
  the new row and may email once within 6 hours of the new code's last email, at 03:17 once the cron reads
  `17 3 * * *` again, or at any hour while it still reads `17 * * * *` (step 6). **Note (2026-12-05):** that rollback
  is the one to option B. Production runs `17 * * * *` since 2026-12-04 (version `9a11e570`, from `7c09065`), and
  `9a11e570` is also the rollback target of the next release (section 19), which keeps `17 * * * *`: a rollback from
  that release to `9a11e570` needs no trigger change. `17 3 * * *` applies only to a rollback all the way back to
  option B (`a1d5479d`, from `1d56d0b`, whose `wrangler.toml` has it). Set on the current code, it would stop the
  hourly cost alarm: `scheduled()` would then run once a day, at 03:17 UTC.
- **Wording.** The approved Terms sentence, character for character, in the `feature:pdf` paragraph "What a PDF counts
  as", right after "a failed render is not counted.": "To keep the service available to everyone, the time our renderer
  spends on your PDFs is limited per day, as the PDF documentation describes; renders that fail use that time too, but
  are never counted as images." Made true to match (README.md changelog, 2026-12-01 "PDF browser time"): `/docs/pdf`
  (a "Browser time per day" bullet, the 429 row, `HEAD`, the limits table), `/docs/bulk`, `/pricing` and `/docs/limits`
  (a "PDF browser time per day" row), `openapi.yaml` (`POST /v1/pdf`, the signed link's `HEAD`, the PDF 429), the
  two new 429 messages, and (review round 1) the 429 causes of the n8n, Zapier and Stripe-webhook PDF guides and the
  PDF note of `/docs/api`. The privacy policy is not changed: its "Failed PDF requests" line lists the per-day counts of
  failed renders (and of renders in progress), kept until the end of the next day (UTC), but not the new per-day
  browser-time totals (an account id, a UTC day and milliseconds, kept as long). Whether to add them there is yours to
  decide; this round has no approved sentence for it.

**The legal date.** The sentence is in a `feature:pdf` block, so it moves `updated.pdf` only; that is 2026-12-04 in the
front matter of `site/content/terms.md` since the integration of 2026-12-04 (2026-12-01 before, for option B), the
provisional day of this deploy. If it goes out on a later UTC day, the lead sets `updated.pdf` to that day first, with
the other keys of the release (section 18, "The legal dates"), updates the pins `npm test` names
(`tests/node/legal-pages.test.ts`: `featureDates` and the printed "Last updated" dates; `tests/node/whop-site.test.ts`:
the terms' printed "Last updated" dates), and commits; the live terms then say
"Last updated: " with the later of `updated` and that day.

Steps (engineer, with your OK for step 3):

1. **The commit.** Record the hash you deploy (this branch merged with the other rounds of the same staging round). On it:

   ```sh
   npm ci
   npm run typecheck
   npm test
   npm run smoke
   npm run check:golive
   ```

   All pass; `check:golive` ends without a `FAILED` line.
2. **Staging**, then its check:

   ```sh
   npm run deploy:staging
   npm run check:deploy -- https://linktocard-staging.names-on-base.workers.dev --checkout closed
   ```

   In the Cloudflare dashboard (Workers, `linktocard-staging`, Settings, Trigger events) the cron reads `17 * * * *`.
3. **Production**, with your OK: `npm run deploy:production`. Write down the `Current Version ID` it prints; it goes
   into README.md ("Status, stated plainly", the changelog) and this section.
4. **The check:**

   ```sh
   NODE_USE_ENV_PROXY=1 npm run check:deploy -- https://linktocard.com --checkout open
   ```

   It must end with `check:deploy OK (https://linktocard.com)`.
5. **Live checks** (read only, no account, nothing charged):
   - `/terms`: the approved sentence once, and "Last updated: " with the day of "The legal date".
   - `/docs/pdf`: the "Browser time per day" bullet with "15 minutes on Free (also with top-up images), 60 on Starter
     and 180 on Pro" and "15 minutes on Free and 60 on Starter and Pro"; `/pricing` and `/docs/limits`: the row "PDF
     browser time per day".
   - The production Worker's cron reads `17 * * * *` (dashboard, as in step 2). The next 03:17 UTC run logs `cleanup:`
     once, and the other runs log only `pdf budget:` (`npx wrangler tail --env production` around minute 17, or the
     Worker's logs in the dashboard).
   - Optional, read only, a day later: `npx wrangler d1 execute DB --env production --remote --command "SELECT bucket,
     count FROM tool_usage WHERE bucket LIKE 'pdfbt%' AND bucket NOT LIKE '%:r:%' ORDER BY count DESC LIMIT 5"`: the
     largest day totals in ms, far below the limits for normal use (a PDF takes about a second).
6. **The way back.** No migration, so a rollback is clean:
   `npx wrangler rollback a1d5479d-152a-4ebb-a910-f9864a3e1cad --env production -m "<why>"` brings back option B
   (`1d56d0b`), site and Worker: no browser-time limit, the daily alarm. A rollback changes the Worker's code, not
   necessarily its cron triggers: check the dashboard, and if it still reads `17 * * * *`, set `17 3 * * *` back from a
   checkout of `1d56d0b` with `npx wrangler triggers deploy --env production` (until then the old code would run the
   cleanup and the Whop retries every hour; its alarm still sends at most once a day). The only new data are the
   `pdfbt:` and `pdfbto:` rows in `tool_usage`, which the old code never reads and the daily cleanup deletes once they
   expire, and the alarm's `pdf-budget-alarm` row, likewise (the old code writes its own `pdf-budget-alarm:<day>` rows). Then put the branch back to `1d56d0b`'s state for
   the next deploy.

   **Note (2026-12-05):** this step is the way back to option B only. Production (`9a11e570`, from `7c09065`) runs
   `17 * * * *`, and so does the next release (section 19), whose rollback target is `9a11e570`: a rollback from that
   release to `9a11e570` needs no trigger change. Set `17 3 * * *` only after a rollback all the way back to option B
   (`a1d5479d`, from `1d56d0b`; `git show 1d56d0b:linktocard/wrangler.toml` shows `crons = ["17 3 * * *"]`). Set on
   the current code, it would stop the hourly cost alarm: `scheduled()` would then run once a day, at 03:17 UTC.

## 18. One release for sections 14 to 17

**State: live in production since 2026-12-04 10:33 UTC: Worker version `9a11e570-5523-4449-95c7-7d22e4c23c80`, deployed
from commit `7c09065` (from `1d56d0b`, production's code since option B), which staging ran first (version
`1b827ff0-9c01-4f69-8d96-efcff84225f5`); steps 1 to 8 done, all checks as expected (README.md changelog, 2026-12-04
"live in production"). Ahmad's OK: their message of 2026-12-04 with the two approvals below.** **Since 2026-12-05
09:44 UTC production runs section 19's release (version `ce64ab9d-ad4b-4ad5-b705-1c2b9e29e0a2`, from `e32ed0f`, which
holds this release too); `9a11e570` is its way back.** Sections 14 (renders at once), 15 (unpaid AI images), 16 (approved wording of 2026-12-01, evening) and 17
(browser time per day and the hourly alarm) were prepared on four branches and are merged into one commit. With them
go your two approvals of 2026-12-04: the `/pricing` and `/docs/limits` top-up sentence with the "Preview row 1"
exception, and the cost alarm email at most once every 6 hours (section 17). They ship in
ONE staging deploy and ONE production deploy, both from that same commit; do not deploy any of them alone. Each
section's own steps still say what to check; this section gives the order, which replaces the order of their steps.

**The legal dates.** Every new legal change of the release dates to the production ship day (UTC), provisional
2026-12-04: the terms' `updated.pdf` (section 17's sentence), `updated.batch` (section 16's Bulk preview clause) and
`updated.ai` (draft 21), and the privacy policy's `updated.pdf` (section 16's row) and `updated.ai` (draft 20). None of
the four changed text that every build prints, so `updated` stays 2026-12-01 on both pages. Staging and production
print all of these features, so both pages say "Last updated: 4 December 2026" there. If production goes out on a
later UTC day, set the five keys to that day first, with the pins and the README paragraph that section 16, "The
dates", names, run `npm test`, commit, and deploy staging again from that commit before production.

In this order:

1. **The suites** on the commit (record its hash): `npm ci`, `npm run typecheck`, `npm test`, `npm run smoke`,
   `npm run check:golive` (no `FAILED` line).
2. **Read only, staging:** section 15 step 2's queries against `--env staging` (the unpaid count and the ledger-only
   count); write the numbers down. Run the same queries against `--env production` before step 6 (step 6 of this list,
   the production deploy), and stop if the ledger-only count is above 0 (section 15 step 2).
3. **Staging:** `npm run deploy:staging`.
4. **Its check:** `npm run check:deploy -- https://linktocard-staging.names-on-base.workers.dev --checkout closed`; it
   must end with `check:deploy OK`.
5. **Live checks of sections 14 to 17 on staging** (their own "Live checks", read against the staging address), and
   the staging Worker's cron reads `17 * * * *` (section 17 step 2). Send Ahmad the results: the suites, the numbers of
   step 2, the staging version and the live checks. **Wait for Ahmad's OK.**
6. **Production**, with that OK: `npm run deploy:production`. Write down the `Current Version ID` it prints, for
   README.md ("Status, stated plainly", the changelog) and this section. Deploy at 08:20 UTC or later (after that
   day's 08:17 run), so the new alarm cannot email within 6 hours of the old one's 03:17 run (section 17, "The cost
   alarm").
7. **Its check:** `NODE_USE_ENV_PROXY=1 npm run check:deploy -- https://linktocard.com --checkout open`; it must end with
   `check:deploy OK (https://linktocard.com)`.
8. **Live checks of sections 14 to 17 in production** (their own "Live checks"), "Last updated: " with the ship day on
   `/terms` and `/privacy`, and once on `/pricing` and once on `/docs/limits` the top-up sentence approved on
   2026-12-04: "A top-up adds images: it is not a subscription and it does not change your plan. On Free, what you
   make with top-up images still carries the watermark, and the plan's cache time, fonts and other limits stay the
   same, except one: while you hold top-up images, your PDFs are not paused by the daily brake on free PDF rendering,
   apart from the "Preview row 1" check in the Bulk documents tab of your dashboard, which the free PDF tool makes."
   (also in step 5, on staging).

**The way back** (one release, one rollback):

```sh
npx wrangler rollback a1d5479d-152a-4ebb-a910-f9864a3e1cad --env production -m "<why>"
```

It brings back option B's version, site and Worker, without all four sections, with option B's top-up sentence
(without the "Preview row 1" exception) and the old alarm (at most once a UTC day). It does not bring deleted images back: what the clean-up of section 15 deleted stays deleted. Check the cron triggers afterwards as
section 17 step 6 says. Then put the branch back to option B's state (`1d56d0b`) for the next deploy.

**Note (2026-12-05):** this is the way back from `9a11e570` to option B. Production runs `9a11e570` with
`17 * * * *`, and the next release (section 19) keeps `17 * * * *`: its way back, to `9a11e570`, needs no trigger
change. The `17 3 * * *` of section 17 step 6 is for a rollback all the way back to option B only; set on the current
code, it would stop the hourly cost alarm.

## 19. The `header-topup` release: the signed-in header, the top-up rows and the cover and QR tools

**State: live in production since 2026-12-05 09:44 UTC: Worker version `ce64ab9d-ad4b-4ad5-b705-1c2b9e29e0a2`,
deployed with `npm run deploy:production` from a clean checkout of commit `e32ed0fa65926c3b1ed79816118698bb2bc1189a`,
the commit named in the final report, which staging ran first (version `69d8a499-1291-46a8-bf5a-17a8adc63393`); steps 1
to 3 done, all checks as expected ("Done on 2026-12-05" after step 4; README.md changelog, 2026-12-05 "live in
production"). The way back is `9a11e570` (step 4). Ahmad's OK: the owner's message of 2026-12-05, "Ahmad approves
deploying e32ed0fa65926c3b1ed79816118698bb2bc1189a to production, following GO-LIVE section 19."** Before that: not
deployed; to be deployed only with Ahmad's explicit OK, from a clean checkout of the exact commit named in the final
report to Ahmad. Branch `header-topup`, from `7c09065` (README.md
changelog, from 2026-12-04 "Signed-in header and the top-up on the plan card" to 2026-12-05 "The review of
869adf6"). It goes out as ONE production deploy of that one commit; do not deploy part of it. It holds:

- the signed-in header on every static page (`site.js` asks the new `GET /auth/session`), and on the dashboard's plan
  card one row per usable top-up and the "Top-up purchases" list;
- the cover and QR tools: the charge wording beside the paid button, the lock that keeps every paid control disabled
  while a paid request runs or is looked up, and the lookup by `request_ref` of a paid request whose answer was lost or
  whose page was reloaded (the page's record of that request is kept only in its history entry, `history.state`);
- a per-account limit on `GET /api/ai/assets`: `RL_AI_LIST`, 30 requests a minute;
- the Safari 15 fixes (the dashboard's confirmations where `showModal` is missing, the QR Link field) and this round's
  fixes (an error answer that is not ours goes to the lookup, `GET /api/me` and `GET /api/config` are asked again when
  they get no answer, `autocomplete="off"` on the lock's buttons for Firefox, the owner's wording W1 to W3), and those
  of the review of `05ae6a4` (one batch per tap on the bulk page while a start runs, its lost start still open: below; a
  paid POST with no answer by the end of its window is looked up then; the record carried into an entry made by a link
  within the page while the page opens; with a record pending, a failing `GET /api/me` no longer taken as signed out; a
  tap time ahead of the clock taken as now).

**What changes on the server** since `7c09065` (`git diff --stat 7c09065 <commit> -- src wrangler.toml`; on
2026-12-05 it lists 10 files, 159 lines added and 23 removed, each one below):

- `GET /auth/session`, new (`src/routes/auth.ts`): `{ "signed_in": true }` or `{ "signed_in": false }`; without the
  session cookie it answers false and reads nothing from D1.
- `GET /api/me` (`src/routes/dashboard.ts`; the payment note's parser is shared from `src/billing/whop.ts`,
  `parsePaymentNote`, with the same rule): `created_at` on each of `topups`, and a new `purchases` list (every top-up
  bought, newest first, at most 100). Reads only.
- `POST /api/ai/covers` and `POST /api/ai/qr` (`src/routes/ai.ts`, `src/ai/service.ts`): an optional `request_ref` (32
  lowercase hexadecimal characters, else 400 `invalid_request`), kept in the image's meta; `GET /api/ai/assets` lists
  it as `request_ref`. `/v1/ai/covers` and `/v1/ai/qr` do not take it.
- `GET /api/ai/assets`: `RL_AI_LIST` per account (`src/config.ts` `RATE_LIMITS`), 429 `rate_limited` past it.
- `wrangler.toml`: one new binding, `RL_AI_LIST`, `simple = { limit = 30, period = 60 }`, namespace `3010` in
  production (`[[env.production.ratelimits]]`; `2010` on staging, `1010` for local development). Nothing else.
- `src/index.ts`, `src/pdf/alarm.ts` and `src/batch/verify-page.ts`: comments only.

No migration (nothing under `src/db/migrations` changes). No secret and no variable: `wrangler.toml` gains only the
three `RL_AI_LIST` blocks, and the code reads no new secret. The cron stays `17 * * * *` in every environment. No legal
text changes (`site/content/` is the same as in `7c09065`), so no "Last updated" date moves. The cost alarm's code is
unchanged (`src/pdf/alarm.ts` changes a comment only), so section 18's 08:20 UTC rule does not apply.

**Not tested on real devices.** Ahmad waived the phone checklist (Gate C) on 2026-12-05: the release was not tested on
real Safari, iOS or Firefox, which counts as not done, not as passed. The Safari 15 and Firefox fixes were checked in
the Node tests and in Chromium only (README.md changelog, 2026-12-04 and 2026-12-05).

**Known open item, pre-existing as in production: a lost start on the bulk page.** On `/tools/bulk-blog-covers`, the
page takes a lost or unclear answer to `POST /api/ai/batches` (no answer, a page of the network in front such as a
proxy's 408 or a 502 of Cloudflare's edge, our `internal_error`, a 2xx without a batch) as definite: it offers "Make the
covers" again at once (after a 502 page, under "The server had a problem (HTTP 502). Wait a minute, then try again.")
and keeps no record of the start in `history.state`, so a reload while that POST runs offers it too. If the server had
started the batch, a second tap starts a second batch of the same posts, and each of its covers is made and charged:
`createAiBatch` (`src/ai/batches.ts`) makes every POST a new batch, and nothing there tells two POSTs of the same posts
apart (at most 2 unfinished batches per account, of up to 100 posts each). `7c09065` has the same handler (without the
guard against a second submit while a start runs, CHG-1 part a), so this release does not make it worse. A connection
that never answers at all keeps "Starting…" and the button disabled until the page is reloaded (the bulk POST has no
time limit). Closing it needs the owner's sentences for a batch whose start the page cannot tell (drafts in README.md's
changelog, 2026-12-05 "The review of 869adf6") or the server's idempotency on `POST /api/ai/batches`; until then it is a
known gap of this release, as it is of production. The owner accepted it as such on 2026-12-05 (option A of the final
report) and made it the first item of the next server change: a one-use request reference on the bulk batch start, plus
the live hold, so that a repeated start returns the running batch and charges nothing
(`docs/proposals/2026-12-live-hold.md`, "Owner decisions of 2026-12-05"). **The next release closes it once it is
deployed (section 20; built on branch `next-change`, not deployed yet):** each tap of "Make the covers" sends a request
reference, and the job's id is derived from the account and that reference, so a repeated start with it answers that
job and creates and charges nothing; a start of the same covers while a batch the bulk page started after that deploy is
unfinished answers that batch; one start per account runs at a time; and the page keeps the record of the start in
`history.state`, sends a lost or unclear answer's request again with the same reference (each send waited for at most
15 s), then looks for the batch by its reference until the end of the window, also after a reload. Until that deploy it
stays a known gap of production.

Steps (engineer, with Ahmad's OK for step 2):

1. **Preflight**, in a clean checkout of the named commit (a fresh clone, or `git worktree add <dir> <commit>`), in
   `linktocard/`:

   ```sh
   git rev-parse HEAD
   git status --porcelain
   npm ci
   npx wrangler deployments list --env production
   ```

   `git rev-parse HEAD` prints the commit named in the final report, in full; `git status --porcelain` prints nothing;
   the deployments list shows `9a11e570-5523-4449-95c7-7d22e4c23c80` at 100%. Stop if any of them differs.
2. **Deploy**, with Ahmad's OK: `npm run deploy:production`. It runs `npm run check:golive` (and stops if that fails),
   builds the site with the production flags (`SITE_FEATURES=previews,localpdf,apidocs,whop,linkcards,charts,integrations,pdf,batch,toolkit,email,ai SITE_PDF=on SITE_AI_INDEX=on SITE_WEB_RISK=off SITE_AI_FREE_PREVIEWS=off`)
   and runs `wrangler deploy --env production`. Write down the `Current Version ID` it prints, for README.md ("Status,
   stated plainly", the changelog) and this section.
3. **Checks** (read only, signed out, nothing charged):
   - `npx wrangler deployments list --env production`: the new version at 100%.
   - The production Worker's cron reads `17 * * * *` (dashboard: Workers, `linktocard-production`, Settings, Trigger
     events, as in section 17 step 2).
   - `NODE_USE_ENV_PROXY=1 npm run check:deploy -- https://linktocard.com --checkout open`; it must end with
     `check:deploy OK (https://linktocard.com)`.
   - `curl -s https://linktocard.com/api/config`: `ai.free_previews` is `false`.
   - `curl -s https://linktocard.com/auth/session` (no cookie): `{"signed_in":false}`.
   - Signed out, the paid button of `/tools/og-image-generator` reads "Sign in to make the cover" and that of
     `/tools/ai-qr-code-art` "Sign in to make the code" (`submitLabel` in `ai-cover.js` and `ai-qr.js`).
   - The footer links to `/pricing` on every page (the build prints one footer on every page,
     `tests/node/header-session.test.ts`). At 320 px wide, the home page, `/pricing`, `/docs` and the two tool pages
     show that link and do not scroll sideways.
   - The next run at minute 17 logs `pdf budget:` (`npx wrangler tail --env production` around minute 17, or the
     Worker's logs in the dashboard); the 03:17 UTC run also logs `cleanup:` (`src/index.ts` `scheduled()`).
4. **The way back:**

   ```sh
   npx wrangler rollback 9a11e570-5523-4449-95c7-7d22e4c23c80 --env production -m "<why>"
   ```

   It brings back `7c09065`'s site and Worker together. No migration, so the rollback is clean. Both versions have
   `17 * * * *` in `wrangler.toml`, so the cron triggers need no change (unlike section 17 step 6). What it leaves:
   - Images made meanwhile stay, served and listed as before. Their meta keeps `request_ref`, which `7c09065`'s
     `GET /api/ai/assets` does not list.
   - The record of a pending paid request lives only in visitors' `history.state` (no cookie, no web storage:
     `pendingPaid` in `ai-tools.js`). `7c09065`'s page scripts never read `history` on the AI tool pages, so they
     ignore it.
   - A tool page opened before the rollback and still open sends `request_ref` with its paid request. `7c09065`
     refuses it with 400 `invalid_request` (`Unknown field "request_ref"`: `assertKnownFields`, the first check of
     `paidCover` and `paidQr`), before any credit hold or model call: nothing is made or charged. Opened again, the
     page runs `7c09065`'s script (`/assets/js/*` is revalidated on every load, `site/public/_headers`).

   Then the checks of step 3 again, with `9a11e570` at 100%, except the two that belong to this release:
   `GET /auth/session` does not exist in `7c09065`, and its signed-out buttons read "Sign in to make the full cover"
   and "Sign in to make the QR code".

**Done on 2026-12-05** (with Ahmad's OK, in the owner's message of 2026-12-05; nothing paid, signed out):

- Step 1, in a clean checkout of `e32ed0f` (`git worktree add`): `git rev-parse HEAD` printed
  `e32ed0fa65926c3b1ed79816118698bb2bc1189a` and `git status --porcelain` nothing (both before `npm ci`; seen in the
  session, not saved to a file); `npm ci` added 177 packages; `wrangler deployments list --env production` showed
  `9a11e570-5523-4449-95c7-7d22e4c23c80` at 100% (deployed 2026-12-04 10:33 UTC).
- Step 2, 09:43:50 to 09:44:06 UTC: `npm run deploy:production` printed "Go-live check passed: no placeholders remain on
  the site.", built 57 pages with the production flags ("ai-index on, webrisk off, ai-free-previews off"), uploaded 70
  of 3855 assets (the 57 pages and the 13 changed files under `site/public/assets`; 3785 already uploaded), listed
  `env.RL_AI_LIST (30 requests/60s)` among the bindings, deployed the triggers with `schedule: 17 * * * *` and printed
  `Current Version ID: ce64ab9d-ad4b-4ad5-b705-1c2b9e29e0a2`.
- Step 3, all as expected:
  - `wrangler deployments list --env production`: `ce64ab9d-ad4b-4ad5-b705-1c2b9e29e0a2` at 100% (deployment created
    2026-12-05T09:44:03Z), `9a11e570` the one before.
  - The cron: read from the Cloudflare API (`GET .../workers/scripts/linktocard-production/schedules`, what the
    dashboard's Trigger events shows), one schedule, `17 * * * *`, unchanged since 2026-12-04 10:33 UTC.
  - `check:deploy -- https://linktocard.com --checkout open`: 36 ok, 0 failed (the API key and signed URL checks
    skipped, no key set), ending `check:deploy OK (https://linktocard.com)`.
  - `GET /api/config`: `ai.free_previews` false, `ai.enabled` true, `billing` `{"provider":"whop","checkout_open":true}`.
  - `GET /auth/session` without a cookie: `{"signed_in":false}`, `cache-control: no-store`, no cookie set.
  - Signed out, in Chromium: "Sign in to make the cover" on `/tools/og-image-generator` and "Sign in to make the code" on
    `/tools/ai-qr-code-art`; the header shows "Sign in" and "Start free".
  - Footer: all 57 pages have two visible links to `/pricing`. At 320 px and 390 px the home page, `/pricing`, `/docs`
    and the two tool pages do not scroll sideways, with no page error.
  - Live text: every page of the build (57, the 404 page with status 404), the 45 page scripts and stylesheets and the
    footer partial (served at `/assets/partials/footer`; its `.html` path redirects there) are byte-identical to the
    deployed `site/dist`, fetched without a browser user agent. To a browser, Cloudflare Web Analytics adds its one
    beacon `<script>` to each page, as `site/public/_headers` expects.
  - The first minute-17 run on the new version, 10:17:44 UTC, outcome `ok`, no exception: `pdf budget:
    {"browserMs":0,"budgetMs":1200000,"attempts":0,"pdfs":0,"unreported":0,"topAccounts":[],"over":false,"sent":false,"alreadySent":false,"retried":false}`.
    The 03:17 UTC run's `cleanup:` line is the next to check (2026-12-06).
- No rollback was needed. The owner's own paid test (one cover and one QR code, on Ahmad's account) comes after this
  report; no paid image was made here.

## 20. The next change: one request per tool, the request reference, the bulk start, the image frame and the header

**State: live in production since 2026-12-05 17:46 UTC: Worker version `38a8ce5e-bea8-4490-89e2-30afd05b9f6d`, deployed
with `npm run deploy:production` from a clean checkout of commit `29741cdf94de404fcd7e3ee1662d895c6025d623`, which
staging ran first (version `e3f52fb7-52c6-4b68-af02-65de4d2c5abf`), with the owner's OK of 2026-12-05. The way back is
`ce64ab9d-ad4b-4ad5-b705-1c2b9e29e0a2`; it was not needed. Checks after the deploy, all as expected: the new version at
100%, the cron `17 * * * *` (Cloudflare API), `check:deploy --checkout open` OK (36 ok), `GET /api/config` with
`ai.free_previews` false, `GET /auth/session` `{"signed_in":false}`, every page and page script byte-identical to the
deployed build, the signed-out labels "Sign in to make the cover" / "Sign in to make the code", no sideways scroll at
320 px, the first minute-17 run (18:17:44 UTC, outcome `ok`, `pdf budget:`) and the 03:17 UTC run of 2026-12-06 (outcome
`ok`, `cleanup:` logged).** Before that: not deployed. Built on branch `next-change`, from `e32ed0f` (production's code, section 19; README.md
changelog, 2026-12-05 "The next change built"). It goes to staging first, is reported to the owner, and goes to
production only with Ahmad's explicit OK ("No production deploy until Ahmad approves", the owner's message of
2026-12-05), from a clean checkout of the exact commit named in the final report to Ahmad, as ONE production deploy of
that one commit; do not deploy part of it. What it builds was approved by the owner on 2026-12-05:
`docs/proposals/2026-12-live-hold.md` ("Owner decisions of 2026-12-05", option C), `docs/proposals/2026-12-request-ref.md`
and `docs/proposals/2026-12-next-change-plan.md` (Parts 1 and 2, and "Owner's answers of 2026-12-05"). The six "may
still be in progress" sentences (the owner's choice 5.2 (b)) were approved by the owner word for word on 2026-12-05. It
holds:

- the cover and QR tool pages (`POST /api/ai/covers` and `POST /api/ai/qr`, the session routes): one running paid
  request per account and tool (the live hold), so a second one gets 409 `conflict` `request_in_progress` with nothing
  checked, held or charged; a request reference pays for one image at most, so a repeat gets that image back
  (`"replayed": true`, nothing charged) and a reference that paid for another image gets 409 `request_ref_used`, for 24
  hours (`AI.requestRefKeepMs`); a page that opens while a request of its tool runs (`ai_running` in `GET /api/me`) takes
  it over and looks for its image; the lookup stops early once a request seen running has ended without an image
  (`running` in `GET /api/ai/assets`); the paid POST is aborted at the end of its window; `credits_held` held only by
  requests that stopped is worded with no title and the time in the visitor's own time;
- the bulk page's batch start (`POST /api/ai/batches` with the session; `/v1/ai/batches` is unchanged): a request
  reference per tap, from which the job's id is derived (no time limit); the same reference with another body gets 409
  `request_ref_used`; one start per account at a time (409 `request_in_progress`); an unfinished batch the bulk page
  started with the same covers (the feed address as sent or the CSV's posts, the site name, size, style, motif, text
  layout, colours and logo) is answered instead of a new one; a logo picked again is recognised by its bytes; while
  the answers are lost or unclear the page sends the same body and reference up to six times (at 0, 3, 5, 7,
  10 and 15 s after the tap, each send waited for 15 s plus 1 s per 32 KB of its body, 79 s for the largest), then looks by the reference until the end of the window
  (`GET /api/ai/batches?request_ref=`), also after a reload. This closes
  section 19's "Known open item" once deployed. No takeover of a running start when the bulk page opens, and no new
  time limit on the preset save;
- the image frame of the two tool pages: the image shows while it arrives; at 8 s "The image is slow to load." with
  "Load it again" and "Open the image"; at 30 s the download is cancelled; both use a fresh query, so neither joins a
  stuck download; a JPEG display copy beside each paid PNG, shown by the frame and the dashboard (`preview_url`, our
  pages only) while downloads, "Open the image" and "Copy link" keep the PNG; a dashboard thumbnail not loaded 30 s
  after it came into view shows its card's kind name;
- the header: `session.js` in `<head>` with a preload of `GET /auth/session` (`site.js` no longer asks); the header's
  "Sign in" and "Start free" stay invisible for at most 3 s while the answer is pending, then show as built; the request
  is aborted at 10 s; without JavaScript the links show at once (`noscript.css`); the footer is never hidden;
- the printed labels "Make the cover (1 credit)" and "Make the code (1 credit)" (production's build, from
  `AI.creditsPerImage`), the daily limit's title said once, the sentence for a 2xx reply a page cannot read, and P6 (the
  dashboard's ZIP button may wrap at 320 px).

The approved sentences, word for word, are in README.md's changelog entry for this release.

**What changes on the server** since `e32ed0f` (`git diff --stat e32ed0f <commit> -- src wrangler.toml`; on
2026-12-05 it lists 13 files, 1213 lines added and 113 removed, each one below):

- `src/ai/runs.ts`, new: the run row `ai-run:{account}:{tool}:{ref}` in `tool_usage` (tools `cover`, `qr` and `bulk`),
  claimed in one D1 batch with the read of what is running, lasting `AI.modelCreditHoldMs` (5 minutes) and released by
  its holder in a `finally`; the 409 `conflict` `request_in_progress` with `Retry-After` 10 and the running request in
  `details` (`tool`, `request_ref`, `started_at`, `ends_at`, `running_ms`), and its three messages.
- `src/ai/service.ts`: `onePaidImagePerRef` around the unchanged paid work of the two session routes (look, claim, look
  again, make, release); a session request without a reference gets one made by the server; the `credits_held` message
  for requests that stopped is the owner's wording (UTC kept) and its `details` add `holds`, `stopped_requests` and
  `running`; `POST /api/ai/uploads` answers the account's unexpired upload of the same bytes (SHA-256 in the upload's
  meta), kept at least `AI.uploadTtlMs` from then, with nothing checked or counted.
- `src/ai/batches.ts`: `startPageBatch` in the approved order (the reference, the run row, the reference again, the
  preset and body checks, the same covers, the 402 and the cap and the feed fetch, the insert guarded by the run row), run
  in `waitUntil`; C10 (a reference answered with the same covers is tied to that batch for 24 hours,
  `ai-bulk-tie:` rows), C11 (a batch never claimed 2 minutes after it was stored has its queued items' messages sent
  again when a repeat finds it, `AI.bulkUnclaimedResendMs`, `ai-bulk-resend:` rows); `lookPageBatch`; the item message
  `ENQUEUE_FAILED` ends "once this one has finished".
- `src/ai/storage.ts`, `src/ai/compose.ts`, `src/ai/qr.ts`, `src/render/engine.ts`: the display copy, a baseline JPEG
  stored at `{PNG key without .png}-display.jpg` and recorded in the image's meta (`meta.display`), made for every paid
  cover and QR code (also through `/v1`, bulk items and signed covers); a cover's copy is encoded from the same render
  as its PNG (the PNG is byte for byte what it was), a QR code's is sampled to 1024 px and kept only when it still
  decodes to exactly its URL; quality 85, once more at 70 above 300 KB (`AI.displayCopy`). Served at
  `GET /i/ai/{id}-display.jpg` under the PNG's checks, with its own ETag; deleted wherever its PNG is. `preview_url`
  names it only in `POST /api/ai/covers`, `POST /api/ai/qr` and `GET /api/ai/assets`; the `/v1` answers and
  `openapi.yaml` do not change.
- `src/routes/ai.ts`: the session routes pass the reference and the tool page; `GET /api/ai/assets` adds `running`; the
  session `POST /api/ai/batches` takes `request_ref` and answers 202, or 200 with `replayed_by` (`request_ref` or
  `same_covers`); `GET /api/ai/batches?request_ref=` answers `{ batches, running, matched }`, on the session route only.
- `src/routes/dashboard.ts`: `GET /api/me` adds `ai_running` while AI is on (left out when its read fails).
- `src/routes/images.ts`: the display copy's file name and ETag.
- `src/config.ts`: `AI.displayCopy`, `AI.requestRefKeepMs` (24 hours) and `AI.bulkUnclaimedResendMs` (2 minutes), code
  constants. Every price, quota and limit is unchanged.
- `src/routes/auth.ts` and `src/batch/verify-page.ts`: comments only (the `/v/` pages are unchanged: no script).

No migration (nothing under `src/db/migrations` changes; the new records are `tool_usage` rows and JSON meta fields). No
secret and no variable: `wrangler.toml` does not change, and the code reads no new secret or variable. No new binding.
The cron stays `17 * * * *` in every environment. No legal text changes (the terms and the privacy policy are as in
`e32ed0f`), so no "Last updated" date moves. `/docs/ai-images` changes two sentences, which now say "with an API key"
(README.md changelog). The cost alarm's code is unchanged (`src/pdf/alarm.ts`), so section 18's 08:20 UTC rule does not
apply.

**Not tested on real devices yet** (Safari, iOS, Firefox). Safari 15 is checked by
`tests/node/page-scripts-safari15.test.ts`, and the pages in Chromium only.

**Known open items** (README.md changelog for this release): when a `credits_held` answer may come from a request still
running that the page does not look for (a QR code, a bulk batch or an API request holding the credits while the visitor
is on the cover page, for example), the page keeps today's words for it.

Steps (engineer; staging first, Ahmad's OK for step 3):

1. **Preflight**, in a clean checkout of the named commit (a fresh clone, or `git worktree add <dir> <commit>`), in
   `linktocard/`:

   ```sh
   git rev-parse HEAD
   git status --porcelain
   npm ci
   npm run typecheck
   npm test
   npx wrangler deployments list --env production
   ```

   `git rev-parse HEAD` prints the commit named in the final report, in full; `git status --porcelain` prints nothing;
   typecheck and `npm test` pass; the deployments list shows `ce64ab9d-ad4b-4ad5-b705-1c2b9e29e0a2` at 100%. Stop if
   any of them differs.
2. **Staging first**, from the same checkout: `npm run deploy:staging` (free previews on there, so its tool pages print
   "Make a free preview"). Write down the version. Then:
   - `npm run check:deploy -- https://linktocard-staging.names-on-base.workers.dev --checkout <closed|open>`, with the
     checkout state that staging's `GET /api/config` shows (`billing.checkout_open`); it must end with `check:deploy OK`.
   - The header checks of step 4 on staging.
   - Signed in on the test account (credits used: 1 + 1 + 2): one cover and one QR code. The frame shows the display
     copy (`preview_url`, a `-display.jpg` address) and its "Open the image" opens the PNG; the QR code's display copy
     scans from the screen with a phone; the AI images tab shows both thumbnails. A bulk batch of two posts from a CSV,
     then the same start from a second tab: the second answers with the first batch (item 5's line, "A batch you asked
     for earlier, …"), and the AI images tab lists one batch. A cover tap in a second tab, opened before the first tap,
     while the first cover runs: the note "A cover you asked for earlier may still be in progress, so nothing was made
     or charged just now. …", and one credit used for both taps.
3. **Deploy**, with Ahmad's OK: `npm run deploy:production`. It runs `npm run check:golive` (and stops if that fails),
   builds the site with the production flags (`SITE_FEATURES=previews,localpdf,apidocs,whop,linkcards,charts,integrations,pdf,batch,toolkit,email,ai SITE_PDF=on SITE_AI_INDEX=on SITE_WEB_RISK=off SITE_AI_FREE_PREVIEWS=off`)
   and runs `wrangler deploy --env production`. Write down the `Current Version ID` it prints, for README.md ("Status,
   stated plainly", the changelog) and this section.
4. **Checks** (read only, signed out, nothing charged):
   - `npx wrangler deployments list --env production`: the new version at 100%.
   - The production Worker's cron reads `17 * * * *` (dashboard: Workers, `linktocard-production`, Settings, Trigger
     events, or the Cloudflare API's schedules, as in section 19).
   - `NODE_USE_ENV_PROXY=1 npm run check:deploy -- https://linktocard.com --checkout open`; it must end with
     `check:deploy OK (https://linktocard.com)`.
   - `curl -s https://linktocard.com/api/config`: `ai.free_previews` is `false`.
   - `curl -s https://linktocard.com/auth/session` (no cookie): `{"signed_in":false}`.
   - The printed labels: the HTML of `/tools/og-image-generator` has the button "Make the cover (1 credit)" and that of
     `/tools/ai-qr-code-art` "Make the code (1 credit)" (`curl -s`). Signed out, in a browser, they read "Sign in to
     make the cover" and "Sign in to make the code" (`submitLabel` in `ai-cover.js` and `ai-qr.js`).
   - The header's pending state: every page's HTML starts `<html lang="en" data-session="pending">`, with
     `<link rel="preload" href="/auth/session" as="fetch" crossorigin>` and the `session.js` script in `<head>`, and
     `noscript.css` in a `<noscript>`; `/assets/js/session.js` and `/assets/css/noscript.css` answer 200. Signed out, in
     a browser, `data-session` becomes `out` and the header shows "Sign in" and "Start free"; the footer links to
     `/pricing` on every page. At 320 px wide, the home page, `/pricing`, `/docs` and the three AI tool pages do not
     scroll sideways.
   - `GET /i/ai/{64 zeros}-display.jpg`: 404 `not_found` (the route is there, and it serves nothing it should not).
   - The live text: every page of the build (with the 404 page's status 404), the page scripts and stylesheets and the
     footer partial (`/assets/partials/footer`) are byte-identical to the deployed `site/dist`, fetched without a browser
     user agent.
   - The next run at minute 17 logs `pdf budget:` (`npx wrangler tail --env production` around minute 17, or the
     Worker's logs in the dashboard); the 03:17 UTC run also logs `cleanup:` (`src/index.ts` `scheduled()`).
5. **The way back:**

   ```sh
   npx wrangler rollback ce64ab9d-ad4b-4ad5-b705-1c2b9e29e0a2 --env production -m "<why>"
   ```

   It brings back `e32ed0f`'s site and Worker together. No migration, so the rollback is clean. Both versions have
   `17 * * * *` in `wrangler.toml`, so the cron triggers need no change. What it leaves:
   - **Display copies stay in R2**, beside their PNGs, recorded in the images' meta. `e32ed0f` never serves them (its
     `/i/ai/` route reads only `{id}.png`, `.jpg` and `.svg`: 404) and never deletes them: its deletions (Delete in the
     dashboard, the unpaid and expired clean-ups) remove the PNG and the SVG only, so the copy of an image deleted while
     `e32ed0f` runs stays in R2 until its account is deleted (which removes `ai/u/{account}/`), at most about 300 KB
     each. A page that got a `preview_url` from the new version and loads it after the rollback gets that 404: the frame
     says "The image did not load.", and its "Open the image" opens the PNG, which `e32ed0f` serves.
   - **Old pages and new records.** The `tool_usage` rows of this release (`ai-run:`, 5 minutes; `ai-bulk-tie:`, 24
     hours; `ai-bulk-resend:`, 2 minutes) lie outside every range `e32ed0f` reads, and the daily clean-up deletes them
     once expired. Batches started by the bulk page have derived ids (`aib_` and 48 hexadecimal characters), which
     `e32ed0f`'s id check accepts (`aib_[0-9a-z]{1,64}`), and new JSON fields in their preset copy, which it does not
     read. Uploads keep a `sha256` in their meta, which it ignores (a logo picked again is a new upload there). A session
     image made without a page's reference carries a server-made `request_ref`, listed like any other. The bulk page's
     record in visitors' `history.state` (`{ tool: "bulk", ref, at }`) is never read by `e32ed0f`'s bulk page; the cover
     and QR pages' records have the shape `e32ed0f`'s pages read and look up by `request_ref`, as before.
   - **New pages against `e32ed0f`** (a tab opened before the rollback): the bulk page sends `request_ref` with its
     start, which `e32ed0f` refuses with 400 `invalid_request` (`Unknown field "request_ref"`: `assertKnownFields`, the
     first check of `createAiBatch`) before anything is created or charged; on the tap's first send the page shows "This
     request was refused." and "Reload the page and try again." (Part 2 item 8), on a re-send "We could not tell whether
     your batch was created." (item 6), and its looks, answered without `running`, do not count. The cover and QR pages
     get no 409, no `ai_running`, no `running` and no `preview_url`, so they behave as `e32ed0f`'s pages do (their
     `request_ref` is accepted there). Opened again, a page runs `e32ed0f`'s scripts (`/assets/js/*` is revalidated on
     every load, `site/public/_headers`).
   - What the rollback brings back: the bulk page's lost start (section 19, "Known open item"), CHARGING-1 (a second
     paid request from another tab while the first runs), the image frame's silent wait and the header's check after
     the page has loaded.

   Then the checks of step 4 again, with `ce64ab9d` at 100%, except those of this release: `e32ed0f`'s pages have no
   `data-session`, no preload and no `session.js`, and print "Make the cover" and "Make the QR code" (signed out, its
   buttons also read "Sign in to make the cover" and "Sign in to make the code").

## 21. Office files to PDF (in production since 2026-12-12)

**State: in production since 2026-12-12 as version `d3843dde-8888-4c31-b0d6-ec2fec058ea2` (deployed at 10:14 UTC
with `npm run deploy:production` from a clean checkout of `a259a52`, tree identical to `b3b9858`; the owner: "Approved
for production, Office ON"). That deploy created the class `OfficeConverter` and the container
`linktocard-officeconverter-production`, so production can no longer roll back to `ebe42ca6-854b-4990-ac98-7e4bca58edf0`
(the last version without the container) or any older version. Checked the same day: `check:deploy --checkout open
--office on` (40 OK), cron `17 * * * *` unchanged, one `.docx` and one `.xlsx` converted on a Pro account (1 credit
each, charged once) and one fake `.docx` refused (422, not charged). Production then took the home tiles change as
`bfb62c43-51db-4453-83e9-1f9bab6eeef6` from `b2d1c09` (same class and container, "no changes"; staging
`25e6e0cf-534c-4bfc-ac71-55ff4506f042`), then the Roblox pants tile as `af044845-434d-428d-bdf9-8329beab335d` from
`338537e` (staging `2ea282f9-87fe-4a42-8aac-19f01aa992b8`); a rollback can still reach `d3843dde`. History: built on branch `office-pdf` (from `aad1858`, with production's `bc10ce3` merged in); on
staging since 2026-12-10 as version `c223760d-d7ff-4ea5-ac44-bb7c2cd91531` from `a27bde2` (branch `round2-office`, which
merges `roblox-clothing` and `office-pdf`). That deploy created the class `OfficeConverter` and the container
`linktocard-officeconverter-staging`, so staging can no longer roll back to `b6f53856` or older. Staging then ran version
`7c6ed9c8-eaae-4e84-94c9-3ace0d30e18f` (100%, deployed 2026-12-10 at 23:25 UTC from commit `0b444f6`, branch
`round2-fixes`: `r2fix-clothing` and `r2fix-office` merged into `8b456d6`, the owner's decisions of 2026-12-10, D1 to D5
for this feature), then version `0f89635d-dcce-4b24-aa3c-774fbac9dcc9` (100%, deployed 2026-12-10 at 23:41 UTC from
commit `4f7ded1`, the same code with the last D6 sentences on /docs and /docs/ai-images), each built with
`deploy:production`'s `SITE_*` variables plus `office` and deployed with
`wrangler deploy --env staging`; it keeps the class, the `OFFICE` binding and the container ("no changes" to the
container application). Checked on `7c6ed9c8` the same day with the staging test account: one `.docx` (1 page) and one `.xlsx`
whose wide sheet has its own fit-to-width page setup (2 pages, all 18 columns of the wide sheet on one page), each
answered 200 with `X-Ltc-Credits-Used: 1` and charged 1 credit once.** Owner-approved scope (round 3, 2026-12-10): Word, Excel and PowerPoint files
(`.docx`, `.xlsx`, `.pptx`) converted to PDF by LibreOffice in Gotenberg on a Cloudflare Container; 1 credit per file
from any plan's monthly images, the Free plan's included, or from a top-up, charged once and only after a successful
conversion; 25 MB per file and 100 pages per PDF (counted in the PDF; over 100 is refused and not charged); the PDF is
answered directly and nothing is stored. The numbers are `OFFICE` in `src/config.ts`. Every new visible sentence of the
feature (its three pages, its server messages, the Terms paragraph, the privacy rows, the counting rule) was approved by
the owner on 2026-12-10, and so was the daily cap of 20 uncharged files; the pages' lead, the sign-in line and the
daily-count lines were then reworded in the owner's words (D3 and D4 of that day). The owner approved production on
2026-12-12.

What it adds:

- `POST /api/office/convert?type=docx|xlsx|pptx` (session cookie, same origin; `src/routes/office.ts`,
  `src/office/service.ts`), the pages `/tools/word-to-pdf`, `/tools/excel-to-pdf` and `/tools/powerpoint-to-pdf` with
  one page script (`site/public/assets/js/office-pdf.js`), home page tiles (one "Office to PDF" tile at the ship; one per
  page, "Word to PDF", "Excel to PDF" and "PowerPoint to PDF", since the owner's report of 2026-12-12), a Terms
  paragraph (section 6), two privacy
  rows and a counting rule (`/pricing`, `/docs/limits`), all inside `feature:office` blocks.
- **New in `wrangler.toml`, for staging (and, since the commit of 2026-12-12, for production):** the variable `OFFICE_ENABLED`, the Durable Object binding `OFFICE`, the
  Durable Object class `OfficeConverter` (declared with `[env.staging.exports.OfficeConverter]`, SQLite storage, no
  `[[migrations]]` entry; the class stores nothing), and the container `[[env.staging.containers]]` (wrangler names it
  `linktocard-officeconverter-staging`): image `docker.io/gotenberg/gotenberg:9.13.0-libreoffice` (Gotenberg's
  LibreOffice-only image: no Chromium), instance type `standard-1`, at most 3 instances (`OFFICE.instances`). Cloudflare
  pulls the image from Docker Hub at deploy time; no Docker is needed on the machine that deploys. The image already has
  the metric-compatible fonts Carlito, Caladea and Liberation (Gotenberg's `build/Dockerfile` of v9.13.0 installs
  `fonts-crosextra-carlito`, `fonts-crosextra-caladea`, `fonts-liberation` and `fonts-liberation2`). The Worker starts
  each container without internet access and passes Gotenberg's settings as environment variables
  (`GOTENBERG_ENV` in `src/office/container.ts`); a container sleeps after 3 minutes without a request
  (`OFFICE.sleepAfterMs`). No secret, no migration, no new cron.
- **Production gets the same, in the code since 2026-12-12** ("Approved for production, Office ON", the owner): step 2
  below is done in `wrangler.toml` and `package.json`. `[env.production.vars]` sets `OFFICE_ENABLED = "true"`;
  `[[env.production.containers]]` (the same image, instance type `standard-1` and at most 3 instances),
  `[[env.production.durable_objects.bindings]]` (`OFFICE`) and `[env.production.exports.OfficeConverter]` are staging's
  three tables with production's names (no `[[migrations]]` entry); and `deploy:production` builds the site feature
  `office`, as `deploy:staging` does. `tests/node/office-site.test.ts` checks all of it, and
  `wrangler deploy --dry-run --env production` lists `env.OFFICE (OfficeConverter)` as a Durable Object and the
  container. Staging keeps its own tables unchanged.
- The Cloudflare API token needs **Account / Containers (Edit)** to deploy the container. Checked with a read call on
  2026-12-10: `wrangler containers list` answered "No containers found." and
  `GET /accounts/{account}/containers/applications` answered HTTP 200 with an empty list.

**Why the container stays out of production for now (the way back).** The way back of the releases in sections 13 to
20 is a `wrangler rollback` to an earlier Worker version. Once a version that declares a Durable Object class (a container's class is
one) is deployed, Cloudflare refuses a rollback to a version from before that class. Deploying the container to
production would therefore end the rollback way back to every version before it, including the version production runs
today. Staging carries the class now; after staging's first deploy with it, staging too cannot be rolled back to a
version from before it.

**Every staging deploy once staging has the class.** `office-pdf` and `roblox-clothing` (round 2) do not contain each
other, and round 2 goes to staging first. Staging therefore gets the converter from one integration branch that merges
`roblox-clothing` and `office-pdf`, with `npm run typecheck` and `npm test` run on that merge; deploying `office-pdf` as
it is would replace round 2's clothing maker on staging. After staging's first deploy with the class, every staging
deploy must come from a commit that keeps `[env.staging.exports.OfficeConverter]`, the `OFFICE` binding
(`[[env.staging.durable_objects.bindings]]`), `[[env.staging.containers]]` and the class's export in `src/index.ts`, or
from a commit that sets `state = "deleted"` under `[env.staging.exports.OfficeConverter]` and removes the binding and
the container (afterwards, `wrangler containers list` shows whether the container is still there). Cloudflare normally
refuses an upload that leaves out the class of a live Durable Object namespace ("New version of script does not export
class ... [code: 10061]"); not tried on this account. This includes a redeploy of `roblox-clothing` for a fix (merge the
fix into the integration branch and deploy that) and a production-mode check on staging (the site built with
`deploy:production`'s `SITE_*` variables, deployed with `--env staging`): run it from a commit that has the class, not
from a checkout of a production commit without it.

**How production would get it later** (only with the owner's OK of the feature and of its wording):

1. Note production's current version id: it is the last version before the class, and no rollback reaches it or any
   older version afterwards.
2. Copy the three staging tables (`[[env.staging.containers]]`, the `OFFICE` binding and
   `[env.staging.exports.OfficeConverter]`) to `env.production` with `env.production` in their names; set
   `OFFICE_ENABLED = "true"` in `[env.production.vars]`; add `office` to `SITE_FEATURES` in `deploy:production`; set
   `updated.office` in `site/content/terms.md` and `privacy.md` to the deploy day; update `PRODUCTION_SWITCHES` and
   `STAGING_ONLY_*` in `tests/node/helpers/production-switches.ts`.
3. `npm test`, `npm run typecheck`, `wrangler deploy --dry-run --env production` (it must list the `OFFICE` Durable
   Object and the container), staging first, then `npm run deploy:production` from a clean checkout of that commit.
4. Check: `NODE_USE_ENV_PROXY=1 npm run check:deploy -- https://linktocard.com --checkout open --office on` must end
   with `check:deploy OK (https://linktocard.com)` (without `--office on` it only prints the switch and passes with
   Office off); the deploy's output must still list the cron (`schedule: 17 * * * *`), which check:deploy cannot see.
   Then one `.docx`, one `.xlsx` and one `.pptx` converted on production, each charged once (dashboard usage), and
   one refused file (not a ZIP file) charged nothing.

**The way back once it is in production: the off switch and a redeploy, not a rollback.**

- **Off:** set `OFFICE_ENABLED = "false"` in `[env.production.vars]`, take `office` out of `SITE_FEATURES` in
  `deploy:production`, keep the container, the binding and the class declaration as they are, and run
  `npm run deploy:production`. `POST /api/office/convert` then answers 503 `not_configured` before any container call
  and the three pages, the tile and the feature's text are no longer published. A new version that keeps the class is
  accepted where a rollback is not.
- **A broken release:** fix it forward and deploy again, keeping the class; `wrangler rollback` can still reach the
  versions deployed after the class.
- **Removing the converter for good:** a later deploy deletes the class (`state = "deleted"` under its `exports`
  entry) and removes the binding and the container. The class keeps no data, so nothing is lost.

On staging the same holds: to switch it off there, set `OFFICE_ENABLED = "false"` in `[env.staging.vars]`, take
`office` out of `deploy:staging` and run `npm run deploy:staging`.

## 22. Email signature tool (in production since 2026-12-18)

**State: live in production since 2026-12-18: Worker version `c6ad2286-6bd4-45fd-99ce-5bb5d278c6cc`, created at
16:17:40 UTC, deployed with `npm run deploy:production` from a clean git worktree at commit `22d05f6` (after
`npm ci --prefer-offline`), which staging ran first (version `ec1b8747-edeb-4e34-afb2-47b789946203`, deployed at
16:13:51 UTC from the same commit); the container reported no changes and the cron stayed `17 * * * *`. Steps 1 to 3,
5 and 6 done, step 4 left unchanged, the checks as expected ("Done on 2026-12-18" after step 6; README.md changelog,
2026-12-18 "The email signature tool live in production"). The version before it, the one a `wrangler rollback`
reaches, is `af044845-434d-428d-bdf9-8329beab335d` (2026-12-12 12:08:57 UTC); it is from before the tool and serves
neither the `/i/s3/` icons nor the flag files, so a rollback to it would take them offline, and from now on the icons
and flags must stay online ("The way back", below).** Before that: going to production. On 2026-12-18 at 12:54 UTC,
after looking at the tool on staging (version `d7e595e0`), the owner wrote: "Everything looks ok, deploy it". Before
that, the owner's main chat had told the owner it would take the defaults of round 6's decisions except decision 5
(Dropbox addresses that are not share links are refused: done at release, `reports/email-signature-tool/spec-round6.md`
2.13, W-B97) and keep the grey `#666666` (decision 8 below, the default). The lead reads the owner's words as approval
of the wording on the staging tool page: the approval page's steps 2, 17 and 18 (the 36 sentences of step 2, round 6's
sentences and round 6's decisions), which the owner did not tick on the page itself. They do not cover step 19, W-X1
and W-X2, which the owner has not seen on any page: they stay NOT APPROVED and out of the Terms and the Privacy Policy
(step 3 below). `deploy:production` builds the tool and `SIGNATURE_ICONS_ENABLED` is `"true"` in production since the
release commit on branch `signature-1216` (steps 1 and 2 below). **Not done before production:** the owner's own tests
in Gmail, Outlook, Apple Mail and on an iPhone (on 2026-12-17 the owner had said production waits for them; the go-ahead
came without them), and the owner's test of Google Drive and Dropbox share links (check 18), so none of the manual
checks below has passed: the four `SIGNATURE` lists stay as they are (step 4 below), every mail app but Thunderbird
keeps the general install steps (decision 7) and the careful wording ("we have not confirmed", "some mail apps":
W-B62, W-M12), and Gmail's limit ("is reported to", W-M40) and the other sentences marked VERIFY AT SOURCE go live as
worded (decisions 6 and 12, although decision 12 had them wait for those tests). The
grey `#666666` goes live without the dark-mode test (decision 8, check 14), and the clean-up without the Outlook test
that decision 9 asked for before production (check 8; W-S32 says the result is untested). LinkedIn's clear space is
applied as found by search, not confirmed on LinkedIn's brand page ("Round 3: LinkedIn's logo", below). W-B97, the one
sentence added at release, was not shown to the owner. Built on branch
`signature-1216` (2026-12-16; spec `reports/email-signature-tool/spec.md` at the repository root; proposal
`docs/proposals/2026-12-email-signature-tool.md`; README changelog, 2026-12-16 "The email signature tool", with the
recorded browser run, 2026-12-18 "The email signature tool in production", and 2026-12-18 "The email signature tool
live in production"). Approved before: round 5's four changed
sentences and seven retirements (2026-12-17), and on 2026-12-18 the steps 1 and 3 to 16 of the owner's approval page
(next paragraph). Still NOT APPROVED: W-X1 and W-X2, W-G1 to W-G11 (not shown while no mail app is verified) and W-V1
to W-V6 (not built) (`reports/email-signature-tool/wording.md`, top, "Approval page, 2026-12-18" and "Production
release, 2026-12-18").

**After the release commit, the same day: the featured tool and the "Made with Link To Card" line** (branch
`signature-1216`, not deployed by that commit; `reports/email-signature-tool/spec-round6.md` 2.14; README changelog,
2026-12-18 "The featured tool and the "Made with Link To Card" line"). The owner wrote, verbatim, "Make the signature
the featured tool" and, to the proposal of a small default-on line, "Ok add it as you said". The production build
(`deploy:production`'s SITE_* values, 65 pages) now shows the email signature maker in the home page's "Featured" column
(`featuredTool` in `site/site.config.json`; the rest of the home page is unchanged; a build without the tool, such as
the plain build, shows `card-builder` with a note), and every signature the tool builds ends with a small grey "Made with
Link To Card" line that links to `https://linktocard.com/`, on by default and left out when the visitor unticks the box
W-B98 (both copy buttons, the .htm file and the plain text follow it; SHRINK adds no line, W-A7b). W-A7, W-A7b and W-F11
say so now; W-A7, W-A7b, W-F11 and W-B98, and W-B99's plain-text form and address, were not shown to the owner before
release (`reports/email-signature-tool/wording.md`, "Release, 2026-12-18: the featured tool and the "Made with Link To
Card" line"). While the line is on, a signature narrower than it (115 px at Arial) becomes 115 px wide; wider ones keep
their width (open for the owner; `reports/email-signature-tool/spec-round6.md` 2.14). No route, variable, binding,
secret, migration or Content-Security-Policy change. Live in production since 2026-12-18 with the release
(`c6ad2286`, from `22d05f6`; staging `ec1b8747` first): in Chromium on staging and on production, at 1280 and 390 px,
the line is on by default, unticking the box removes it from the code and the plain text (the meter: 1,975 to 1,551
characters for the example), ticking it again gives byte-identical output, and the preview shows the line ("Done on
2026-12-18", below).

**The owner's approvals and decisions of 2026-12-18 (the approval page).** Between 04:19 and 04:26 UTC the owner
approved, with no change asked, every item of steps 1 and 3 to 16 of their approval page (built from staging
`c41d9d20`, before round 6): 343 sentences of `wording.md` at the text the page showed (seven of them, W-B61, W-B62,
W-B62b, W-G13, W-D3 item 1, W-D5 and W-D8, only in the text round 6 then replaced), the lines with no id, and the
twelve decisions with a default, approved as defaults. Not approved: step 2, and round 6 (steps 17 and 18, added
later). The decisions, with the proposal's number (`docs/proposals/2026-12-email-signature-tool.md` section 6) and
what each leaves to do:

| Page decision | What the owner approved | Proposal | Follow-up |
|---|---|---|---|
| 1 | The tile last in "PDF & documents", with the envelope picture of the Email images tile | 2, 3 | none |
| 2 | "Days per year you send email" starts at 230, labelled an assumption; "Emails per day" starts empty | 6 | none |
| 3 | Thunderbird only: the option to put the picture inside the signature's code | 7 | none |
| 4 | The Terms and Privacy drafts W-X1 and W-X2 are redrafted and sent to the owner before production | 9 | Redrafted on 2026-12-18 (`wording.md`, "W-X1 and W-X2, round 6 redraft"), NOT APPROVED: the owner has not seen them on any page, and the production release of 2026-12-18 goes without them; send them to the owner; step 3 below applies them once approved |
| 5 | No lines about the tool in the footer or on the pricing page | 10 | none |
| 6 | Gmail's 10,000 characters stays worded "is reported to" (W-M40) | 11 | Stays so until check 1 is done at Google's help page; the "once verified" wording is then sent to the owner |
| 7 | Every mail app but Thunderbird shows the general steps until the owner's test confirms its menus | 12 | W-G1 to W-G11 are sent to the owner after those tests (checks 2, 5, 9, 10, 11) |
| 8 | Default text colour grey `#666666` | 16 | Decided after the owner's dark-mode test (check 14); `#333333` is the other choice. Not done before the production release of 2026-12-18 (the go-ahead came without the owner's tests): `#666666` is kept, as the owner's main chat had told the owner; check 14 can still change it |
| 9 | The clean-up always removes Outlook's own picture instructions, and the page says so (W-S32) | 17 | The owner's Outlook test checks the clean-up before production (check 8). Not done before the production release of 2026-12-18 (the go-ahead came without the owner's tests): the clean-up goes live as built, W-S32 says the result is not tested in Outlook for Windows (classic), and check 8 remains to do |
| 10 | "I add it in my mail app" is the default way to add a picture | 18 | Per mail app after the tests: one whose picture check fails offers only "It is on a website" (checks 2, 5, 6, 9, 10, 11) |
| 11 | Shrink ships with the clean-up and seven optional steps; five more wait | 19 | none |
| 12 | Sentences marked VERIFY AT SOURCE go live as worded | (spec 11.1, risk 2) | They go live after the owner's mail tests have checked what they can; the marks stay in `wording.md` until each fact is checked at its source. Not done before the production release of 2026-12-18 (the go-ahead came without the owner's tests): the sentences go live as worded, their marks kept |

**The release on staging since 2026-12-18 16:13:51 UTC:** version `ec1b8747-edeb-4e34-afb2-47b789946203`, from
`22d05f6`, the commit production then got (16:17:40 UTC); its checks are in "Done on 2026-12-18", below.

**Round 6 on staging from 2026-12-18 about 08:39 UTC:** version `d7e595e0-8786-4838-ad47-ef31503acca1`, built from
`8d20761` with deploy:production's SITE_* values plus `signature` (65 pages), `SIGNATURE_ICONS_ENABLED` "true" on
staging. It holds the two round 6 fixes (no doubled comma in the address and role lines; the meter's width is the
signature's natural width, spec-round6.md section 1) and the picture links (Google Drive and Dropbox share links become
picture addresses in the browser, OneDrive, SharePoint, Google Photos, iCloud Drive, Box and folder links are refused,
section 2). Every new sentence is a NOT APPROVED draft (wording.md, "Round 6"). The page and all 11 signature scripts
served by staging are byte-identical to that build. 16 sampled `/i/s3/` icons answer 200 with
`public, max-age=31536000, immutable` and match their pinned sha256; size 15, X at 41, a white Threads, LinkedIn's
`li` at 15 and the `/i/s1/` address answer 404 with `no-store`. A Chromium run against staging (1280 and 390 px, the
picture "on a website") with a Drive link, a Dropbox link, a OneDrive link, a Drive folder link and an ordinary address
(all made-up) showed the note with the converted address and a check link (`target=_blank`, `rel=noopener noreferrer`)
for Drive and Dropbox, the refusal as the field error with the copy buttons off for OneDrive and the folder, the
ordinary address unchanged, and the converted address in the downloaded .htm; the page made no request to any host
but staging, with no console error and no policy violation, and nothing overflowed. The owner's kind of signature
measured 614 px (three address lines) and 701 px (two lines) on the meter, where round 5 showed 458. The Drive address
form (`lh3.googleusercontent.com/d/ID`) is not yet tested with a real shared file or in a mail app (spec-round6.md 2.7,
check 18). The staging container reported no changes; the cron stayed `17 * * * *`.

**Round 5 on staging from 2026-12-17 about 22:40 UTC:** version `c41d9d20-0684-4e30-a4b1-ac441355c610`, built from
`8c3779a` with deploy:production's SITE_* values plus `signature` (65 pages), `SIGNATURE_ICONS_ENABLED` "true" on
staging. Page, home page and the changed signature scripts and licence file served by staging are byte-identical to
that build. 16 sampled `/i/s3/` icons, among them nine new ones (LinkedIn's blue square at 16 and 20 px, black at 16,
white at 18; Instagram pink at 16 and 29, black at 16, white at 22, blue at 28), answer 200 with
`public, max-age=31536000, immutable` and match their pinned sha256; size 15, Instagram and X at 41, LinkedIn in another colour, a white Threads,
`linkedin-2867b2-22` and the `/i/s1/` and `/i/s2/` addresses answer 404 with `no-store`. A Chromium run against
staging (logo sizes 16, 24 and 36, light and dark, desktop 1280 and iPhone 13, the five layouts, white X and GitHub)
saw no request to another host, no policy violation, no console error, no failed picture and no minimum choice on the
page; every logo was at the slider's size, LinkedIn's and Instagram's included; all 264 pictures are exactly 2x their
size. The staging container reported no changes; the cron stayed `17 * * * *`.

**Round 4 on staging from 2026-12-17 about 20:35 UTC:** version `a5eb91a1-9888-4c18-a5a1-40e92661a2ec`, built from
`bf88295` with deploy:production's SITE_* values plus `signature` (65 pages), `SIGNATURE_ICONS_ENABLED` "true" on
staging. Page, home page and the changed signature scripts and licence file served by staging are byte-identical to
that build. 14 sampled `/i/s3/` icons (LinkedIn's square at 21 and 40 px, its black and white versions, Facebook,
Pinterest, white X and GitHub, size 16) answer 200 with `public, max-age=31536000, immutable` and match their pinned
sha256; `li-2867b2-20`, `instagram-ff0069-29`, `linkedin-2867b2-22`, LinkedIn in another colour, a white Threads, sizes
41 and 42, and every `/i/s1/` and `/i/s2/` address answer 404 with `no-store`. A Chromium run against staging (logo
sizes 16, 24 and 36, light and dark, desktop 1280 and iPhone 13, the five layouts, white X and GitHub) saw no request
to another host, no policy violation, no console error and no failed picture; all 251 pictures are exactly 2x their
size. The staging container reported no changes; the cron stayed `17 * * * *`.

**Round 3 on staging from 2026-12-17 about 15:25 UTC:** version `629feac8-cf49-404a-834b-229c544c9e5a`, built from
`5e55d86` with deploy:production's SITE_* values plus `signature` (65 pages), `SIGNATURE_ICONS_ENABLED` "true" on
staging. Page, home page and the changed signature scripts served by staging are byte-identical to that build. New
sizes and LinkedIn's files answer 200 (`linkedin-2867b2-22`, `linkedinblack-000000-30`, `linkedinwhite-ffffff-36`,
`x-000000-16`, `instagram-ff0069-30`, `x-000000-42`) with `public, max-age=31536000, immutable`; below a network's
minimum (`linkedin-2867b2-21`, `instagram-ff0069-29`), LinkedIn in another colour, a white Threads and size 41 answer
404. 31 sampled icons, round 2 ones included, match their pinned sha256. For about a minute after the deploy some
requests for new sizes still got the old version's 404 (not cached: `no-store`). A Chromium run against staging (logo
sizes 20 and 40, dark background, iPhone 13) saw no request to another host, no policy violation, no console error and
no failed picture (90 icon and 9 flag requests). The staging container reported no changes; the cron stayed
`17 * * * *`.

**Round 2 on staging since 2026-12-17 01:35 UTC:** version `1388e0b8-bf08-4616-a2a8-cadd7af354ed`, built from `f16c500`
with deploy:production's SITE_* values plus `signature` (65 pages, 504 flag files), `SIGNATURE_ICONS_ENABLED` "true" on
staging. Page and home page served by staging are byte-identical to that build; `/i/s1/x-000000-36.png` answers 200
image/png with `public, max-age=31536000, immutable`; a Facebook logo in a non-brand colour and a five-digit colour
answer 404. A Chromium run against staging saw no request to another host, no policy violation and no console error.
The staging container reported no changes; the cron stayed `17 * * * *`.

**On staging since 2026-12-16 19:00 UTC:** version `bc6a48c0-30c3-489f-9d50-f74d2ca4f7e3`, built from `1db15d1` with
deploy:production's SITE_* values plus `signature` (65 pages), deployed with
`npx wrangler deploy --env staging --var TURNSTILE_SITE_KEY:`. The tool page and the home page served by staging are
byte-identical to that build; the staging container reported no changes; the cron stayed `17 * * * *`. A Chromium run
against staging (example signature, then a Word-style signature in SHRINK, at 1280 px and on an iPhone 13 profile) saw
no request to another host, no policy violation and no console error.

What it adds:

- One page, `/tools/email-signature-generator` (`site/pages/tools/email-signature-generator.html`), with its stylesheet
  `assets/css/signature.css`, ten page scripts `assets/js/signature*.js` and two browser bundles,
  `assets/js/vendor/signature-html.js` and `assets/js/vendor/signature-png.js` (`npm run build:browser` writes them
  from `site/src-browser/signature-html.ts` and `signature-png.ts`; they are git-ignored, so every build runs it, as
  `npm run build:site` does); the tile "Email signature maker" (last in PDF & documents; since 2026-12-18 also in the
  home page's "Featured" column, `featuredTool` in `site/site.config.json`), its block on `/tools` and its sitemap
  entry. All of it is published only by the site feature `signature`.
- The tool's limits, size guide and the four per-mail-app lists: `SIGNATURE` in `src/config.ts`, printed into the page
  by `scripts/signature-site-tokens.ts`.
- **Version 1 had nothing on the Worker side:** no route, binding, variable, secret, migration, cron, Durable Object or
  container, no change to `wrangler.toml` and none to the Content-Security-Policy. What a visitor types, pastes or
  picks stays in the browser; the server only sees that the page and its files were fetched. `@pdf-lib/upng` 1.0.1 is
  declared as a development dependency (already installed through `pdf-lib`). Round 2 adds one route and one variable
  (next paragraph); still no binding, secret, migration, cron, Durable Object, container or Content-Security-Policy
  change.

**Round 2: the icon route, the flag files, and what must never change** (branch `signature-1216`;
`reports/email-signature-tool/spec-round2.md` 1.1; README "What it does", "Email signature icons"):

- `GET|HEAD /i/s3/{glyph}-{rrggbb}-{px}.png` (`/i/s1/` until round 4, `/i/s2/` in round 4 before polish 3, never
  served; `src/signature/route.ts`, registered in `src/routes/images.ts` before `/i/{userId}/{file}`) draws a contact
  icon or a network logo in the requested colour, at 2x of a CSS size, from the recipes bundled in
  `src/signature/icon-data.ts`. Glyph, colour and size are checked
  against `src/signature/icon-catalog.ts` and `SIGNATURE` in `src/config.ts` (a logo only in its brand colour or a
  colour its brand rules allow); anything else answers like any unknown image. `Cache-Control: public, max-age=31536000,
  immutable` and `caches.default`; no `console` output, no rate limit, no D1, R2 or KV access.
- Its switch is `SIGNATURE_ICONS_ENABLED`: `"true"` in `[vars]` and `[env.staging.vars]`, and in
  `[env.production.vars]` since the release of 2026-12-18 (`"false"` there before; `PRODUCTION_SWITCHES` in
  `tests/node/helpers/production-switches.ts` pins it). Off, the route calls `next()`, so an icon URL gets exactly the
  404 of any unknown `/i/` image and names nothing.
- The flags are static files of the site feature `signature`, `/assets/signature-flags/v1/{cc}-{16|20}.png` (504
  files), with their own `_headers` rule (`public, max-age=31536000, immutable`, inside `# feature:signature`
  markers); the licences of icons and flags are served as `/assets/signature-licences.txt`.
- **Icons, logos and flags come with the page.** The page has no mode without them: it always offers the icon, logo
  and flag choices, and the flags are files of the same site feature. So publishing the page in production means
  `SIGNATURE_ICONS_ENABLED = "true"` there from then on (`tests/node/production-site.test.ts` fails a build that
  publishes `signature` with the switch off, because every `/i/s3/` address in a copied signature would then be a
  broken picture). A production page without them would first need a build change that removes those choices; there
  is none today. **Once a signature made in production exists** (it points at
  `https://linktocard.com/i/s3/...` and `/assets/signature-flags/v1/...`), `SIGNATURE_ICONS_ENABLED` stays `"true"` in
  production for ever, and the feature's flag files stay published for ever: sent emails cannot be changed, and
  readers' mail apps load those addresses when a message is opened (Gmail through its image proxy, which may keep a
  copy).
- **`s3` and `v1` never change.** What a URL under `/i/s3/` or `/assets/signature-flags/v1/` returns never changes and
  is never removed: `tests/node/fixtures/signature/icons-s3-sha256.json` and `flags-v1-sha256.json` pin every byte,
  and `tests/signature-icons-route.test.ts` pins some of them through the route. New glyphs or flags may be added; a
  redraw, a different rasteriser output or a new colour rule for an existing glyph goes to `s4` or `v2`, never into
  `s3` or `v1`. A test that fails on those pins is never "fixed" by updating the pin. (`s1` was replaced by `s2`, and
  `s2` by `s3`, before production, in round 4, below; nothing of either was ever in production, and `s2` was never
  served at all.)
- **Staging signatures break when staging changes.** A signature copied on staging points at the staging host; it
  stops showing its icons and flags when staging is redeployed without them or taken down. That is acceptable for
  testing only; nobody should send real mail with a staging signature.
- **After each deploy that carries the route** (staging, and production since 2026-12-18), check one icon and one
  flag with curl:
  `curl -sI https://<host>/i/s3/phone-0f766e-16.png` (200, `content-type: image/png`, `cache-control: public,
  max-age=31536000, immutable`, an `etag` of `"s3-phone-0f766e-16"`) and
  `curl -sI https://<host>/assets/signature-flags/v1/lb-16.png` (200, `image/png`, the same cache rule). In production
  before the release of 2026-12-18, while the switch was `"false"`, the icon answered 404 like any unknown image, and
  the flag answered 404 while the feature was not in `SITE_FEATURES`.
- **Round 3: LinkedIn's logo and its switch** (`reports/email-signature-tool/spec-round3.md` 1.1). While
  `SIGNATURE.linkedinLogo` in `src/config.ts` is `true` (since 2026-12-17), LinkedIn is a logo drawn from LinkedIn's
  own files in `scripts/signature-icons/linkedin/` (`LI-In-Bug.png`, `InBug-Black.png`, `InBug-White.png`: the owner's
  download from LinkedIn's brand kit after accepting LinkedIn's brand terms, not covered by the repository's licence,
  see `NOTICE` there; the generator stops if their sha256 changes). Round 3 served the whole files as
  `/i/s1/linkedin-2867b2-{px}.png`, `linkedinblack-000000-{px}.png` and `linkedinwhite-ffffff-{px}.png`; since round 4
  (next item) they are `/i/s3/li-2867b2-{px}.png`, `liblack-000000-{px}.png` and `liwhite-ffffff-{px}.png`. Set to
  `false`, LinkedIn is a word again and those URLs answer 404 like any unknown image, so **once production signatures
  use the logo it stays `true`**. Before production, someone should open LinkedIn's brand page and confirm the clear
  space (2x the i-stroke, official via search) that the code applies (`scripts/signature-icons/SOURCES.md`, LinkedIn;
  not recorded as done before the production release of 2026-12-18, so still to do);
  LinkedIn's minimum size (21 px on the [in] box) is not applied since round 5 (below).
- **Round 4: the icon set `s2` and LinkedIn's [in] square** (`reports/email-signature-tool/spec-round4.md` 1.1, 1.5).
  `s2` replaced `s1` before production: the audit found a halo in `s1`, a pale rim on Facebook, Pinterest and Telegram
  on dark backgrounds (`#121212`), where the two-tone rim mixed the brand colour with white. `s2` draws that rim in the
  logo's own colour, fits our link icon to its square, and serves logos at 16 to 40 px only (no 42). `/i/s1/` is no
  longer registered and answers 404 like any unknown image; staging signatures made before round 4 lose their icons
  (staging only). LinkedIn is `li`, `liblack` and `liwhite` (`/i/s3/li-2867b2-{px}.png`, `liblack-000000-{px}.png`,
  `liwhite-ffffff-{px}.png`) at 21 to 40 px (16 to 40 since round 5, below), square like every logo, with clear space
  0.3 of its height (`logoNetworkClearRatio.linkedin`). The generator uses only the [in] square of each file: the
  registered-trademark sign is cropped off at the owner's decision of 2026-12-17, because it cannot be read at
  signature sizes; nothing else is changed, and the three files stay byte-identical. LinkedIn's guidelines (via
  search) let the logo go without the sign when it would not be legible, but no LinkedIn text found says whether the
  provided file may be cropped: that question to LinkedIn (its trademark address:
  `reports/email-signature-tool/spec-round4.md` 7.1) is open.
  **Polish 3: the set `s3`.** `s3` replaced `s2` before
  `s2` was ever served (round 4 had not been deployed): where the white mark of a two-tone logo meets the disc's edge
  (Facebook's stem, Pinterest's "P"), `s2` stopped it one device pixel short with a nub of white in the middle, visible
  on dark backgrounds; `s3` follows the disc's arc there. Only those 75 renders differ (Facebook, Pinterest red and
  black, every size); everything else is drawn as in `s2`. `/i/s2/` is not registered and answers 404 like any unknown
  image. Every `s3` URL is pinned in `tests/node/fixtures/signature/icons-s3-sha256.json` (560 renders; 631 since
  round 5).
- **Round 5: no logo minimums** (`reports/email-signature-tool/spec-round5.md`). At the owner's decision of 2026-12-17
  every logo of a signature, LinkedIn's and Instagram's included, is drawn at the logo slider's value, 16 to 40 px;
  nothing raises the logo row and nothing turns a logo into a word because of its size. This does not follow
  Instagram's guideline (never smaller than 29 px) or LinkedIn's (21 px on screen, measured on the [in]), both found
  via search (`scripts/signature-icons/SOURCES.md`); the page no longer says that the logos follow the networks'
  smallest sizes, and, at the owner's decision of 2026-12-17, no sentence says that they do not. The owner approved
  round 5's wording on 2026-12-17 (W-D3 item 5, W-F7, W-I71 and W-I96, and the seven retirements). The set stays `s3`: 71 renders were added (Instagram at 16 to 29 px in `ff0069`, `000000`, `ffffff`
  and `2563eb`: 56; `li-2867b2`, `liblack-000000` and `liwhite-ffffff` at 16 to 20 px: 15) and no existing render
  changed: `tests/node/fixtures/signature/icons-s3-sha256.json` is round 4's file plus these 71 keys (631 renders).
  Those URLs answered 404 with `no-store` before round 5 and answer 200 from its deploy on. The Worker bundle grows by
  17.05 KiB, 9,676.63 to 9,693.68 KiB (`wrangler deploy --dry-run`, "Total Upload"; `index.js` 5,150,003 to 5,167,464
  bytes). Compressed, `index.js` grows by 8.89 KiB, 1,431.67 to 1,440.56 KiB (`gzip -9 -n`, GNU gzip 1.12, on the
  `--outdir` files of `2b74d79` and `a9d520d`). Wrangler's own gzip total is not used here: dry runs of a byte-identical
  `index.js` printed totals from 3,562.76 to 3,574.74 KiB.

**How staging gets it.** `deploy:staging` has built `signature` since the scaffold (`87e902d`). Run
`npm run deploy:staging` from a clean checkout of the reviewed commit, after `npm run typecheck` and `npm test` there.
Then check on staging: `/tools/email-signature-generator` answers 200, the tile is on the home page (in its column and
in "Featured"), a signature built there ends with the "Made with Link To Card" line, both bundles answer 200, the icon and flag curl checks above pass, and the page works with the browser console open (no policy message).
Then do the manual checks below on staging.

**How production gets it** (the owner's OK of 2026-12-18; the model is commit `4446539`, which turned Office on). Steps
1 to 4 are done on branch `signature-1216` (the release commit, after `d476641`, decision 5); steps 5 and 6 are the
lead's, done on 2026-12-18 ("Done on 2026-12-18", after step 6):

1. **Done.** Add `signature` to `SITE_FEATURES` of `deploy:production` in `package.json`; the rest of the script is unchanged.
   In the same commit set `SIGNATURE_ICONS_ENABLED = "true"` in `[env.production.vars]` of `wrangler.toml` and in
   `PRODUCTION_SWITCHES`, and move the pins that say production has it `"false"` (`signature-site` and
   `production-site` in `tests/node/`): the page always offers icons, logos and flags, so the two go together (see
   "Round 2" above). From the first production signature on, this cannot be undone.
2. **Done.** In `tests/node/helpers/production-switches.ts`, empty `STAGING_ONLY_SITE_FEATURES`, `STAGING_ONLY_TOOLS` and
   `STAGING_ONLY_PAGES`, and add `signature` to `PRODUCTION_SITE_FEATURES`. Move the pins that say production has no
   signature tool to say it has it: `signature-site`, `production-site`, `home-tools`, `site-features`, `whop-site` and
   `preview-pages-draft` (the tests the scaffold moved), each in `tests/node/`, and `v3-site`, which pins the whole
   `SITE_FEATURES` list of `deploy:production` as one string. (Done with `SIGNATURE_SITE_FEATURES`, `SIGNATURE_PAGES` and
   `BEFORE_SIGNATURE_BUILD_ENV`, production's build before the release, in the same file; `preview-pages-draft` pins
   no production build and only had its comment updated; `ai-site` and `charts-site` comments too.)
3. **Done, without W-X1 and W-X2.** Apply the approved wording in the tool's files (owner decision 1 of the proposal)
   and record the approval in the README changelog. (The tool's files already held the drafts verbatim; the approval
   is recorded in `wording.md`, "Production release, 2026-12-18", and in the README changelog of 2026-12-18. W-X1 and
   W-X2 are not approved, so the Terms and the Privacy Policy are unchanged: no `feature:signature` block, no
   `updated.signature`.) If the owner approves the Terms and Privacy drafts W-X1 and W-X2 (decision 9; since 2026-12-18
   their round 6 redraft in `wording.md`, NOT APPROVED until then), add them inside `feature:signature` blocks with
   `updated.signature` set to the ship day: W-X1 as a paragraph in section 2 of the Terms, W-X2 as a row of the table
   in section 2 of the Privacy Policy. W-X2 says our code records no icon request; that holds only while the
   production Worker keeps no logs of its own: on 2026-12-18 the read-only script-settings call for
   `linktocard-production` showed no observability (Workers Logs) setting, `logpush` false and no tail consumers. Read
   it again just before the deploy; if Workers Logs is on, add to W-X2 that Cloudflare's logs of our Worker keep these
   requests for their retention period, and send that change to the owner.
4. Set the four `SIGNATURE` lists from the manual checks that passed (table below). **Left unchanged on 2026-12-18:**
   no manual check has passed, because the owner's tests in Gmail, Outlook, Apple Mail and on an iPhone were not done,
   so `mailAppPictureApps`, `inlinePictureApps`, `keepsLinkedPictures` and `verifiedGuides` stay as they are on
   staging (`inlinePictureApps`, `keepsLinkedPictures` and `verifiedGuides`: Thunderbird only, read in its code). A list
   changes only after its check passes, by a commit through steps 5 and 6.
5. **Done on 2026-12-18** (below: staging `ec1b8747` first, then `npm run deploy:production` from a clean git worktree
   at `22d05f6`). `npm run typecheck`, `npm test`, `npm run check:golive`, `npm run build:dry`; staging first; then
   `npm run deploy:production` from a clean checkout of that commit. (Staging's `d7e595e0` is from `8d20761`: it does
   not have decision 5's refusal or W-B97.) `npm run check:golive`, `npm test` and `npm run build:dry` use the plain
   build, which has no `signature` feature, so each prints "Note: site/site.config.json: "featuredTool" is
   "email-signature", a tool this build does not list. ...", ending with its "Featured" slot showing "card-builder";
   `npm run deploy:production` prints it too, from the `check:golive` it runs first. This note is expected: the
   production build that follows features `email-signature` (step 6 checks the tile), and would stop if it did not
   list it.
6. **Done on 2026-12-18** (below). Check on production: `/tools/email-signature-generator`
   answers 200, the tile (in its column and in the home page's
   "Featured" column) and the `/tools` block are there, a signature built there ends with the "Made with Link To Card"
   line linking to `https://linktocard.com/` and loses it when the box is unticked, both bundles answer 200, the icon and
   flag curl checks above pass, and the Content-Security-Policy is the one production sent before.

**Done on 2026-12-18** (the owner's go-ahead of 12:54 UTC, "Everything looks ok, deploy it"; checked live by the lead):

- Staging first: version `ec1b8747-edeb-4e34-afb2-47b789946203`, deployed at 16:13:51 UTC from `22d05f6`. The home
  page, the tool page and the 13 signature scripts (11 `assets/js/signature*.js`, 2 vendor bundles) served by staging are byte-identical to the build; the home page's
  "Featured" column holds `email-signature`; 22 sampled icon and flag pins match; invalid icon addresses answer 404
  with `no-store`. In Chromium at 1280 and 390 px: the "Made with Link To Card" line is on by default; unticking the
  box removes it from the code and the plain text (the meter: 1,975 to 1,551 characters for the example); ticking it
  again gives byte-identical output; the preview shows the line; 0 console errors, 0 Content-Security-Policy
  violations, 0 requests to other origins, nothing overflows.
- The development branch `claude/link-to-card-mvp-a5yy3s` was fast-forwarded `54a87c3..22d05f6` and pushed (no force,
  no rebase).
- Step 5: `npm run deploy:production` (which runs `check:golive` first) from a clean git worktree at `22d05f6`, after
  `npm ci --prefer-offline`. Worker version `c6ad2286-6bd4-45fd-99ce-5bb5d278c6cc`, created at 16:17:40 UTC; the
  container reported no changes; the cron stayed `17 * * * *`. The version before it, the one a `wrangler rollback`
  reaches: `af044845-434d-428d-bdf9-8329beab335d` (2026-12-12 12:08:57 UTC; "The way back", below).
- Step 6, all as expected:
  - `/`, `/tools`, `/tools/email-signature-generator`, `/terms`, `/privacy`, `/pricing` and the signature scripts,
    19 files in all, are byte-identical to the worktree's `site/dist`; the sitemap lists the tool.
  - 22 sampled icon and flag pins match, served with the immutable cache rule; invalid icon addresses answer 404 with
    `no-store`. An unknown flag (`/assets/signature-flags/v1/zz-20.png`) answers 404 with the flags' immutable cache
    rule (harmless in practice: the tool writes only addresses of flags that exist, so only a hand-typed address can
    leave such a 404 cached; if a flag is ever added to `v1`, check that its address was never requested before).
  - The Content-Security-Policy header of `/`, `/tools`, `/pricing`, `/terms` and `/privacy` is the one production
    sent before the deploy.
  - Chromium against production at 1280 and 390 px: the same results as on staging, 0 console errors, 0
    Content-Security-Policy violations; the only request to another origin is the site-wide cookieless Cloudflare Web
    Analytics beacon (owner decision of 2026-11-27, README.md).
  - `npm run check:deploy -- https://linktocard.com --checkout open --office on`: OK.
- Not done before the release (as said above, and still to do): the owner's test of Google Drive and Dropbox share
  links (check 18) and the owner's tests in Gmail, Outlook, Apple Mail and on an iPhone, so none of the manual checks
  below has passed; W-X1 and W-X2 left out of the Terms and the Privacy Policy, NOT APPROVED; the four `SIGNATURE`
  lists unchanged (step 4); LinkedIn's clear space not confirmed on LinkedIn's brand page ("Round 3: LinkedIn's
  logo", above). From now on the icons and flags must stay online (next paragraph).

**The way back.** The tool adds no Durable Object class and stores nothing, so a `wrangler rollback` to the version
deployed just before it works on both environments (that version keeps the Office class). In production that version
is `af044845-434d-428d-bdf9-8329beab335d`, from before the tool: it serves neither the `/i/s3/` icons nor the flag
files, so a rollback to it would take them offline. Without a rollback: take
`signature` out of `SITE_FEATURES` of the deploy script and redeploy; the page, its files, the tile, the `/tools` block
and the sitemap entry are no longer published. There is nothing to clean up. **Since the production release of
2026-12-18 the icons and flags must stay online** (signatures made in production may exist from then on), **so neither
way back may take the icons or flags offline:** a rollback must go to a version whose
`SIGNATURE_ICONS_ENABLED` is `"true"` and that still serves the `/i/s3/` route, and taking the tool off production
means hiding its page, tile, `/tools` block and sitemap entry while keeping `SIGNATURE_ICONS_ENABLED = "true"` and the
flag files under `/assets/signature-flags/v1/` published (today the flag files are published only with the site
feature, so that needs a build change first).

**The gate: the manual checks only the owner can do** (spec section 9; the full text, with what to record, is section 9
of the proposal). Do them on the staging page. **None of them was done before the production release of 2026-12-18**
(the owner's go-ahead came without their mail-app tests); they remain to do, and each still unlocks its entry as below. Each confirmed fact unlocks one entry of a `SIGNATURE` list in
`src/config.ts`; a list changes only by a commit that goes through steps 5 and 6 above.

| Check | What it settles | `SIGNATURE` list it unlocks |
|---|---|---|
| 1. Gmail's limit (verify at source) | W-M40 ("is reported to"), W-F2, W-F6 | none; the wording of `gmailSignatureChars` |
| 2. Gmail, paste and picture | W-G2, W-M13 and W-M14 for Gmail | `verifiedGuides` gets `gmail`; `gmail` stays in `mailAppPictureApps` only if the picture step works |
| 3. Gmail, picture on a website, names in boxes | link or attachment in a received message; the look in light and dark | `keepsLinkedPictures` gets `gmail` if the picture stays a link |
| 4. Gmail and `data:` pictures | W-B46, W-L4 | none (wording) |
| 5. Outlook for Windows (classic), paste | the five layouts' look; link or attachment for a hosted picture | `verifiedGuides` gets `outlook-classic` (with check 6); `keepsLinkedPictures` gets it if the picture stays a link |
| 6. Outlook classic, picture | W-G5, W-M13, W-M13b for Outlook | `outlook-classic` stays in `mailAppPictureApps` only if the picture is shown whole and at its size |
| 7. Outlook classic, `.htm` file | whether the file route works | none (guide wording) |
| 8. Outlook classic, a cleaned Word-made signature | decision 17; whether the hidden data is sent | none; until it passes no sentence may say the clean-up is safe for Outlook |
| 9. New Outlook, Outlook on the web, Outlook.com | path, look, link or attachment, how a picture is added | `verifiedGuides` and `mailAppPictureApps` for `outlook-new`; `keepsLinkedPictures` if the picture stays a link |
| 10. Outlook for Mac and Apple Mail | path, look, link or attachment, the dragged picture | the same three lists for `outlook-mac` and `apple-mail` |
| 11. iPhone | path, whether formatting and the picture survive | `verifiedGuides` gets `iphone`; `iphone` stays in `mailAppPictureApps` only if the picture survives |
| 12. What a paste really contains | W-S22 to W-S25 | none (wording) |
| 13. Thunderbird | the code's reading: a hosted picture stays a link, an inline one arrives inside the message | confirms `thunderbird` in `keepsLinkedPictures`, `inlinePictureApps` and `verifiedGuides` (already there, read in its code) |
| 14. Dark mode | decision 16 (text colour `#666666` or `#333333`) | none (`DEFAULT_OPTIONS.text` in `signature-core.js`) |
| 15. Other browsers (Firefox, Safari, iOS 15.0 to 15.3) | the copy paths, a large phone photo, the `Object.hasOwn` guard | none |
| 16. The Microsoft 365 limit | `exchangeDisclaimerChars` still documented as 5,000 on the ship day | none |
| 17. Gmail and mailbox storage (verify at source) | W-M23, W-M25, W-D7, W-F4 for Gmail | none (wording) |
| 18. Picture links (Google Drive, Dropbox) | the Drive output form and the resource key (`driveAddress`), W-B61, W-B62, W-B62b, W-D3 item 1, W-B86 to W-B89, W-B92 to W-B95, W-B97; research `reports/email-signature-tool/research/picture-links.md` section 8, tests T1 to T19 | none (`driveAddress` in `signature-core.js`) |

A mail app is added to `verifiedGuides` when its check is done; until then it shows the general steps (W-G0, W-G0b).
A mail app whose picture check fails is taken out of `mailAppPictureApps` and then offers only "It is on a website"
(decision 18). Every install-guide step whose menu names come from a search summary stays marked in the wording file
until checks 2, 5, 9, 10 and 11 are done.
