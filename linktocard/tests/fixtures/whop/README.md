# Whop webhook fixtures

Payloads for `tests/whop-webhook.test.ts`. Whop publishes no ready-made sample deliveries for
these events, so each file is constructed by hand from the docs.whop.com OpenAPI examples in the
pages saved for the Whop build spec (read on 2026-11-29), keeping Whop's own placeholder ids
(`biz_xxxxxxxxxxxxxx`, `mem_xxxxxxxxxxxxxx`, `plan_xxxxxxxxxxxxx`, ...):

- the envelope (`id`, `type`, `api_version`, `api_version_date`, `timestamp`, `account_id` or
  `company_id`, `data`) is the one of developer/guides/webhooks: webhooks pinned before
  2026-08-14, and webhooks without a pin, carry `company_id` instead of `account_id`;
- `membership.activated.dated.json` and `membership.updated.dated.json` are the Membership
  object with the field examples of api-reference/memberships/retrieve-membership (current,
  dated shape: flat `variant_id`, `user_id`, ISO `current_period_start` / `current_period_end`,
  Money objects);
- the saved event pages (payment-succeeded, payment-failed, refund-created, refund-updated,
  dispute-updated) end before their payload schema, so the fields of the payment, refund and
  dispute files follow the types of Whop's official SDK (`@whop/sdk` 2.8.1, read for its types
  only, never installed): `Payment` for the `*.dated.json` payment files, `PaymentLegacy` for
  `payment.succeeded.legacy.json`, `RefundLegacy` for both refund files (refund events always
  carry the legacy shape) and `Dispute` for `dispute.updated.dated.json`;
- `membership.updated.legacy.json` follows `MembershipLegacy`: nested `plan`, `user` and
  `member`, and `renewal_period_start` / `renewal_period_end` as Unix timestamps in seconds.

The values (amounts, dates, statuses) are illustrative. Every test copies a fixture and sets the
ids, plan ids, times and metadata it needs before signing it with a test secret, the way
`tests/paddle-webhook.test.ts` uses the Paddle fixtures.
