// The header's signed-in state, on every page. site/layouts/base.html loads this script early in <head> (async, next
// to a preload of the same request), so the answer usually comes before the header is drawn.
//
// Signed in, the header offers "Dashboard" and "Sign out" instead of "Sign in" and "Start free", and the footer drops
// its links to /login. Every page is the same cached HTML for everyone, so this script asks GET /auth/session (never
// cached; no database read without the session cookie) and the signed-in controls ship hidden (data-signed-in,
// site/partials/header.html). "Sign out" itself is site.js's.
//
// The page starts as <html data-session="pending">: while it is, site.css keeps the header's "Sign in" and "Start
// free" invisible, their space kept so that nothing moves, for at most 3 seconds, and then shows them as built whatever
// happened here (a slow or blocked request, this script not loaded). A clear answer sets "in" or "out" once the header
// shows it. A failed request, an answer that is not a clear true or false, or no answer within 10 seconds sets
// "unknown" and leaves the page as built: signed out. At 10 seconds the request is aborted, and the preload's <link>
// taken out, so that it no longer holds a connection. Without JavaScript, noscript.css shows the links at once.
//
// A classic script, with no import or export, that Safari 15 runs. It can run before <body> is parsed: an answer that
// comes first waits for the header. "Dashboard" stays hidden on the dashboard itself: there it would only point to
// the page, and the header keeps the three items that fit the narrowest phones (the dashboard shows "Sign out" at once
// itself, dashboard.js). This script may run before site.js marks the current link, so it reads the address itself.
(() => {
  /** How long the header waits for GET /auth/session before the request is aborted and the page stays as built. */
  const TIME_LIMIT_MS = 10000;
  const root = document.documentElement;
  /** The number of the latest question: an answer to an earlier one changes nothing. */
  let asked = 0;

  /** A link to the page being shown, as site.js marks the current link (aria-current). */
  function isCurrentPage(control) {
    if (control.getAttribute('aria-current') === 'page') return true;
    if (!control.hasAttribute('href')) return false;
    const path = new URL(control.href).pathname;
    return location.pathname === path || location.pathname.startsWith(`${path}/`);
  }

  function showSignedIn(signedIn) {
    const show = (node, shown) => {
      if (node.hidden === shown) node.hidden = !shown;
    };
    for (const link of document.querySelectorAll('.site-header a[href="/login"], .site-footer a[href="/login"]')) show(link.closest('li') ?? link, !signedIn);
    for (const control of document.querySelectorAll('.site-header [data-signed-in]')) show(control, signedIn && !isCurrentPage(control));
  }

  /** Shows what question `run` found: 'in', 'out', or 'unknown' (no clear answer). */
  function settle(run, found) {
    const apply = () => {
      if (run !== asked) return;
      if (found === 'unknown') {
        // The header stays as it is: as built after the first question, as the last answer showed it after a
        // back/forward-cache restore. Only the wait ends.
        if (root.getAttribute('data-session') === 'pending') root.setAttribute('data-session', 'unknown');
        return;
      }
      showSignedIn(found === 'in');
      root.setAttribute('data-session', found);
    };
    // The header comes first in <body>, and its last control is "Sign out": once that is parsed, so is the header.
    if (document.readyState !== 'loading' || found === 'unknown' || document.querySelector('.site-header [data-sign-out]')) apply();
    // Before the end of the document, the footer (or the whole header) is not there yet: once it is, apply again.
    if (document.readyState === 'loading' && found !== 'unknown') document.addEventListener('readystatechange', apply, { once: true });
  }

  function ask() {
    asked += 1;
    const run = asked;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
      // Chromium keeps the preload's request open after that abort for as long as its <link> is in the document
      // (measured): taking the link out lets the request go too.
      document.querySelector('link[rel="preload"][href="/auth/session"]')?.remove();
    }, TIME_LIMIT_MS);
    // The same request as the preload in <head> (same address, same-origin credentials), so the browser can use its
    // answer: one request per page view.
    fetch('/auth/session', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then(
        (answer) => {
          clearTimeout(timer);
          settle(run, typeof answer?.signed_in === 'boolean' ? (answer.signed_in ? 'in' : 'out') : 'unknown');
        },
        () => {
          // A network error, a body that is not JSON, or the time limit.
          clearTimeout(timer);
          settle(run, 'unknown');
        },
      );
  }

  ask();
  // A page brought back from the back/forward cache shows what it showed when it was left: ask again.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) ask();
  });
})();
