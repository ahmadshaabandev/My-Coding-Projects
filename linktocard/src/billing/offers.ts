/**
 * What an account is told it can buy when its images run out: the tail of every
 * 402 quota_exceeded message and the offer in the quota emails.
 *
 * Two facts decide it. The plan: every plan below the highest can upgrade, and a
 * plan with `topUps` (src/billing/plans.ts) can buy the manual top-up. The
 * deployment: a top-up is offered only while checkout is open here
 * (CHECKOUT_ENABLED and the values of the provider BILLING_PROVIDER selects:
 * paddleClientConfig or whopCheckoutConfig), so a message never sends anyone to
 * buy what is not on sale yet. While checkout is closed
 * the remedy and the emails of a Free account read exactly as they did before
 * top-ups were opened to the Free plan (owner decision of 2026-11-28).
 *
 * Where a PDF or toolkit 402 says what a block is charged from ("the monthly
 * allowance or from a single top-up"), that follows the plan alone, not this
 * file: a balance an account already holds is used whether or not more can be
 * bought.
 */
import type { Env } from '../types';
import { billingProvider } from './entitlements';
import { paddleClientConfig } from './paddle';
import { PLAN_ORDER, type Plan } from './plans';
import { whopCheckoutConfig } from './whop';

/** True while this deployment sells: checkout is switched on and the selected provider (BILLING_PROVIDER) is configured. */
export function checkoutOpen(env: Env): boolean {
  return billingProvider(env) === 'whop' ? whopCheckoutConfig(env) !== null : paddleClientConfig(env) !== null;
}

/** True when an account on this plan can buy a top-up here, now. */
export function topUpOnSale(env: Env, plan: Pick<Plan, 'topUps'>): boolean {
  return plan.topUps && checkoutOpen(env);
}

/**
 * "upgrade at <pricing>", "buy a top-up at <pricing>", both joined by "or", or null when
 * there is nothing to offer (the highest plan while checkout is closed).
 */
export function quotaRemedy(env: Env, plan: Pick<Plan, 'id' | 'topUps'>): string | null {
  const canUpgrade = PLAN_ORDER.indexOf(plan.id) < PLAN_ORDER.length - 1;
  const parts = [canUpgrade ? 'upgrade' : null, topUpOnSale(env, plan) ? 'buy a top-up' : null].filter((part) => part !== null);
  if (parts.length === 0) return null;
  return `${parts.join(' or ')} at ${env.APP_URL.replace(/\/+$/, '')}/pricing`;
}
