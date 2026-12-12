# Whop webhook fixtures

Payloads for `tests/whop-webhook.test.ts` (and `tests/whop-checkout.test.ts`). The Whop webhook is
registered on the dated API version `2026-11-25` (its `api_version_date`), the same version the
Worker sends as `Api-Version-Date` (`WHOP_API_VERSION_DATE` in `src/billing/whop.ts`). The fixtures
named `*.2026-11-25.json` are what that webhook delivers; the others are older shapes the Worker
still reads as a fallback. Every file keeps Whop's own placeholder ids (`biz_xxxxxxxxxxxxxx`,
`mem_xxxxxxxxxxxxxx`, `plan_xxxxxxxxxxxxxx`, ...). Whop's example people and businesses are
fictional; their email addresses are replaced with `buyer@example.com` all the same.

## The 2026-11-25 shape (one file per subscribed event)

Taken from Whop's OpenAPI spec of the Current API with `info.x-api-version-date` `2026-11-25`
(`api.whop.com/api/v1/openapi.json`, downloaded on 2026-11-29): the `example` of
`webhooks.<event>.post.requestBody`, in the envelope of that version (`id`, `type`, `api_version`
`v1`, `api_version_date` `2026-11-25`, `timestamp`, `account_id`, `data`; pins from 2026-08-14 carry
`account_id` where older pins and unpinned webhooks carry `company_id`).

| File | `data` | Changed from Whop's example |
| --- | --- | --- |
| `membership.activated.2026-11-25.json`, `membership.updated.2026-11-25.json` | `Membership`: flat `variant_id`, the buyer only as `user_id` (no email), ISO `current_period_start` / `current_period_end`, Money objects | nothing: equal to the examples |
| `payment.succeeded.2026-11-25.json` | `Payment`: the buyer as `user` (a user summary: `id`, `username`, `name`, `profile_picture`, `badges`) plus `customer_email`, flat `variant_id` / `membership_id`, Money objects | made an $8 top-up through our checkout: `billing_reason` `one_time`, `checkout_configuration_id` `ch_xxxxxxxxxxxxxx`, `checkout_surface` `hosted_checkout`, `membership_id` null ("Null for one-off purchases"), the amounts 8.00 (after fees 7.42), and an envelope `timestamp` after `paid_at` |
| `payment.failed.2026-11-25.json` | `Payment` (a failed renewal: `open` / `failed`, `paid_at` null) | `checkout_surface` `off_session`, the envelope `timestamp` |
| `refund.created.2026-11-25.json`, `refund.updated.2026-11-25.json` | `RefundLegacy`: refund events still carry Whop's legacy refund object at 2026-11-25 (the spec's schema for both events; the webhooks guide lists them under the Legacy API), with numeric `amount` and a nested `payment` whose `total` may be `null` (it is in the examples) | a refund of an $8 top-up: `amount` 8, the payment's `total`, `subtotal` and `usd_total` 8, its `billing_reason` `one_time` and membership `completed`; `status` `pending` (created) and `succeeded` (updated); the envelope `timestamp`. A `null` total is tested through the tests' `total` option |
| `dispute.created.2026-11-25.json`, `dispute.updated.2026-11-25.json` | `Dispute`, with its required `evidence` | `amount` and the payment's `amount` 8; `status` `needs_response` (created) and `lost` (updated); the envelope `timestamp` |

## Older shapes (fallback only)

The webhook is pinned, so none of these is delivered to it. They stay so that the readers keep
accepting them, should a webhook ever be unpinned or pinned to another date.

- `payment.succeeded.2026-11-13-1.json`, `payment.failed.2026-11-13-1.json`,
  `dispute.updated.2026-11-13-1.json`: the earlier pin `2026-11-13-1`, built from the types of Whop's
  SDK (`@whop/sdk` 2.8.1, read for its types only, never installed) before the spec's examples were
  read: a subset of the fields (no `evidence` on the dispute, no `badges` on the user).
- `refund.created.unpinned.json`, `refund.updated.unpinned.json`: the same RefundLegacy data in the
  envelope of a webhook without a pin (`company_id`, no `api_version_date`).
- `payment.succeeded.legacy.json` (`PaymentLegacy`) and `membership.updated.legacy.json`
  (`MembershipLegacy`): the unpinned legacy objects, with nested `plan`, `membership` and `user`
  (with its email), numeric amounts and `renewal_period_start` / `renewal_period_end` as Unix
  timestamps in seconds; the tests also give the legacy membership the older status `canceling`.

The values (amounts, dates, statuses) are illustrative. Every test copies a fixture and sets the
ids, plan ids, times and metadata it needs before signing it with a test secret, the way
`tests/paddle-webhook.test.ts` uses the Paddle fixtures.
