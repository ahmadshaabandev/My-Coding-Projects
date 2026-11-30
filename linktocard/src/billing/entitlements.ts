/**
 * Entitlement mirroring shared by every billing provider (src/billing/paddle.ts,
 * src/billing/whop.ts): finding the account an event belongs to, and the two
 * writers that put a subscription's state on `users`.
 *
 * The billing columns of `users` and `topups` are provider-neutral although their
 * names say "paddle" (there is deliberately no migration, README "Billing provider
 * switch"). Which provider an id belongs to is read from its prefix, never from
 * BILLING_PROVIDER, so subscribers of the provider a deployment no longer sells
 * through keep being served after a switch:
 *
 *   users.paddle_customer_id      Paddle customer ctm_...    | Whop user user_...
 *   users.paddle_subscription_id  Paddle subscription sub_...| Whop membership mem_...
 *   users.subscription_price_id   Paddle price pri_...       | Whop variant (plan) plan_...
 *   topups.paddle_transaction_id  Paddle transaction txn_... | Whop payment pay_...
 */
import { first, run } from '../db/client';
import type { Env, UserRow } from '../types';
import { PLANS } from './plans';

export type PaidPlanId = 'starter' | 'pro';

export interface ApplyResult {
  /** 'ok' or 'ignored:<reason>'; stored in webhook_events.result. */
  result: string;
  userId?: string;
  /**
   * Whop only, never stored or answered: set at the return sites of an `ignored:` result that a
   * normal flow produces by design (a late event of an older membership, the membership of a
   * top-up), so the owner is not alerted about it (src/billing/whop.ts, "Alerts").
   */
  expected?: true;
}

/* ------------------------------------------------------------------ */
/* Provider                                                            */
/* ------------------------------------------------------------------ */

export type BillingProvider = 'paddle' | 'whop';

/**
 * The provider this deployment sells through (new checkouts only). Exactly "whop"
 * selects Whop; anything else, unset included, is Paddle.
 */
export function billingProvider(env: Pick<Env, 'BILLING_PROVIDER'>): BillingProvider {
  return env.BILLING_PROVIDER === 'whop' ? 'whop' : 'paddle';
}

const ID_PREFIXES: ReadonlyArray<[string, BillingProvider]> = [
  ['mem_', 'whop'],
  ['user_', 'whop'],
  ['pay_', 'whop'],
  ['sub_', 'paddle'],
  ['ctm_', 'paddle'],
  ['txn_', 'paddle'],
];

/** The provider a stored billing id belongs to, by its prefix; null for anything else. */
export function billingProviderOf(id: string | null | undefined): BillingProvider | null {
  if (!id) return null;
  return ID_PREFIXES.find(([prefix]) => id.startsWith(prefix))?.[1] ?? null;
}

/* ------------------------------------------------------------------ */
/* Finding the account                                                 */
/* ------------------------------------------------------------------ */

export type BillingUser = Pick<UserRow, 'id' | 'paddle_subscription_id' | 'subscription_status' | 'cancel_at' | 'subscription_event_at'>;
export type UserKey = 'id' | 'paddle_subscription_id' | 'paddle_customer_id' | 'email';

/** First user matched by the given keys, tried in order. */
export async function findUser(db: D1Database, keys: ReadonlyArray<[UserKey, string | null]>): Promise<BillingUser | null> {
  for (const [column, value] of keys) {
    if (!value) continue;
    const user = await first<BillingUser>(
      db,
      `SELECT id, paddle_subscription_id, subscription_status, cancel_at, subscription_event_at
       FROM users WHERE ${column} = ?1 ORDER BY created_at LIMIT 1`,
      value,
    );
    if (user) return user;
  }
  return null;
}

/**
 * A billing customer (a Paddle customer, a Whop user) belongs to one account. The
 * customer id on an event is chosen by whoever paid (Paddle attaches a checkout to
 * the existing customer with the email typed into it), and "Manage billing" mints
 * a signed-in portal session for the stored id. So an id that another account
 * already holds is never copied onto this one. ?N placeholders: customer id, user id.
 */
export const adoptCustomerSql = (customer: string, user: string): string =>
  `CASE WHEN ${customer} IS NULL
          OR EXISTS (SELECT 1 FROM users AS other WHERE other.paddle_customer_id = ${customer} AND other.id <> ${user})
        THEN paddle_customer_id ELSE ${customer} END`;

/**
 * Stores the customer id on an account that has none yet, unless another account
 * holds it (the rule of adoptCustomerSql). Never replaces an id already stored.
 */
export async function adoptCustomer(db: D1Database, customerId: string | null, userId: string): Promise<void> {
  if (!customerId) return;
  await run(
    db,
    `UPDATE users SET paddle_customer_id = ?1 WHERE id = ?2 AND paddle_customer_id IS NULL
       AND NOT EXISTS (SELECT 1 FROM users AS other WHERE other.paddle_customer_id = ?1 AND other.id <> ?2)`,
    customerId,
    userId,
  );
}

/* ------------------------------------------------------------------ */
/* Writers                                                             */
/* ------------------------------------------------------------------ */

// Both writers repeat the ordering guard in the WHERE clause so that two events
// handled concurrently cannot leave the older one on top. They return false when
// a newer event got there first.

/** One subscription (Paddle) or membership (Whop) as it is mirrored on `users`. */
export interface MirroredSubscription {
  /** Stored through adoptCustomerSql; null keeps whatever the account holds. */
  customerId: string | null;
  subscriptionId: string;
  status: string;
  priceId: string | null;
  /** The event's ordering time: becomes users.subscription_event_at. */
  occurredAt: number;
}

/**
 * A change between Starter and Pro inside the current billing period adjusts
 * that period's allowance the way the money moves (see changeSubscriptionPlan
 * in src/billing/paddle.ts):
 *
 *   upgrade    Paddle charges the price difference for the time left, so the
 *              allowance grows by (new - old) x the share of the period left.
 *   downgrade  nothing is credited, so the allowance already paid for stays
 *              until the period ends: the adjustment is (old - new).
 *
 * An upgrade never takes the period above what the new plan pays for in the
 * time left, nor below what the period already has: after a downgrade (which
 * kept the larger allowance) switching back adds nothing, and the dashboard
 * does not bill it (upgradeAddsImages). Otherwise switching down and back up
 * would sell the Pro allowance again for the price difference, over and over.
 *
 * It runs in the same batch as the grant, before it, under the same ordering
 * guard and only while the row still holds the other paid plan in the same
 * period, so a redelivered or late event cannot apply it twice. A new period
 * (a renewal, Free to paid, or a Whop membership that replaces another one: it
 * starts its own period) starts from the plan's full allowance instead.
 * ?1 user, ?2 new plan, ?3 new plan's images, ?4 Starter images, ?5 Pro images,
 * ?6 event time, ?7 the event's period start (null = unchanged).
 */
export const ADJUST_ALLOWANCE_SQL = `INSERT INTO usage_periods (user_id, period_start, period_end, allowance_adjust)
  SELECT id, period_start, period_end,
    CASE WHEN ?3 > old_images
      THEN MAX(adjust + old_images - ?3, -CAST((?3 - old_images) * (?6 - period_start) / (period_end - period_start) AS INTEGER))
      ELSE adjust + old_images - ?3
    END
  FROM (SELECT *, CASE plan WHEN 'starter' THEN ?4 ELSE ?5 END AS old_images,
      COALESCE((SELECT allowance_adjust FROM usage_periods WHERE user_id = ?1 AND usage_periods.period_start = users.period_start), 0) AS adjust
    FROM users WHERE id = ?1)
  WHERE plan IN ('starter', 'pro') AND plan <> ?2
    AND period_start IS NOT NULL AND period_start <= ?6 AND period_end > ?6
    AND period_start = COALESCE(?7, period_start)
    AND (cancel_at IS NULL OR cancel_at > ?6)
    AND (subscription_event_at IS NULL OR subscription_event_at <= ?6)
  ON CONFLICT (user_id, period_start) DO UPDATE SET allowance_adjust = excluded.allowance_adjust`;

/** Puts the account on a paid plan with the subscription's state. False when a newer event got there first. */
export async function grantPlan(
  db: D1Database,
  userId: string,
  sub: MirroredSubscription,
  plan: PaidPlanId,
  period: { start: number; end: number } | null,
  cancelAt: number | null,
): Promise<boolean> {
  const adjust = db
    .prepare(ADJUST_ALLOWANCE_SQL)
    .bind(userId, plan, PLANS[plan].monthlyImages, PLANS.starter.monthlyImages, PLANS.pro.monthlyImages, sub.occurredAt, period?.start ?? null);
  const grant = db
    .prepare(
      `UPDATE users SET
       plan = ?1,
       paddle_customer_id = ${adoptCustomerSql('?2', '?10')},
       paddle_subscription_id = ?3,
       subscription_status = ?4,
       subscription_price_id = ?5,
       period_start = COALESCE(?6, period_start),
       period_end = COALESCE(?7, period_end),
       cancel_at = ?8,
       subscription_event_at = ?9
     WHERE id = ?10 AND (subscription_event_at IS NULL OR subscription_event_at <= ?9)`,
    )
    .bind(
      plan,
      sub.customerId,
      sub.subscriptionId,
      sub.status,
      sub.priceId,
      period?.start ?? null,
      period?.end ?? null,
      cancelAt,
      sub.occurredAt,
      userId,
    );
  const results = await db.batch([adjust, grant]);
  return results[1]?.meta.changes === 1;
}

/**
 * Returns the account to Free with the ended subscription's state. Only the
 * mirrored subscription (or any, while none is mirrored) can end the plan. False
 * when a newer event got there first or another subscription is mirrored.
 */
export async function revokePlan(db: D1Database, userId: string, sub: MirroredSubscription): Promise<boolean> {
  const changes = await run(
    db,
    `UPDATE users SET
       plan = 'free',
       paddle_customer_id = ${adoptCustomerSql('?1', '?6')},
       paddle_subscription_id = ?2,
       subscription_status = ?3,
       subscription_price_id = ?4,
       period_start = NULL,
       period_end = NULL,
       cancel_at = NULL,
       subscription_event_at = ?5
     WHERE id = ?6
       AND (paddle_subscription_id IS NULL OR paddle_subscription_id = ?2)
       AND (subscription_event_at IS NULL OR subscription_event_at <= ?5)`,
    sub.customerId,
    sub.subscriptionId,
    sub.status,
    sub.priceId,
    sub.occurredAt,
    userId,
  );
  return changes === 1;
}
