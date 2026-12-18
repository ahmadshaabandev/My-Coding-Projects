# Whop setup: what Ahmad sets in the Whop dashboard

Manual steps for the account owner. The code cannot create or change anything in Whop, so the API
key, the webhook and the tax settings below are made by hand in the Whop dashboard and then copied
into the Worker's configuration. Production stays on Paddle until [GO-LIVE-WHOP.md](../GO-LIVE-WHOP.md);
this file is for staging, and for the production values that checklist asks for.

**This file holds no secrets and none may be added to it.** Ids that are safe to commit (the
business id and the plan ids) are in `wrangler.toml`. The API key and the webhook secret go in with
`npx wrangler secret put` only, typed into Ahmad's own terminal, never into a chat or a file.

**Where the facts come from.** Whop's own pages, read on 2026-11-29: the developer docs
(docs.whop.com: `developer/guides/webhooks`, `developer/api/versioning`, `developer/quickstart`,
`developer/guides/sandbox`, and the API reference pages "Create Webhook", "Create a checkout
configuration", "Delete a checkout configuration", "Retrieve membership" and "Cancel membership"),
Whop's OpenAPI spec for the dated API version 2026-11-25 (`api.whop.com/api/v1/openapi.json`), the
help centre ("Sales Tax and VAT", "VAT and GST Registration Details") and the seller terms
(whop.com/seller-terms, "Last Updated July 14th 2026"). Nobody opened the Whop dashboard while this
was written: menu names are the ones those pages use and may read differently on screen. The one
dashboard fact taken from Ahmad: the webhook form's **API version** offers dated versions only, and
the webhook they registered in the live business is on `2026-11-25`.

## 0. Read first: staging charges real money

Staging (`[env.staging.vars]` in `wrangler.toml`) sells through Whop with the **live** business
`biz_kZgTcCliAOoJkw` and its three **live** plans (`WHOP_ENVIRONMENT = "production"`), because those
are the ids Ahmad gave. So:

- Once `WHOP_API_KEY` is set on staging, every staging checkout charges the card for real ($9, $29 or
  $8) and the money goes to the live business. So the API key comes **last**, in the order of this
  file: the tax settings (section 2), the webhook and its secret (section 3) and a passing test event
  (section 4) first. Before that, a sale would add no tax while the site says Whop adds it, and a
  payment made before the webhook exists is never delivered, so nothing would be granted.
- Refund test purchases yourself in the Whop dashboard: refunds are your decision, and Whop processes
  the reversal to the original payment method (Whop's buyer terms, section 9: "typically within 3–5
  business days"). **A refund does not stop a subscription.** Also cancel every membership a staging
  test made, at once rather than at the end of the period: in the Whop dashboard on the membership,
  or as the buyer under Profile > Orders > Cancel membership. That includes the Pro membership of an
  upgrade test, and the Starter one if the upgrade's cancel failed (`ok:replaced:cancel_failed:<mem_id>`
  in `webhook_events`). Then check that no Starter or Pro test membership is still active or set to
  renew: one left running keeps charging the card, and once production sells through Whop its
  renewals reach production (GO-LIVE-WHOP.md, step 3).
- A webhook registered in the live business for the staging URL also receives the production
  purchases once production sells through Whop. Delete it, or move staging to the sandbox, before
  production goes live (GO-LIVE-WHOP.md, step 3).
- To test without money, use the sandbox instead (section 6).

## 1. The three plans

Made by Ahmad in the live business. Whop now calls plans "variants"; their ids keep the `plan_` prefix.

| Item | Whop plan id | Price | `wrangler.toml` variable |
| --- | --- | --- | --- |
| Starter | `plan_Lk1MvNFGloloP` | $9 a month | `WHOP_PLAN_STARTER` |
| Pro | `plan_dMDlc8AjTqZVy` | $29 a month | `WHOP_PLAN_PRO` |
| Top-up, 1,000 images | `plan_CtgYCRCoxCUgw` | $8 one-time, no subscription needed | `WHOP_PLAN_TOPUP` |

The prices must stay the ones in `src/billing/plans.ts`, which the pricing page prints. Change a price
there first, then in Whop. A changed plan id is a change of `wrangler.toml` and a deploy.

**Visibility.** Consider hiding the three plans from the business's public store page, so that every
purchase starts on linktocard.com. A purchase made on the store page carries none of our checkout
metadata. Production then finds the account only through Whop ids it already holds or, failing that,
by the buyer's email address on the payment (which can never replace a plan already running). At
API version 2026-11-25 only the payment names that email, a membership never does, so for such a
Starter or Pro purchase the payment reads its membership from Whop (`GET /memberships/{id}`) and
starts the plan, whichever of the events arrives first (`webhook_events.result`
`ok:subscription_payment:membership_applied`). Staging does not use the email, so a first purchase
there is `ignored:no_user` in `webhook_events`. The pages read do not say whether a hidden plan can still be bought through a
checkout the API creates, so after hiding them start one checkout from the staging pricing page and
check that it opens.

## 2. Settings > Tax (required before anything is sold)

The pricing page, the home page and the terms say: "Prices are in USD and exclude tax. Any sales tax
or VAT that Whop calculates for your location is added at checkout, and you see the total before you
pay." The dashboard says the same in short. It promises only the tax Whop calculates, and Whop
calculates tax only with both of these in the business's **Settings** > **Tax**:

1. A tax mode in which Whop adds tax at checkout: **Whop collects and remits tax** or **Whop collects
   tax, I remit** (the seller terms call them "Whop Collects and Remits" and "Whop Calculates; You
   Remit"). In **I'll handle tax myself** ("You Handle Tax") Whop adds no tax at checkout, and the
   sentence is false.
2. Tax-exclusive prices, so Whop adds the tax on top of $9, $29 and $8.

Choosing a mode is necessary, not sufficient: neither mode covers every buyer. "Whop collects and
remits tax" works only in Whop's supported jurisdictions, and "Whop collects tax, I remit" adds tax
only where you have entered a tax registration. Tax owed anywhere else (for example EU VAT on sales to
consumers, or a country's tax on foreign digital services) is still yours to register for and pay; ask
a tax adviser. The site's sentence stays true either way, because it names only the tax Whop calculates.

What each mode means for you (seller terms section 6A; Whop's own pages say they are not tax advice):

- **Whop collects and remits tax:** in the jurisdictions it supports (the seller terms: "currently 18
  U.S. states, the United Kingdom, and EU member countries"), Whop calculates, collects and remits
  the tax and files the returns, and is merchant of record for those transaction taxes only. Outside
  them it collects nothing and the obligations stay yours.
- **Whop collects tax, I remit:** Whop calculates and adds the tax at checkout only where you have
  added a tax registration (**Settings** > **Tax**, **Tax registrations**). The tax collected comes
  with your payout, and you remit it and file the returns. With no registration, no tax is added.

The site never says that Whop remits tax or that Whop is our reseller: under Whop's terms you are the
seller and supplier, and Whop is merchant of record only as payment processor (and, in the first mode,
for those taxes, which the site's sentence says too: "and, where Whop is responsible for the sales tax
or VAT on your purchase, for that tax"). Which mode fits a seller in Lebanon is a question for a tax adviser.

**The VAT/GST registration request (Whop asks for an answer by 30 November 2026).** Whop's help
page "VAT and GST Registration Details" (docs.whop.com/payments-and-billing/fees/vat-gst-registration,
read on 2026-11-29) says the request goes to "Owners of businesses that have made at least one sale on
Whop" in supported countries outside the United States, by email; "Owners of businesses that haven't
made a sale yet may also see the request in their dashboard". So a business with no sale may get no
email at all. Answering takes two minutes and the page stays open after the deadline: in **Settings**
> **Tax**, under **Tax registrations**, choose **Add your business tax details** and answer; without a
number, choose "No, my business is not registered", tick the box and confirm. The page's stated
consequence of no answer: "If you sell on Whop, payouts on your account may be paused from December 1,
2026, until you provide your information", resuming once you answer.

## 3. Webhook (`WHOP_WEBHOOK_SECRET`)

Dashboard > **Developer** > **Create webhook**:

- **URL**, exactly: `https://linktocard-staging.names-on-base.workers.dev/api/webhooks/whop`. No
  trailing slash: the route answers only its exact path, and Whop does not follow redirects (a
  redirect counts as a failed delivery). Production, later: `https://linktocard.com/api/webhooks/whop`
  on the bare domain, never `www.` (that host answers every request with a redirect).
- **API version:** `2026-11-25`. The dashboard offers dated versions only; in Whop's Webhooks API
  this is the webhook's `api_version_date`, "the dated API version (Api-Version-Date) to pin this
  webhook's payloads to". Pick exactly `2026-11-25`, the date the Worker sends as `Api-Version-Date`
  on every API call (`WHOP_API_VERSION_DATE` in `src/billing/whop.ts`), even when a newer date is
  offered: the Worker reads the payloads of that version. `v1` is not a choice here: it is the
  Standard Webhooks envelope every new webhook gets (and the `/api/v1` of Whop's API address), the
  format the Worker verifies; Whop's older `v2` and `v5` formats are not signed that way, and Whop
  stops sending them at the end of 6 December 2026.
- **Events**, exactly these eight. The list mirrors `WHOP_RECOMMENDED_EVENTS` in
  `src/billing/whop.ts`; change both together.

| Event | What the Worker does with it |
| --- | --- |
| `payment.succeeded` | A top-up payment adds 1,000 images per top-up bought, once per payment id; any plan may buy one, Free included. A Starter or Pro payment from our checkout closes its checkout link: the link is deleted in Whop, so it cannot be paid a second time (renewals are left alone; `ok:subscription_payment:link_kept` means it could not be deleted, so delete it in Whop). One found without our checkout metadata (a purchase on Whop's store page) whose membership the account does not hold yet reads that membership from Whop (`GET /memberships/{id}`) and applies it (`ok:subscription_payment:membership_applied`): it can start a plan but never replaces a plan in force. A read that times out or meets a Whop server error answers 500, so Whop retries the payment; one Whop refuses (a 403 for a key without `member:basic:read`, a 404) is logged instead (`ok:subscription_payment:membership_unread`), and the plan then waits for a membership event. Otherwise the plan comes from the membership events. |
| `payment.failed` | Noted only. A failed renewal reaches the account through `membership.updated`: `past_due` while Whop retries the charge, then by default canceled. |
| `membership.activated` | Starts Starter or Pro with its period (it also fires on renewals). |
| `membership.updated` | Follows the membership's status: the plan stays while it is `active`, `trialing` or `past_due` (also when set to end with its period, which is recorded), and the account returns to Free when it is `canceled` or `expired`. |
| `refund.created`, `refund.updated` | Succeeded refunds of a top-up that add up to the whole payment remove its images: one full refund, or several partial ones (each refund counted once). Less than the whole changes nothing. A refund that arrives before its payment (Whop does not deliver in order) is noted, and the top-up is then recorded already refunded. A refund whose embedded payment states no total (Whop's refund object allows `null`) is measured against the total the top-up was credited with. With no credited total in the refund's currency (a refund in another currency, or one more than 90 days after the credit, when the daily cleanup has removed that note), the top-up is left alone and logged (`ignored:refund_total_unknown` in `webhook_events`): check in Whop whether the whole payment was refunded and, if it was, set `topups.refunded_at` by hand (`UPDATE topups SET refunded_at = <now in ms> WHERE paddle_transaction_id = '<pay_...>' AND refunded_at IS NULL`, where `<pay_...>` is the top-up's Whop payment id). |
| `dispute.created`, `dispute.updated` | A dispute on a top-up that ends `lost` (or `prevented`, which settles like lost) removes its images, also when it arrives before the payment. |

`membership.deactivated` and `membership.cancel_at_period_end_changed` are not needed: Whop
supersedes them with `membership.updated`, and the Worker handles them anyway if they arrive. Any
other event answers 200 `ignored:unhandled`.

**The version pin.** The webhook's API version sets the shape of every delivery ("the dated API
version that sets the shape of `data` and of the envelope itself", Whop's webhooks guide). At
`2026-11-25` a payment names its buyer as a user summary plus `customer_email`, a membership names
its buyer only by `user_id` (no email), and refunds keep Whop's legacy refund object inside the dated
envelope; the test fixtures (`tests/fixtures/whop`) are that version's examples. The webhook's pin,
`WHOP_API_VERSION_DATE` and the fixtures change together, never one alone. The Worker still reads the
older shapes as a fallback, but a delivery on another version, or on none, is logged as a warning
(`api_version_date <seen>, expected 2026-11-25` in `npx wrangler tail --env staging`), so check:

- the webhook's **API version** in the dashboard reads `2026-11-25`; through the API, `GET
  /api/v1/webhooks/{id}` answers `"api_version": "v1"` and `"api_version_date": "2026-11-25"` (`null`
  means unpinned). A webhook made through the API takes `"api_version_date": "2026-11-25"` in `POST
  /api/v1/webhooks`, and an existing one is re-pinned with `PATCH /api/v1/webhooks/{id}`
  `{"api_version_date": "2026-11-25"}`. Those calls need `developer:manage_webhook`: use a separate,
  short-lived key or the dashboard, never the Worker's key (section 5).

**Secret.** After creating the webhook, copy its signing secret from the **Secret** column of the
table: the whole `ws_...` string, prefix included, as Whop shows it. Then:

```sh
npx wrangler secret put WHOP_WEBHOOK_SECRET --env staging
```

While rotating, the secret may hold two values separated by a comma (old and new); remove the old one
when Whop no longer signs with it. Production, later, for the production webhook:
`npx wrangler secret put WHOP_WEBHOOK_SECRET --env production`.

**Failures.** Whop counts anything but a 2xx answer within 5 seconds as a failure and retries 12
times over about 3 days. When every delivery fails for 24 hours it emails a warning; after 72 hours
and 10 or more failed deliveries it disables the webhook, and events from the time it was off are
never sent. Turn it back on in the dashboard.

## 4. Send a test event

In the dashboard, open the webhook's menu and pick a test event (the API equivalent is
`POST /api/v1/webhooks/{id}/test`). Whop sends a sample payload to the URL and shows the status and
body the Worker answered. The Whop code must be deployed to staging first (`npm run deploy:staging`).

| The Worker answers | Meaning |
| --- | --- |
| 200 `{"ok":true,"result":"ignored:no_user"}`, or another `ignored:<reason>` | **Pass.** The signature was verified and the delivery recorded; a sample names no account of ours, so nothing changed. Other reasons a sample can get: `ignored:unknown_plan` (not one of the three plans), `ignored:other_account` (it names another business than `WHOP_COMPANY_ID`), `ignored:unhandled` (an event type the Worker does not handle). |
| 200 `{"ok":true,"duplicate":true}` | That webhook-id was processed before. Also a pass. |
| 401 `unauthorized`, "Invalid Whop signature." | The Worker's `WHOP_WEBHOOK_SECRET` is not this webhook's secret. Copy it again, whole, and run the `secret put` again. |
| 503 `not_configured`, "Whop webhooks are not configured." | No `WHOP_WEBHOOK_SECRET` on this Worker: `npx wrangler secret list --env staging` names the secrets that are set. |
| 404 | Wrong URL (a trailing slash, or the path without `/api`), or the deployed Worker predates the Whop code. |

Every delivery the Worker accepts is a row of `webhook_events`, keyed by its `webhook-id`. Rows whose
`event_id` starts with `ltc:` are the Worker's own notes (README.md, "Billing provider switch"):

```sh
npx wrangler d1 execute DB --env staging --remote --command "SELECT event_id, event_type, result FROM webhook_events WHERE event_id NOT LIKE 'ltc:%' ORDER BY received_at DESC LIMIT 10"
```

A request that Whop did not sign answers 401 (503 while no secret is set), which shows the route is
there: `curl -s -X POST https://linktocard-staging.names-on-base.workers.dev/api/webhooks/whop -d '{}'`.

## 5. API key (`WHOP_API_KEY`): last, it opens checkout

Dashboard > **Developer** (https://whop.com/dashboard/developer) > **Account API Keys** > **Create**.
Name it after the environment, for example `Link To Card staging`: production gets a key of its own
later (GO-LIVE-WHOP.md), and sandbox and live keys look identical. Give it its own set of permissions,
not a role such as Admin, with exactly these four:

| Permission | Why the Worker needs it |
| --- | --- |
| `checkout_configuration:create` | Every click on a plan or top-up button creates a checkout configuration (`POST /checkout_configurations`) with the signed-in account's id in its metadata; the buyer is then sent to its `purchase_url`. Without it every checkout fails with "The billing provider could not start the checkout. Try again in a moment." |
| `member:basic:read` | "Manage subscription" reads the buyer's membership (`GET /memberships/{id}`), and so does the webhook for a Starter or Pro payment of a store-page purchase (section 1). It also lets Whop fill a payment's `membership_id`. |
| `member:manage` | Whop fills a membership's `manage_url` (the buyer's own billing page) only for the buyer or for a caller with `member:manage`. It also allows the cancel that ends a Starter membership at the end of its period when that account buys Pro (`POST /memberships/{id}/cancel` accepts `membership:cancel` or `member:manage`; `membership:cancel` alone would cover only the cancel). Without it, "Manage subscription" opens the buyer's Orders page on Whop instead, and an upgraded account's Starter membership keeps renewing: `webhook_events.result` says `ok:replaced:cancel_failed:<mem_id>`, the daily retry fails too, and `SUPPORT_EMAIL` gets a daily email naming the membership until you cancel it by hand. |
| `checkout_configuration:delete` | Each account keeps one open plan checkout link: a new Starter or Pro link deletes the one made before it, and the first payment of a plan deletes its own link (`DELETE /checkout_configurations/{id}`), so an abandoned or paid link cannot be paid (again) while another plan runs. Whop's API reference at 2026-11-25 names this permission for `DELETE /checkout_configurations/{id}` ("Deletes a checkout configuration so its checkout URL can no longer be used"), which answers 200 `{"id": ..., "deleted": true}`, or 404 when the link is gone already (the Worker counts that as done). Without it old links stay payable (each failed deletion is logged, and a paid one is noted `ok:subscription_payment:link_kept`). |

Do **not** grant:

- `payment:manage`: it allows refunds. The Worker never refunds anything; refunds are decided by
  you and issued in the Whop dashboard.
- The Admin or Owner role, or anything else. `checkout_configuration:basic:read` is not needed either:
  it only adds the metadata to Whop's answer, which the Worker does not read.

**If the first checkout fails:** Whop's API reference at 2026-11-25 names only
`checkout_configuration:create` for `POST /checkout_configurations` and lists 401 ("missing or
invalid authentication") and 409 as its errors. A `whop checkout (…) failed` line with
`"whop_status":401` in the Worker log means the key is missing, mistyped or revoked: put it again.
With `"whop_status":403` the key was refused: check that it has `checkout_configuration:create`. Only
Whop's year-old MCP package (`@whop/mcp` 0.0.17, December 2025, older than the current reference)
also lists `plan:create`, `access_pass:create`, `access_pass:update` and
`checkout_configuration:basic:read` for that call; add those four only if a 403 persists with
`checkout_configuration:create` granted.

**IP allowlist:** leave it empty. Cloudflare Workers have no fixed outgoing addresses, so any list
would block the Worker sooner or later.

The Worker sends `Api-Version-Date: 2026-11-25` on every call, the version the webhook is pinned to
(section 3), so the key's own version setting does not matter (an explicit header always takes
precedence over the key's pin). Copy the key straight into:

```sh
npx wrangler secret put WHOP_API_KEY --env staging
```

The command asks for the value; nothing is written to disk. It applies to the running Worker when the
command finishes, and from then on staging's pricing buttons open real-money checkouts: put it only
after sections 2 to 4. Production, later, with its own key: `npx wrangler secret put WHOP_API_KEY --env production`.

## 6. The sandbox instead (no real money)

Whop's sandbox is a separate environment: its own accounts, businesses, plans, API keys, webhooks and
secrets, and no real money. Its dashboard is https://sandbox.whop.com, its API
`https://sandbox-api.whop.com/api/v1`, and its checkout pages are on `sandbox.whop.com/checkout/...`.

1. Create an account and a business at https://sandbox.whop.com (separate from your whop.com
   account).
2. Make the same three plans there: Starter $9 a month, Pro $29 a month, the top-up $8 one-time.
   Write down the business id (`biz_...`) and the three plan ids (`plan_...`).
3. A webhook for the staging URL with the same eight events and the same API version, `2026-11-25`
   (section 3), and an API key at
   https://sandbox.whop.com/dashboard/developer with the same four permissions (section 5).
4. In `wrangler.toml`, `[env.staging.vars]`, change these five lines and nothing else:

```toml
WHOP_ENVIRONMENT = "sandbox"
WHOP_COMPANY_ID = "biz_..."        # the sandbox business
WHOP_PLAN_STARTER = "plan_..."     # the sandbox Starter plan
WHOP_PLAN_PRO = "plan_..."         # the sandbox Pro plan
WHOP_PLAN_TOPUP = "plan_..."       # the sandbox top-up plan
```

5. Replace both staging secrets with the sandbox ones, the webhook's first:
   `npx wrangler secret put WHOP_WEBHOOK_SECRET --env staging`, then `npm run deploy:staging` and a
   test event (section 4), and only then `npx wrangler secret put WHOP_API_KEY --env staging`.
6. Check that the pricing page opens the sandbox checkout.
7. Pay with the test card `4242 4242 4242 4242`, any future expiry date and any 3-digit code.

Two things to know. "Manage subscription" falls back to `https://sandbox.whop.com/@me/settings/orders/`
when Whop gives no `manage_url`; that path is the whop.com one on the sandbox host, an assumption
Whop's docs do not confirm. And the live webhook for the staging URL (if you made one) keeps sending
live events to staging: delete it in the live business once staging uses the sandbox.

## 7. What the Worker does with all this

- **Checkout.** Only a signed-in account can start one. The Worker creates a checkout configuration
  for the plan with metadata `ltc_user_id`, `ltc_email`, `ltc_item`, `ltc_replaces` and `ltc_sig` (an
  HMAC of our own, so metadata a browser sets is not trusted), returns to
  `<APP_URL>/dashboard?checkout=whop&item=<item>`, and opens Whop's checkout with the account's email
  filled in (the buyer can change it). The page Whop returns to never grants anything: only the
  webhook does.
- **Plan changes.** Whop cannot move a membership to another plan. Starter to Pro is a new Pro
  membership; the Worker then sets the Starter one to end with its period (never at once). If Whop
  refuses that call, the daily cron tries again and emails `SUPPORT_EMAIL` while it still fails: then
  cancel the Starter membership at the end of its period in the Whop dashboard and refund any Starter
  renewal (the terms promise it). The unused part of Starter is not refunded automatically. Pro to Starter: the buyer cancels Pro under "Manage
  subscription" and, when it has ended, buys Starter.
- **Manage subscription.** The membership's `manage_url`, else Whop's Orders page
  (`https://whop.com/@me/settings/orders/`), which is also where a top-up-only buyer goes.
- **Refunds** are yours to decide (the refund policy); you issue them in the Whop dashboard. Whop can
  also refund on its own (fraud, a payment error, a dispute alert), so a refund can arrive without you.
- **Alerts.** A payment or membership of one of the three plans that the Worker ignored, or whose
  processing ended in an error (a `webhook_events` result that starts `ignored:` or `error:`, apart from the ones that
  normal flows produce, such as `ignored:topup_membership` or the late `ignored:stale` event of a
  membership the account holds: README.md "Billing provider switch") emails `SUPPORT_EMAIL`, once per
  event and at most 20 a UTC day. It names the event, the reason, the Whop payment, membership and
  user ids, the account id, and the buyer's email when the event has it (never the account's email),
  and never card or billing details. Find the payment or membership in the Whop dashboard by those ids, then grant what
  was bought by hand or refund it. An `error:` may have been applied before the error, and Whop
  retries it, so its email says it may not have been applied: check the record first (the email gives
  the queries for the event's row and for the top-up or the account). Refunds and disputes send no alert, and neither do Whop's test events (section 4):
  their plan ids are placeholders. Delete each alert from the mailbox once it is handled, and within
  90 days at the latest: privacy policy section 5 says so, and GO-LIVE.md section 7 has the weekly step.
