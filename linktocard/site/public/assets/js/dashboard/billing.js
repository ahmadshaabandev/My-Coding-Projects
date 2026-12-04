// The plan card on the overview: usage meter, what the plan includes, and the
// billing actions. New subscriptions and top-ups go through Paddle's overlay
// checkout; plan changes and the customer portal go through the API.
import { canBuyTopUp, checkoutAction, openCheckout, recallCheckout, rememberCheckout } from '../checkout.js';
import { api } from './client.js';
import { alertBox, button, confirmDialog, errorSlot, h, showError, withBusy } from './dom.js';
import { billingActions, checkoutSettled, checkoutSnapshot, formatCount, formatDate, moreImagesHint, pdfUsageLine, pollUntil, purchaseLine, topupDetails, topupOrderLine, usageView } from './helpers.js';
// feature:whop
// Whop: checkouts on whop.com that the server creates, and the return page's own wording.
import { startWhopCheckout } from '../checkout.js';
import { WHOP_PAYMENTS_CLOSED_HINT, WHOP_PAYMENTS_HINT, portalLabel, whopBillingHint, whopCheckoutSettled, whopReturnBaseline, whopUpgradeNotice } from './helpers.js';
// /feature:whop

const planOf = (config, id) => config.plans.find((plan) => plan.id === id);
const priceLine = (plan) => `$${plan.price_usd} a month, ${formatCount(plan.monthly_images)} images`;

/** Without a stored snapshot (session storage is blocked) the return page assumes a first subscription, as before. */
const UNKNOWN_CHECKOUT = { item: 'starter', plan: 'free', topup_remaining: 0 };

/**
 * After Paddle sends the customer back (/dashboard?checkout=success): waits
 * for the webhook to change the account, for about 30 s, and says what
 * happened either way.
 */
export function checkoutReturnNotice(ctx) {
  // feature:whop
  if (ctx.whopReturn) return whopReturnNotice(ctx, ctx.whopReturn);
  // /feature:whop
  const before = recallCheckout() ?? UNKNOWN_CHECKOUT;
  const notice = alertBox('info', 'Thanks! Paddle confirmed the checkout. Updating your account…');
  pollUntil(
    () => api.get('/api/me'),
    (me) => checkoutSettled(before, me),
  ).then(
    async ({ value: me, settled }) => {
      if (!settled) {
        notice.className = 'alert alert-warn';
        notice.textContent = `Paddle confirmed the checkout, but your account has not been updated yet. It usually takes a few seconds: reload this page in a minute. If nothing has changed by then, email ${ctx.config.support_email}.`;
        return;
      }
      const message =
        before.item === 'topup'
          ? `Your top-up arrived: ${formatCount(me.usage.topup_remaining)} top-up images are ready.`
          : `You are now on the ${planOf(ctx.config, me.user.plan)?.name ?? me.user.plan} plan.`;
      ctx.setMe(me);
      ctx.reload({ notice: alertBox('ok', message) });
    },
    (failure) => {
      notice.className = 'alert alert-danger';
      notice.textContent = failure.message;
    },
  );
  return notice;
}

// feature:whop
/** What the overview says while it waits for Whop's webhook, by the status Whop sent back (whopReturnStatus). */
const WHOP_WAITING = {
  success: 'Whop reports the payment went through. Updating your account…',
  pending: 'Checking your purchase…',
};

/**
 * After Whop sends the buyer back (/dashboard?checkout=whop&item=...&status=...). A failed or canceled
 * checkout charged nothing and is said so at once. Otherwise the page waits for the webhook to change
 * the account, for about 30 s, and says what happened either way, without claiming that Whop confirmed
 * anything: the status in the address is not proof of a payment, and the page never grants anything.
 */
function whopReturnNotice(ctx, { status, item }) {
  // Read (and so cleared) in every case, so a later return page does not wait for this checkout.
  const snapshot = recallCheckout();
  if (status === 'failed') {
    return alertBox('danger', "The payment didn't go through, and you weren't charged. You can try again from the ", h('a', { href: '/pricing' }, 'pricing page'), '.');
  }
  if (status === 'canceled') return alertBox('info', "Checkout was canceled. You weren't charged.");
  const before = whopReturnBaseline(snapshot, item, ctx.me, { validDays: ctx.config.topup?.valid_days });
  const notice = alertBox('info', WHOP_WAITING[status] ?? WHOP_WAITING.pending);
  pollUntil(
    () => api.get('/api/me'),
    (me) => whopCheckoutSettled(before, me),
  ).then(
    ({ value: me, settled }) => {
      if (!settled) {
        notice.className = 'alert alert-warn';
        notice.textContent = `If you completed the payment, your account updates within a minute or two: reload this page. If nothing changes, email ${ctx.config.support_email}.`;
        return;
      }
      const message =
        before.item === 'topup'
          ? `Your top-up arrived: ${formatCount(me.usage.topup_remaining)} top-up images are ready.`
          : `You are now on the ${planOf(ctx.config, me.user.plan)?.name ?? me.user.plan} plan.`;
      ctx.setMe(me);
      ctx.reload({ notice: alertBox('ok', message) });
    },
    (failure) => {
      notice.className = 'alert alert-danger';
      notice.textContent = failure.message;
    },
  );
  return notice;
}

// /feature:whop
function usageBlock(ctx) {
  const { usage, topups } = ctx.me;
  const purchases = ctx.me.purchases ?? [];
  const view = usageView(usage);
  const reset = formatDate(usage.period_end);
  const pdfLine = pdfUsageLine(usage, ctx.config);
  const actions = billingActions(ctx.me.user, ctx.config);
  // A top-up is named only where one is in play: its button is offered below, or the account holds a balance.
  const topUpInPlay = usage.topup_remaining > 0 || actions.some((action) => action.type === 'checkout' && action.item === 'topup');
  const meter = h('progress', {
    class: `meter${view.level === 'ok' ? '' : ` meter-${view.level}`}`,
    max: usage.limit,
    value: Math.min(usage.used, usage.limit),
    'aria-label': `${formatCount(usage.used)} of ${formatCount(usage.limit)} images used this period`,
  });
  return h(
    'div',
    { class: 'usage-body' },
    h('p', { class: 'usage-figure' }, h('strong', {}, formatCount(usage.remaining)), h('span', {}, usage.remaining === 1 ? 'image left this period' : 'images left this period')),
    meter,
    h('p', { class: 'usage-line' }, h('span', {}, `${formatCount(usage.used)} of ${formatCount(usage.limit)} used`), h('span', {}, `Resets ${reset}`)),
    // PDFs separately: how many, and how many of the used images they took (only when /api/me sends usage.pdf).
    pdfLine ? h('p', { class: 'usage-pdf' }, pdfLine) : null,
    // Each top-up that can still be used, on its own row, then which images pay first.
    topups.map((topup) => h('p', { class: 'usage-topups' }, h('strong', {}, 'Top-up:'), ` ${topupDetails(topup)}`)),
    topups.length > 0 ? h('p', { class: 'hint' }, topupOrderLine(usage, ctx.me.user.plan, ctx.config)) : null,
    view.exhausted
      ? alertBox('danger', h('strong', {}, 'This period\'s images are used up. '), `New cards answer with an error until ${reset}. Cards that were already rendered keep working.`)
      : view.level === 'warn'
        ? alertBox('warn', `You have used ${view.percent}% of this period's images. When they run out, new cards answer with an error until ${reset}.${moreImagesHint(actions)}`)
        : null,
    usage.watermark
      ? h('p', { class: 'hint' }, `Cards made on the Free plan carry a small Link To Card mark in the corner. Paid plans remove it.${topUpInPlay ? ' A top-up adds images: the mark stays.' : ''}`)
      : null,
    // Every top-up bought, used up or not: the day, the images, the amount and the payment reference (no card details).
    purchases.length > 0 ? h('p', { class: 'kicker' }, 'Purchase history') : null,
    purchases.map((purchase) => h('p', { class: 'usage-pdf' }, purchaseLine(purchase))),
  );
}

function billingBlock(ctx, { primary }) {
  const { user } = ctx.me;
  const { config } = ctx;
  const actions = billingActions(user, config);
  if (actions.length === 0) {
    return h('p', { class: 'alert alert-info', role: 'note' }, `Paid plans and top-ups are coming soon, so there is nothing to buy here yet. Need more images? Email ${config.support_email}.`);
  }
  // feature:whop
  // What a Whop checkout says when the server answers that checkout is closed here (503).
  const CHECKOUT_CLOSED = `Paid plans and top-ups are coming soon, so there is nothing to buy here yet. Need more images? Email ${config.support_email}.`;
  // /feature:whop
  const error = errorSlot();
  const status = h('p', { class: 'alert alert-info', role: 'status', hidden: true });
  const starter = planOf(config, 'starter');
  const pro = planOf(config, 'pro');

  async function checkout(item, control) {
    error.hidden = true;
    // feature:whop
    if (config.whop) return whopCheckout(item, control);
    // /feature:whop
    const action = checkoutAction({ item, user, config, origin: location.origin });
    if (action.type === 'message') return showError(error, action);
    if (action.type === 'redirect') return location.assign(action.url);
    rememberCheckout(checkoutSnapshot(item, ctx.me));
    try {
      await withBusy(control, () => openCheckout(action));
    } catch (failure) {
      showError(error, failure);
    }
  }

  // feature:whop
  // A Whop checkout from the dashboard: Starter -> Pro asks first (a new Pro membership; the Starter one ends at
  // the end of its period), then the snapshot, then the server's checkout link on whop.com. The server decides what
  // may be bought (it refuses, e.g., the plan the account is already on) and puts the account in signed metadata.
  async function whopCheckout(item, control) {
    const replaces = actions.some((action) => action.type === 'checkout' && action.item === item && action.replaces);
    if (replaces) {
      const pro = planOf(config, item);
      const confirmed = await confirmDialog({ title: `Upgrade to ${pro?.name ?? item}?`, body: whopUpgradeNotice(config), confirmLabel: 'Continue to checkout', danger: false });
      if (!confirmed) return;
    }
    rememberCheckout(checkoutSnapshot(item, ctx.me));
    const outcome = await withBusy(control, () => startWhopCheckout(item));
    if (outcome.type === 'navigate' || outcome.type === 'redirect') return location.assign(outcome.url);
    showError(error, { message: outcome.type === 'closed' ? CHECKOUT_CLOSED : outcome.message });
  }

  // /feature:whop
  async function changePlan(target, control) {
    const plan = planOf(config, target);
    const current = planOf(config, user.plan);
    const upgrade = plan.price_usd > (current?.price_usd ?? 0);
    // Same rule as upgradeAddsImages on the server: switching back up after a
    // downgrade that kept this period's images adds nothing and is not billed.
    const { usage } = ctx.me;
    const start = Date.parse(usage.period_start);
    const end = Date.parse(usage.period_end);
    const now = Date.now();
    const prorated =
      current && end > start && now >= start && now < end
        ? plan.monthly_images - Math.trunc(((plan.monthly_images - current.monthly_images) * (now - start)) / (end - start))
        : Infinity;
    const charged = upgrade && prorated > usage.limit;
    const confirmed = await confirmDialog({
      title: `Switch to ${plan.name}?`,
      body: charged
        ? `Your subscription changes to ${plan.name} (${priceLine(plan)}) right away. Paddle charges the difference for the rest of this billing period now, and this period's images grow in proportion to the time that is left.`
        : upgrade
          ? `Your subscription changes to ${plan.name} (${priceLine(plan)}) right away. Nothing is charged for the change: this billing period already has ${formatCount(usage.limit)} images, and the ${plan.name} price applies from your next renewal.`
          : `Your subscription changes to ${plan.name} (${priceLine(plan)}) at once. Nothing is charged or refunded for the change: you keep the images of this billing period, and the ${plan.name} price applies from your next renewal.`,
      confirmLabel: `Switch to ${plan.name}`,
      danger: false,
    });
    if (!confirmed) return;
    error.hidden = true;
    try {
      await withBusy(control, async () => {
        await api.post('/api/billing/change-plan', { plan: target });
        status.textContent = `Switching to ${plan.name}…`;
        status.hidden = false;
        const { value: me, settled } = await pollUntil(
          () => api.get('/api/me'),
          (next) => next.user.plan === target,
        );
        if (!settled) {
          status.textContent = `Paddle accepted the change to ${plan.name}, but your account has not been updated yet. Reload this page in a minute.`;
          return;
        }
        ctx.setMe(me);
        ctx.reload({ notice: alertBox('ok', `You are now on the ${plan.name} plan.`) });
      });
    } catch (failure) {
      status.hidden = true;
      showError(error, failure);
    }
  }

  async function portal(control) {
    error.hidden = true;
    try {
      const { url } = await withBusy(control, () => api.post('/api/billing/portal'));
      location.assign(url);
    } catch (failure) {
      showError(error, failure);
    }
  }

  const controls = actions.map((action, index) => {
    const variant = primary && index === 0 ? 'primary' : 'secondary';
    // feature:whop
    // Whop sells here, its checkout open or not (config.whop is null while it is closed): a Whop member's portal is their membership.
    if (action.type === 'portal' && (config.whop || config.billing?.provider === 'whop')) return button(portalLabel(user), { variant, onclick: (event) => portal(event.currentTarget) });
    // /feature:whop
    if (action.type === 'portal') return button('Manage billing', { variant, onclick: (event) => portal(event.currentTarget) });
    if (action.type === 'change-plan') {
      return button(`Switch to ${planOf(config, action.plan).name}`, { variant, onclick: (event) => changePlan(action.plan, event.currentTarget) });
    }
    const label = action.item === 'topup' ? 'Buy top-up' : `Upgrade to ${planOf(config, action.item).name}`;
    return button(label, { variant, 'data-checkout': action.item, onclick: (event) => checkout(action.item, event.currentTarget) });
  });

  // Which images pay first is said once on the card: above, next to the top-ups the account holds, or here.
  const order = ctx.me.topups.length > 0 ? '' : ` ${topupOrderLine(ctx.me.usage, user.plan, config)}`;
  const topUp = `A top-up is ${formatCount(config.topup.images)} extra images for $${config.topup.price_usd}, valid for ${config.topup.valid_days} days. It is a one-time payment that you start yourself.`;
  // On Free the top-up sits next to the upgrades, so the text says what it does not change.
  const explain =
    user.plan === 'free'
      ? `${starter.name}: ${priceLine(starter)}. ${pro.name}: ${priceLine(pro)}. No watermark on either.${canBuyTopUp(config, user.plan) ? ` ${topUp} It does not change your plan: you stay on Free, and cards keep the corner mark.${order}` : ''}`
      : `${topUp}${order}`;

  // feature:whop
  if (config.whop) {
    const hint = whopBillingHint(user);
    return h(
      'div',
      { class: 'billing stack' },
      h('div', { class: 'cluster' }, controls),
      h('p', { class: 'hint' }, `${explain} ${WHOP_PAYMENTS_HINT} `, h('a', { href: '/pricing' }, 'Compare plans')),
      hint ? h('p', { class: 'hint' }, hint) : null,
      status,
      error,
    );
  }
  // Whop sells here but its checkout is closed (CHECKOUT_ENABLED off, or a Whop secret missing): the only button is
  // the portal of a Whop member or buyer. Nothing is offered to start, and nothing is added at a checkout.
  if (config.billing?.provider === 'whop') {
    return h('div', { class: 'billing stack' }, h('div', { class: 'cluster' }, controls), h('p', { class: 'hint' }, `${WHOP_PAYMENTS_CLOSED_HINT} `, h('a', { href: '/pricing' }, 'Compare plans')), status, error);
  }
  // /feature:whop
  return h(
    'div',
    { class: 'billing stack' },
    h('div', { class: 'cluster' }, controls),
    h('p', { class: 'hint' }, `${explain} Payments are handled by Paddle, which adds any tax at checkout. `, h('a', { href: '/pricing' }, 'Compare plans')),
    status,
    error,
  );
}

function subscriptionBadges(user) {
  const subscription = user.subscription;
  if (!subscription) return [];
  const badges = [];
  if (subscription.status === 'past_due') badges.push(h('span', { class: 'badge badge-danger' }, 'Payment past due'));
  if (subscription.status === 'trialing') badges.push(h('span', { class: 'badge badge-ok' }, 'Trial'));
  if (subscription.cancel_at) badges.push(h('span', { class: 'badge badge-warn' }, `Ends ${formatDate(subscription.cancel_at)}`));
  else if (subscription.period_end && user.plan !== 'free') badges.push(h('span', { class: 'badge' }, `Renews ${formatDate(subscription.period_end)}`));
  return badges;
}

/** The plan card. `primary`: whether its first billing button is the screen's primary action. */
export function planCard(ctx, { primary }) {
  const { user } = ctx.me;
  const plan = planOf(ctx.config, user.plan);
  return h(
    'section',
    { class: 'card usage', id: 'billing', 'aria-labelledby': 'usage-title', tabindex: '-1' },
    h(
      'div',
      { class: 'usage-head' },
      h('div', {}, h('p', { class: 'kicker' }, 'Your plan'), h('h2', { id: 'usage-title' }, plan?.name ?? user.plan)),
      h('div', { class: 'usage-badges' }, subscriptionBadges(user)),
    ),
    usageBlock(ctx),
    h('hr', { class: 'rule' }),
    billingBlock(ctx, { primary }),
  );
}
