// The customer dashboard: a small hash-routed app. Each tab is a module under
// ./dashboard/ whose mount(ctx, param, options) resolves to
// { node, focus?, isDirty?, destroy? }. Feature tabs (FEATURE_TABS in ./dashboard/helpers.js)
// appear only while GET /api/config switches them on, and their modules are imported only when
// opened: a site built without the feature does not publish them.
import { LOGIN_URL, api } from './dashboard/client.js';
import { alertBox, button, confirmDialog, h } from './dashboard/dom.js';
import { dashboardTabs, routeFromHash } from './dashboard/helpers.js';
// feature:whop
import { whopCheckoutReturn } from './dashboard/helpers.js';
// /feature:whop
import * as fonts from './dashboard/fonts.js';
import * as keys from './dashboard/keys.js';
import * as overview from './dashboard/overview.js';
import * as renders from './dashboard/renders.js';
import * as sites from './dashboard/sites.js';
import * as templates from './dashboard/templates.js';

/** The Bulk documents tab (feature batch), loaded the first time it opens. */
const bulk = { mount: (...args) => import('./dashboard/bulk.js').then((module) => module.mount(...args)) };

/** The AI images tab (feature ai), loaded the first time it opens. */
const ai = { mount: (...args) => import('./dashboard/ai.js').then((module) => module.mount(...args)) };

const VIEWS = { overview, sites, templates, bulk, ai, keys, fonts, renders };

/** The feature tabs whose module this build publishes: the dashboard page marks each with data-dashboard-tab. */
const publishedTabs = () => [...document.querySelectorAll('[data-dashboard-tab]')].map((node) => node.dataset.dashboardTab);
const baseTitle = document.title;

/**
 * The site's header and footer offer "Sign in" and "Start free"; signed in, the header offers "Dashboard"
 * and "Sign out" instead. Those ship hidden in every page's header (data-signed-in); site.js shows them
 * on the other pages once GET /auth/session answers, and handles "Sign out" everywhere. Here the account
 * is already known, so "Sign out" is shown at once. "Dashboard" stays hidden: it is this page, and the
 * header keeps the three items (Docs, Pricing, Sign out) that fit the narrowest phones.
 */
function adaptChrome() {
  for (const link of document.querySelectorAll('.site-header a[href="/login"], .site-footer a[href="/login"]')) {
    (link.closest('li') ?? link).hidden = true;
  }
  for (const control of document.querySelectorAll('.site-header [data-sign-out]')) control.hidden = false;
}

function start(app, me, config) {
  let checkoutReturn = new URLSearchParams(location.search).get('checkout') === 'success';
  // feature:whop
  // Whop sends the buyer back to /dashboard?checkout=whop&item=<item>, perhaps with its own status=...:
  // the overview then shows what that says (dashboard/billing.js), and the query is dropped as for Paddle.
  const whopReturn = whopCheckoutReturn(location.search);
  if (whopReturn) checkoutReturn = true;
  // /feature:whop
  // The query has done its job; keeping it would repeat the "thanks" notice on every reload.
  if (checkoutReturn) history.replaceState(null, '', `${location.pathname}#overview`);

  const panel = h('div', { class: 'dash-panel', id: 'panel' });
  const shownTabs = dashboardTabs(config, me, publishedTabs());
  const hashRoute = () => routeFromHash(location.hash, shownTabs);
  const tabs = h(
    'nav',
    { class: 'tabs dash-tabs', 'aria-label': 'Dashboard sections' },
    shownTabs.map((tab) => h('a', { class: 'tab', href: `#${tab.id}`, 'data-tab': tab.id }, tab.label)),
  );
  const planBadge = h('span', { class: 'badge badge-accent' });
  const suspended = alertBox(
    'danger',
    h('strong', {}, 'This account is suspended. '),
    `Card URLs and API calls are refused until it is restored. Email ${config.support_email} and we will sort it out.`,
  );

  let current = { route: null, view: null };
  let run = 0;

  const ctx = {
    me,
    config,
    // feature:whop
    /** Whop's return ({ status, item }, whopCheckoutReturn in ./dashboard/helpers.js) when this page is one, else null. */
    whopReturn,
    // /feature:whop
    /** Replaces the account snapshot (after a plan change or a top-up). */
    setMe(next) {
      ctx.me = next;
      syncAccount();
    },
    /** Mounts the current tab again, for example after something was created or deleted. */
    reload: (options) => show(current.route, options),
    /** True once, right after Paddle sent the customer back from a checkout. */
    takeCheckoutReturn() {
      const value = checkoutReturn;
      checkoutReturn = false;
      return value;
    },
  };

  function syncAccount() {
    planBadge.textContent = `${config.plans.find((plan) => plan.id === ctx.me.user.plan)?.name ?? ctx.me.user.plan} plan`;
    suspended.hidden = !ctx.me.user.suspended;
  }

  async function show(route, { focus, ...options } = {}) {
    const mine = ++run;
    current.view?.destroy?.();
    for (const tab of tabs.children) {
      if (tab.dataset.tab !== route.tab) {
        tab.removeAttribute('aria-current');
        continue;
      }
      tab.setAttribute('aria-current', 'page');
      // On a phone the tab strip scrolls sideways: keep the open tab in view without moving the page.
      tabs.scrollLeft = tab.offsetLeft - tabs.offsetLeft - 16;
    }
    document.title = `${shownTabs.find((tab) => tab.id === route.tab).label} · ${baseTitle}`;
    panel.setAttribute('aria-busy', 'true');
    let view = null;
    try {
      view = await VIEWS[route.tab].mount(ctx, route.param, options);
      if (mine !== run) return view.destroy?.();
      panel.replaceChildren(view.node);
    } catch (failure) {
      if (mine !== run || failure.status === 401) return;
      panel.replaceChildren(
        alertBox('danger', h('strong', {}, 'This page could not be loaded. '), failure.message || 'Something went wrong.', ' ', button('Try again', { small: true, onclick: () => show(route) })),
      );
    }
    current = { route, view };
    panel.removeAttribute('aria-busy');
    // After a tab change, focus lands on the new panel's heading so keyboard and screen-reader users start there.
    const selector = typeof focus === 'string' ? focus : (view?.focus ?? (focus ? 'h2' : null));
    const target = selector ? panel.querySelector(selector) : null;
    if (target) {
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      target.focus();
    }
  }

  let restoring = false;
  window.addEventListener('hashchange', async (event) => {
    if (restoring) {
      restoring = false;
      return;
    }
    if (current.view?.isDirty?.()) {
      const leave = await confirmDialog({
        title: 'Leave without saving?',
        body: 'Your changes to this template have not been saved and will be lost.',
        confirmLabel: 'Discard changes',
      });
      if (!leave) {
        restoring = true;
        location.replace(event.oldURL);
        return;
      }
    }
    show(hashRoute(), { focus: true });
  });
  window.addEventListener('beforeunload', (event) => {
    if (current.view?.isDirty?.()) event.preventDefault();
  });

  syncAccount();
  adaptChrome();
  app.replaceChildren(
    h(
      'header',
      { class: 'dash-head' },
      h('h1', {}, 'Dashboard'),
      h('p', { class: 'dash-account' }, h('span', { class: 'dash-email' }, me.user.email), planBadge),
    ),
    suspended,
    tabs,
    panel,
  );
  show(hashRoute());
}

async function boot() {
  const app = document.querySelector('#app');
  app.replaceChildren(h('p', { class: 'dash-loading', role: 'status' }, 'Opening your dashboard…'));
  try {
    const [me, config] = await Promise.all([api.get('/api/me'), api.get('/api/config')]);
    start(app, me, config);
  } catch (failure) {
    // Signed out: client.js is already on its way to the sign-in page.
    if (failure.status === 401) return;
    app.replaceChildren(
      alertBox('danger', h('strong', {}, 'The dashboard could not be opened. '), failure.message || 'Something went wrong.', ' ', button('Try again', { small: true, onclick: () => location.reload() })),
      h('p', { class: 'hint' }, h('a', { href: LOGIN_URL }, 'Sign in again')),
    );
  }
}

boot();
