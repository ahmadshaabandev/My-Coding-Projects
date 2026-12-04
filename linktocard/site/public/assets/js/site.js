// Loaded on every page: copy buttons, the current nav link, the signed-in header, and the docs menu.

async function copyFrom(button) {
  const source = button.dataset.copyTarget
    ? document.querySelector(button.dataset.copyTarget)
    : button.parentElement.querySelector('code');
  if (!source) return;
  const label = button.textContent;
  try {
    await navigator.clipboard.writeText(source.textContent);
    button.textContent = 'Copied';
  } catch {
    button.textContent = 'Press Ctrl+C';
    const range = document.createRange();
    range.selectNodeContents(source);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }
  setTimeout(() => {
    button.textContent = label;
  }, 1600);
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-copy], [data-copy-target]');
  if (button) copyFrom(button);
});

for (const link of document.querySelectorAll('.site-nav > a[href]:not(.btn)')) {
  const path = new URL(link.href).pathname;
  if (location.pathname === path || location.pathname.startsWith(`${path}/`)) link.setAttribute('aria-current', 'page');
}

// Signed in, the header offers "Dashboard" and "Sign out" instead of "Sign in" and "Start free", and the
// footer drops its links to /login. Every page is the same cached HTML for everyone, so the header asks
// GET /auth/session (never cached; no database read without the session cookie) and the signed-in
// controls ship hidden (data-signed-in, site/partials/header.html). Without JavaScript, or without a
// clear answer, the page stays as built: signed out. The dashboard switches the header itself, at once.
// "Dashboard" stays hidden on the dashboard itself (marked as the current page above): there it would
// only point to the page, and the header keeps the three items that fit the narrowest phones.
function showSignedIn(signedIn) {
  const show = (node, shown) => {
    if (node.hidden === shown) node.hidden = !shown;
  };
  for (const link of document.querySelectorAll('.site-header a[href="/login"], .site-footer a[href="/login"]')) show(link.closest('li') ?? link, !signedIn);
  for (const control of document.querySelectorAll('.site-header [data-signed-in]')) show(control, signedIn && control.getAttribute('aria-current') !== 'page');
}

function checkSession() {
  fetch('/auth/session', { credentials: 'same-origin', cache: 'no-store' })
    .then((response) => (response.ok ? response.json() : null))
    .then((answer) => {
      if (typeof answer?.signed_in === 'boolean') showSignedIn(answer.signed_in);
    })
    .catch(() => {
      // A network error leaves the header as it is.
    });
}

if (document.querySelector('.site-header [data-signed-in]')) {
  checkSession();
  // A page brought back from the back/forward cache shows what it showed when it was left: ask again.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) checkSession();
  });
}

// "Sign out", as the dashboard always did it: end the session, then go to the home page either way.
document.addEventListener('click', async (event) => {
  const control = event.target.closest('[data-sign-out]');
  if (!control || control.getAttribute('aria-busy') === 'true') return;
  control.setAttribute('aria-busy', 'true');
  try {
    await fetch('/auth/logout', { method: 'POST', credentials: 'same-origin' });
  } catch {
    // Signed out or not, the home page below asks again and shows the truth.
  } finally {
    location.assign('/');
  }
});

// The docs sidebar is a <details> that ships open, so it works without JavaScript.
// Here it becomes a menu: closed on small screens, always open beside the text on wide ones.
const docsMenu = document.querySelector('.docs-menu');
if (docsMenu) {
  const wide = window.matchMedia('(min-width: 60.01rem)');
  const sync = () => {
    docsMenu.open = wide.matches;
  };
  wide.addEventListener('change', sync);
  sync();
}

// Sentences that say something can be bought end with a note that ships hidden
// (data-checkout-closed, scripts/build-site.ts). Checkout is a switch of the server, so the
// note is shown here while GET /api/config reports no Paddle configuration: the same test the
// pricing page uses for its "Coming soon" buttons. A page without such a note asks nothing.
const closedNotes = document.querySelectorAll('[data-checkout-closed]');
if (closedNotes.length > 0) {
  fetch('/api/config', { credentials: 'same-origin' })
    .then((response) => (response.ok ? response.json() : null))
    .then((config) => {
      // feature:whop
      // A Whop checkout counts as open too (checkoutIsOpen in checkout.js, not imported here so that
      // every page keeps loading this one script).
      if (config?.whop) return;
      // /feature:whop
      if (config && !config.paddle) {
        for (const note of closedNotes) note.hidden = false;
      }
    })
    .catch(() => {
      // Without an answer the page stays as built.
    });
}
