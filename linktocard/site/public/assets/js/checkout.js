// Paddle overlay checkout, shared by the pricing page and the dashboard.
// Paddle.js is loaded only when
// a signed-in visitor actually starts a checkout.
// feature:whop
// A deployment that sells through Whop (GET /api/config has a `whop` block and no `paddle` one)
// opens no overlay: the server creates a Whop checkout (POST /api/billing/checkout) and the page goes
// to the whop.com link it answers. These lines are published only by a site build with the "whop"
// feature (scripts/build-site.ts); every Paddle branch below is unchanged.
// /feature:whop

const PADDLE_JS = 'https://cdn.paddle.com/paddle/v2/paddle.js';

/**
 * Decides what a click on a checkout button does. Pure, so the rules are testable:
 *   signed out                      -> sign in first, then come back and open the checkout
 *   already on a paid plan          -> change plan in the dashboard (never a second subscription)
 *   top-up on a plan without them   -> explain (plans.ts decides; today every plan can buy one)
 *   Paddle not configured           -> explain
 *   otherwise                       -> open the overlay checkout
 */
export function checkoutAction({ item, user, config, origin }) {
  if (!user) return { type: 'redirect', url: `/login?next=/pricing${encodeURIComponent(`?checkout=${item}`)}` };
  const paid = Boolean(user.plan) && user.plan !== 'free';
  if (item !== 'topup' && paid) return { type: 'redirect', url: '/dashboard#billing' };
  if (item === 'topup' && !canBuyTopUp(config, user.plan)) return { type: 'message', message: topUpPlansMessage(config) };
  // feature:whop
  // Whop: the same rules as above, then a checkout that the server creates (startWhopCheckout).
  if (config?.whop) return { type: 'whop', item };
  // /feature:whop
  const paddle = config?.paddle;
  const priceId = paddle?.prices?.[item];
  if (!paddle?.client_token || !priceId) return { type: 'message', message: 'Checkout is not configured yet.' };
  return {
    type: 'checkout',
    environment: paddle.environment,
    token: paddle.client_token,
    options: {
      items: [{ priceId, quantity: 1 }],
      customer: { email: user.email },
      customData: { user_id: user.id },
      settings: { displayMode: 'overlay', successUrl: `${origin}/dashboard?checkout=success` },
    },
  };
}

/**
 * Whether an account on this plan can buy a top-up: `top_ups` of its plan in /api/config, which
 * reads src/billing/plans.ts. An account without a plan name counts as Free. A plan the config
 * does not list cannot.
 */
export function canBuyTopUp(config, planId) {
  const id = planId || 'free';
  return (config?.plans ?? []).some((plan) => plan.id === id && plan.top_ups === true);
}

/** Says which plans can buy a top-up, by the names in /api/config. */
function topUpPlansMessage(config) {
  const names = (config?.plans ?? []).filter((plan) => plan.top_ups).map((plan) => plan.name);
  if (names.length === 0) return 'Top-ups are not available.';
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `Top-ups are available on the ${list} plan${names.length === 1 ? '' : 's'}.`;
}

/* ------------------------------------------------------------------ */
/* What a checkout was for, kept for the page Paddle sends the customer back to */
/* ------------------------------------------------------------------ */

const CHECKOUT_MEMO = 'ltc:checkout';

/** What to remember before a checkout opens, so the return page knows what "done" looks like. */
export function checkoutSnapshot(item, me) {
  return { item, plan: me.user.plan, topup_remaining: me.usage.topup_remaining };
}

/**
 * Stores the snapshot for /dashboard?checkout=success. The pricing page and the dashboard both
 * call it: without it the return page would wait for a plan change after a top-up, which never
 * comes for an account that stays on its plan. `storage` is for tests; the browser's
 * sessionStorage is read inside the try, because touching it can throw where storage is blocked.
 */
export function rememberCheckout(snapshot, storage) {
  try {
    (storage ?? sessionStorage).setItem(CHECKOUT_MEMO, JSON.stringify(snapshot));
  } catch {
    // Without storage the return page falls back to its default (dashboard/billing.js).
  }
}

/** The stored snapshot, read once, or null when there is none. */
export function recallCheckout(storage) {
  try {
    const store = storage ?? sessionStorage;
    const snapshot = JSON.parse(store.getItem(CHECKOUT_MEMO) ?? 'null');
    store.removeItem(CHECKOUT_MEMO);
    if (snapshot && typeof snapshot === 'object') return snapshot;
  } catch {
    // Fall through.
  }
  return null;
}

function loadPaddle() {
  if (window.Paddle) return Promise.resolve(window.Paddle);
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = PADDLE_JS;
    script.onload = () => (window.Paddle ? resolve(window.Paddle) : reject(new Error('Paddle.js did not load.')));
    script.onerror = () => reject(new Error('Paddle.js could not be loaded. Check your connection or content blocker.'));
    document.head.append(script);
  });
}

let initialized = false;

/**
 * Loads Paddle.js and initializes it once (live is Paddle.js's default; only the
 * sandbox is switched on explicitly). Rejects when Paddle.js cannot be loaded.
 *
 * No pwCustomer: Paddle Retain is not used. On live accounts Paddle.js still tries
 * to load Retain's script (public.profitwell.com); the site's Content-Security-Policy
 * blocks it, so nothing about visitors is sent there.
 */
export async function readyPaddle({ environment, token }) {
  const Paddle = await loadPaddle();
  if (!initialized) {
    if (environment === 'sandbox') Paddle.Environment.set('sandbox');
    Paddle.Initialize({ token });
    initialized = true;
  }
  return Paddle;
}

/** Opens the overlay for a `checkout` action from checkoutAction(). Rejects when Paddle.js cannot be loaded. */
export async function openCheckout(action) {
  const Paddle = await readyPaddle(action);
  Paddle.Checkout.open(action.options);
}
// feature:whop

/* ------------------------------------------------------------------ */
/* Whop: a checkout the server creates, on whop.com                    */
/* ------------------------------------------------------------------ */

/**
 * Whether GET /api/config says anything can be bought here: Paddle's overlay (`paddle`) or a Whop
 * checkout (`whop`). Each is null while that provider's checkout is closed on this deployment.
 */
export function checkoutIsOpen(config) {
  return Boolean(config && (config.paddle || config.whop));
}

/** What the page says when a Whop checkout could not be started for a reason the server did not explain. */
export const WHOP_CHECKOUT_FAILED = 'Checkout could not start. Try again in a moment.';

/** The hosts a Whop checkout link may point at: Whop's live site and its sandbox (src/billing/whop.ts checks the same). */
const WHOP_HOSTS = ['whop.com', 'sandbox.whop.com'];

/** True for an https link to Whop's own site, the only place this page sends a buyer. */
export function isWhopCheckoutUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && WHOP_HOSTS.includes(parsed.hostname) && parsed.port === '' && parsed.username === '' && parsed.password === '';
  } catch {
    return false;
  }
}

/**
 * What an answer of POST /api/billing/checkout means for the page. Pure, so the rules are testable:
 *   200 with a whop.com link   -> go there (`navigate`)
 *   401                        -> sign in first, then come back to this checkout (`redirect`)
 *   400 or 409                 -> the server's own explanation (`message`), e.g. "You are already on the Pro plan."
 *   503                        -> checkout is closed here (`closed`): the page shows its Coming soon state
 *   anything else              -> WHOP_CHECKOUT_FAILED (`message`)
 */
export function whopCheckoutOutcome(status, body, item) {
  if (status >= 200 && status < 300) {
    return typeof body?.url === 'string' && isWhopCheckoutUrl(body.url) ? { type: 'navigate', url: body.url } : { type: 'message', message: WHOP_CHECKOUT_FAILED };
  }
  if (status === 401) return { type: 'redirect', url: `/login?next=/pricing${encodeURIComponent(`?checkout=${item}`)}` };
  if ((status === 400 || status === 409) && typeof body?.error?.message === 'string') return { type: 'message', message: body.error.message };
  if (status === 503) return { type: 'closed' };
  return { type: 'message', message: WHOP_CHECKOUT_FAILED };
}

/**
 * Asks the server for a Whop checkout of `item` ("starter", "pro" or "topup") and resolves to
 * whopCheckoutOutcome() of its answer; never rejects. The caller takes the checkoutSnapshot first
 * (rememberCheckout), so the page Whop sends the buyer back to knows what to wait for. The server
 * puts the account's id and email into the checkout's signed metadata and decides what may be bought;
 * nothing is granted until Whop's webhook says so. `fetchImpl` is for tests.
 */
export async function startWhopCheckout(item, fetchImpl) {
  let response;
  try {
    response = await (fetchImpl ?? fetch)('/api/billing/checkout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ item }),
    });
  } catch {
    return { type: 'message', message: WHOP_CHECKOUT_FAILED };
  }
  let body = null;
  try {
    body = await response.json();
  } catch {
    // Not JSON (a proxy or platform error page): the status alone decides.
  }
  return whopCheckoutOutcome(response.status, body, item);
}

/**
 * What Whop's `status` parameter on the return page means (/dashboard?checkout=whop&item=...&status=...),
 * read case-insensitively. Whop documents succeeded, failed and canceled for its embedded checkout and
 * nothing for the hosted one, where "success" has been reported, so near spellings count too. Anything
 * else, or none, is "pending": the page then waits for the webhook like after a success, without
 * saying that the payment went through. Only the webhook changes the account, never this page.
 */
export function whopReturnStatus(value) {
  const status = String(value ?? '').trim().toLowerCase();
  if (['succeeded', 'success', 'paid', 'completed'].includes(status)) return 'success';
  if (['failed', 'error', 'declined'].includes(status)) return 'failed';
  if (['canceled', 'cancelled'].includes(status)) return 'canceled';
  return 'pending';
}

/**
 * The Whop return in a page's query string, or null when the page is not one: { status, item }, with
 * status from whopReturnStatus() and item "starter", "pro", "topup" or null when the query names none.
 */
export function whopCheckoutReturn(search) {
  const query = new URLSearchParams(search);
  if (query.get('checkout') !== 'whop') return null;
  const item = query.get('item');
  return { status: whopReturnStatus(query.get('status')), item: ['starter', 'pro', 'topup'].includes(item) ? item : null };
}
// /feature:whop
