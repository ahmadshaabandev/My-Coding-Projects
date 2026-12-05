// Tool 1, the cover generator: /tools/og-image-generator (site feature "ai").
//
// 1. A free preview: the form plus a Turnstile token -> POST /api/tools/ai/cover-preview, a 600 x 315
//    PNG with the corner mark. A link preview checker can open this page with ?check_id=chk_...: the
//    check's title, description and site name fill the form (the checker leaves them in this tab's
//    sessionStorage), and the preview counts against that page's free preview of the day.
// 2. The full cover, signed in: an optional logo (POST /api/ai/uploads), then POST /api/ai/covers with
//    the preview's background_id, so the cover shows the background that was previewed. It costs one
//    credit and answers the PNG and the meta tags, which the page shows with a copy button.
// 3. A new background: POST /api/ai/covers without background_id, one credit more.
//
// Signed out, "Sign in to get the cover" keeps the preview in sessionStorage and comes back
// here with ?resume=1 after the sign-in link. Text from the visitor and the server is only ever set
// as a value, an attribute or textContent.
//
// Without free previews (GET /api/config ai.free_previews false: the deployment has no Turnstile yet,
// and every free preview would answer 503), the page says so (#ai-no-free), shows no check, and its
// button makes the full cover with credits when signed in (step 3), or leads to the sign-in when not.
// A note beside the paid button says when the credit is used (chargeNote); once a cover is made the
// button reads "Make another", and "New cover" (the same request) is not shown. The buttons' words
// fit a 320 px phone: no label is wider than its card's content box (236 px there, in the form and in
// the result), and the rate-limited "Make it now" fits the alert.
//
// One lock (pageLock) covers every make, preview and paid control, and "Another preview", which would
// hide the result card with the button that says "Looking for it…" and the words beside it: from the
// first tap until its request ends, none of them can send another or take the result off the page. A
// problem of the check that you are a person that comes meanwhile waits for the end (checkProblem), as
// #ai-error may then hold "Make it now". A paid request whose outcome is open (outcomeUnknown:
// no answer, or one that does not say) is not offered again blindly: the account's images are looked
// up for the request's own reference (findMadeImage, request_ref) until the request cannot be running
// any more (lookupWaits, by the clock, so a page whose timers slept stops on time), and the cover it
// made is shown, or the visitor is sent to look in the dashboard. The page keeps a record of the
// request in the history entry it was sent from until it has an answer (pendingPaid), so a reload of
// that entry, or Back or Forward to it, while the request runs leads to the same lookup before the
// paid button is offered again (resumeLookup). Another entry of the page (opened from a link, or an
// earlier one), another tab or another device learns of a running cover request from the server, which
// runs one per account at a time (docs/proposals/2026-12-live-hold.md): when it opens (GET /api/me
// ai_running), it takes that request over as its own record and looks for its cover (EARLIER.open); when
// its tap is refused for it (409 request_in_progress: nothing made or charged), the same (EARLIER.refused).
// A cover found so is said to be the one "you asked for earlier" (earlierFoundNote). A 409 that names
// this page's own reference (its request delivered twice) is the lookup of its own request; a repeat that
// the server answers with the cover the reference already paid for ("replayed") is shown as found. A
// lookup stops early once a look shows the request ended without a cover (findMadeImage). Once a
// lookup ends, found or not, the account is read again, and until it answers no sentence states the
// balance (balanceKnown, refreshAccount); nor does any from the moment a paid request is sent, while its answer is on
// its way and while the page looks, since the request may be charged then.
// The image frame shows the image as it arrives, under a line, and "Load it again" with a link to the file when it is
// slow or does not load; a stuck download is cancelled at 30 s (imageFrame). It shows the cover's smaller display copy
// when the server names one (preview_url); "Open the PNG", the meta tags and the frame's "Open the image" keep the PNG.
// The form's button is printed disabled, so that nothing sends the form natively (a GET to this page, a new history
// entry without the record) before this script handles it; it is enabled only once the record has been looked for
// (the end of start).
// GET /api/config and GET /api/me are asked again a few times when they get no answer that says (OPEN_RETRY_WAITS_MS):
// a config that still does not come shows its problem, not "switched off" (notReached, P3); an account that does not
// come (not a 401) with a record of a paid request in the history entry leaves signed in not known (accountUnknown),
// and the record is looked up all the same, with the paid controls locked (P2).
import {
  API,
  aiCreditsLeft,
  coverPreviewRequest,
  coverRequest,
  cutText,
  el,
  findMadeImage,
  fitImage,
  formValues,
  freePreviewsOn,
  imageFrame,
  isProblem,
  LOOK_TIMEOUT_MS,
  loadAccount,
  loadAiConfig,
  loadMe,
  localTime,
  newRequestRef,
  notReached,
  outcomeUnknown,
  pageLock,
  paidRequest,
  paletteControl,
  pendingPaid,
  problemOf,
  readAccount,
  refusedForRunning,
  request,
  showFreePreviewsOff,
  showFreePreviewsOn,
  showProblem,
  signInHref,
  stillRunningUntil,
  switchedOff,
  tabMemory,
  turnstileWidget,
  uploadImage,
} from './ai-tools.js';

const PAGE = '/tools/og-image-generator';
/** Where a link preview checker leaves the text of its check (og-checker.js rememberCheck). */
export const CHECK_KEY = 'ltc-cover-check';
const STATE_KEY = 'ltc-ai-cover';
const CHECK_ID = /^chk_[0-9a-z]{1,64}$/;

const credits = (count) => `${count.toLocaleString('en-US')} ${count === 1 ? 'credit' : 'credits'}`;

/**
 * When the credit of a cover is used, beside its paid button (owner's request of 2026-12-04). It is taken after the
 * cover is made and stored, in the batch that marks it paid (src/ai/service.ts paidCover, chargeAiImage), and
 * GET /i/ai/ never charges. `made`: a cover was made on this page. `freePreviews`: the note stands in the result,
 * beside "Get the cover" (a preview's full cover) or "New cover" (a new background, which makes the next cover); else
 * beside the form's button, where there is no preview and so no "full" cover to tell from it.
 */
export function chargeNote(count, made, freePreviews = false) {
  if (!made) return `${credits(count)} ${count === 1 ? 'is' : 'are'} used once the ${freePreviews ? 'full cover' : 'cover'} is made. Opening or downloading it is free.`;
  const more = `${count.toLocaleString('en-US')} more ${count === 1 ? 'credit' : 'credits'}`;
  const next = freePreviews ? `A new cover gets a new background and uses ${more}.` : `Each new cover uses ${more}.`;
  return `Your cover is made and ${credits(count)} ${count === 1 ? 'was' : 'were'} used. Opening or downloading it is free. ${next}`;
}

/** The labels of the paid buttons in the result (free previews) and in the rate-limited alert: each fits on a 320 px phone. */
export function resultLabels(count) {
  return { buy: `Get the cover (${credits(count)})`, regenerate: `New cover (${credits(count)})`, direct: `Make it now (${credits(count)})` };
}

/** What the role=status line says once a cover is shown. */
export function readyStatus(count) {
  return `The cover is ready. ${credits(count)} ${count === 1 ? 'was' : 'were'} used.`;
}

/** The paid button's words (labelSubmit): each fits the form card on a 320 px phone. */
export function submitLabel(count, signedIn, made) {
  if (!signedIn) return 'Sign in to make the cover';
  return made ? `Make another (${credits(count)})` : `Make the cover (${credits(count)})`;
}

/** What the tapped control and the note beside it say while the account is looked up for the cover of a request. */
export const LOOKING = { label: 'Looking for it…', note: 'Looking in your account for a cover from your last request.' };

/**
 * The note while the page looks for a cover request this entry did not send, which the server named running (the
 * owner's sentences of 2026-12-05, choice 5.2 (b): "may still be", as a run row left behind by a stopped Worker counts
 * as running for up to 5 minutes). open: the page opened while it runs (GET /api/me ai_running); refused: the server
 * refused this page's tap because it runs (409 request_in_progress), so nothing was made or charged for the tap.
 */
export const EARLIER = {
  open: 'A cover you asked for earlier may still be in progress. Looking in your account for it.',
  refused: 'A cover you asked for earlier may still be in progress, so nothing was made or charged just now. Looking in your account for that cover.',
};

/**
 * The note while the account is looked up (EARLIER[why] for a request taken over, else LOOKING.note), with the time
 * until which the request can still be running (stillRunningUntil). "At the latest": the page stops earlier once a look
 * shows the request ended without a cover (findMadeImage).
 */
export function lookingNote(until, why) {
  const note = why === 'open' || why === 'refused' ? EARLIER[why] : LOOKING.note;
  return until ? `${note} It can still be made until ${until} (your time), and this page keeps looking until then at the latest.` : note;
}

/**
 * The line over a cover found in the account by the reference of the page's last paid request (findMadeImage). True
 * however the page got there: after an answer that did not say, or on a page opened again from its history entry.
 */
export function foundNote(count) {
  return `We looked in your account for the cover of your last request: it was made and charged once (${credits(count)}).`;
}

/** The line over a cover found for a request taken over (EARLIER): the one the visitor asked for earlier (sentence 8). */
export function earlierFoundNote(count) {
  return `We looked in your account for the cover you asked for earlier: it was made and charged once (${credits(count)}).`;
}

/**
 * The problem shown when no cover of a paid request was found by the time the request could no longer be running.
 * `earlier`: a cover made before is still shown on the page, which this sentence is not about. The sentence says "on
 * this page", not "below": the problem shows under the button that was tapped, which is above that cover (the form's
 * button, "Make it now") or below it ("New cover").
 */
export function lostProblem(count, earlier = false) {
  return {
    title: 'We could not tell whether your cover was made.',
    message: `If it was, ${credits(count)} ${count === 1 ? 'was' : 'were'} used and it is listed under Recent AI images in your dashboard. Look there before you try again.${earlier ? ' The cover shown on this page is from an earlier request.' : ''}`,
    action: { text: 'Open Recent AI images', href: '/dashboard#ai' },
  };
}

/**
 * The problem shown when, by the time the request could no longer be running, the last look saw two or more paid covers
 * with the reference of the page's last request (the same request delivered to the server twice, which it does not
 * refuse): `images` are those covers, each charged once with its credits_used. `earlier` as for lostProblem.
 */
export function severalProblem(images, earlier = false) {
  const used = images.reduce((sum, image) => sum + (Number(image.credits_used) || 0), 0);
  return {
    title: `Your last request made ${images.length.toLocaleString('en-US')} covers.`,
    message: `Each was charged once: ${credits(used)} in all. They are listed under Recent AI images in your dashboard.${earlier ? ' The cover shown on this page is from an earlier request.' : ''}`,
    action: { text: 'Open Recent AI images', href: '/dashboard#ai' },
  };
}

/**
 * The meta tags of a cover, as the server writes them (src/ai/service.ts coverMetaTags), for a cover found in the account.
 * Without an alt (a request taken over: its title is not known), the og:image:alt line is left out: empty, it says nothing.
 */
export function coverMetaTags(url, width, height, alt) {
  const attr = (text) => String(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return [
    `<meta property="og:image" content="${attr(url)}">`,
    `<meta property="og:image:width" content="${width}">`,
    `<meta property="og:image:height" content="${height}">`,
    ...(alt ? [`<meta property="og:image:alt" content="${attr(alt)}">`] : []),
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:image" content="${attr(url)}">`,
  ].join('\n');
}

/**
 * The note over the form when a link preview checker opened this page (?check_id=) and this tab does not
 * hold the check's text (the sign-in link opens a new tab). Only the free preview takes the title from the
 * check; without free previews (freePreviewsOn), the full cover needs it typed.
 */
export function checkNote(freePreviews) {
  return freePreviews
    ? 'The text comes from your link preview check. Leave the title empty to use the page’s own title.'
    : 'The text comes from your link preview check. Type the page’s title: the cover needs it.';
}

/** The problem shown when the full cover is asked for with an empty title. */
export function coverTitleProblem(freePreviews) {
  return freePreviews
    ? { title: 'Type the title for the full cover.', message: 'The free preview took it from the check; the full cover needs it in the form.' }
    : { title: 'Type the title for the cover.', message: 'The cover needs the title in the form.' };
}

/** Fills the form from saved values (a check, or the state kept across the sign-in). */
function fill(form, values, palette) {
  for (const name of ['title', 'description', 'site_name', 'url', 'style', 'motif']) {
    const control = form.elements[name];
    if (control && typeof values[name] === 'string' && values[name] !== '') {
      if (control.tagName === 'SELECT' && ![...control.options].some((option) => option.value === values[name])) continue;
      control.value = control.maxLength > 0 ? cutText(values[name], control.maxLength) : values[name];
    }
  }
  if (values.layout === 'center' || values.layout === 'left') {
    for (const radio of form.querySelectorAll('input[name="layout"]')) radio.checked = radio.value === values.layout;
  }
  if (Array.isArray(values.palette)) palette.set(values.palette);
}

export async function start(main) {
  const $ = (id) => document.getElementById(id);
  const form = $('ai-form');
  const submit = $('ai-submit');
  const note = $('ai-charge-note');
  const errorBox = $('ai-error');
  const status = $('ai-status');
  const result = $('ai-result');
  const resultTitle = $('ai-result-title');
  const image = $('ai-image');
  const resultError = $('ai-result-error');
  const buy = $('ai-buy');
  const signin = $('ai-signin');
  const regenerate = $('ai-regenerate');
  const finalNote = $('ai-final-note');
  const credits$ = $('ai-credits');
  const again = $('ai-again');
  const frame = imageFrame(image, $('ai-image-status'), { status });
  // "Another preview" too: it hides the result card, with the busy button and the lookup's words in it (free previews).
  const lock = pageLock([submit, buy, regenerate, again]);
  const max = Number(form.dataset.maxPalette) || 3;
  const palette = paletteControl($('ai-palette'), max);
  form.addEventListener('submit', (event) => event.preventDefault());
  // The record of a paid request in this history entry, if any, is carried from now on into an entry made by a link
  // within the page (the skip link to #content), also while the page waits for its config and account, and when it
  // cannot be used (notReached, switchedOff): a reload there still looks for that request's image (LK-1).
  pendingPaid.get('cover');

  const [config, first] = await Promise.all([loadAiConfig(), readAccount()]);
  // GET /api/config did not say, after its tries: its problem, not "switched off" (P3).
  if (config.problem) return notReached(form, errorBox, config.problem);
  const ai = config.ai;
  if (!ai) return switchedOff(form);
  main.dataset.aiReady = 'true';
  /**
   * Whether signed in is not known (P2): GET /api/me got no answer that says (not a 401), and this page's history entry
   * holds a record of a paid request of this page (pendingPaid), whose visitor was signed in when it was sent. The record
   * is looked up all the same, with every paid control locked (resumeLookup: a look that gets a 401 or no answer is a
   * failed look); meanwhile the page offers what it offers a signed-in visitor whose balance it does not know (signedIn),
   * never "Sign in to make the cover", and a paid request it sends is the server's to refuse (401). The account is asked
   * again (refreshAccount, a few tries), and then known: signed in, or signed out after a 401. A read whose tries all
   * fail leaves it not known (PAGE-1, rule 4: a failure of GET /api/me is not "signed out"); it is asked again where the
   * page next needs a balance (labelSubmit, showCredits), and a paid request's 401 says signed out.
   * Without a record, GET /api/me is asked again a few times here before the visitor is taken to be signed out.
   */
  let accountUnknown = Boolean(first.failed) && pendingPaid.get('cover') !== null;
  let account = first.failed && !accountUnknown ? (await loadAccount(first)).me : first.me;
  /** The form's fields for a signed-in visitor (the logo), shown once the page knows it has an account. */
  const showSignedInFields = () => {
    for (const node of main.querySelectorAll('[data-ai-signed-in]')) node.hidden = false;
  };
  if (account) showSignedInFields();
  /** Signed in, or not known to be signed out (accountUnknown): what the page offers a signed-in visitor. */
  const signedIn = () => Boolean(account) || accountUnknown;
  const freePreviews = freePreviewsOn(ai);
  const cost = ai.credits_per_image;
  // Shown first, so that the widget can hide its box again when there is no site key (a local server).
  if (!freePreviews) showFreePreviewsOff(main);
  else showFreePreviewsOn(main);
  /**
   * A problem of the check that you are a person (the widget's own error) that came while a request held the lock: it
   * is shown once the lock is released, if #ai-error is free then. Written at once, it would replace what #ai-error
   * holds, which during "Make it now" is that button, saying "Looking for it…" while the page looks for its cover.
   */
  let checkProblem = null;
  const widget = freePreviews
    ? turnstileWidget($('ai-widget'), ai.turnstile_site_key, {
        onerror: (problem) => {
          if (lock.held) checkProblem = problem;
          else showProblem(errorBox, problem);
        },
      })
    : null;
  /** After lock.release(): the problem of the check kept meanwhile, where nothing else is shown. */
  function released() {
    if (checkProblem && errorBox.hidden) showProblem(errorBox, checkProblem);
    checkProblem = null;
  }

  let preview = null;
  let made = false; // a full cover was made on this page: the form's button makes another one
  let foundCover = null; // the cover on screen, while its line says it was found in the account (showFinal, newRequest)
  /**
   * Whether `account` holds the balance as the server has it now. Not from the moment a paid request is sent (makeCover)
   * until its answer gives the balance (setAccount) or GET /api/me answers again after it (refreshAccount): the server
   * may charge the request before its answer arrives, the request looked for may be charged while the page looks, a
   * cover found in the account was charged after the account was read, and one not found may have been. Meanwhile no
   * sentence states the balance, but for production's note beside the button that is busy with the request: it states
   * one only when the account cannot pay, and then the server charges nothing. Never while signed in is not known
   * (accountUnknown, with no account to read a balance from): only the read that makes it known sets this again.
   */
  let balanceKnown = !accountUnknown;
  let accountTurn = 0; // the account set from a paid answer (setAccount), so an account read asked before it is dropped
  let accountRead = null; // the account read under way (refreshAccount)
  let logo = null; // { file, id } of the last logo uploaded, so a new background does not upload it again
  const params = new URLSearchParams(location.search);

  /** The balance and the way to more credits, after a note beside a paid button, when the account cannot pay for one. */
  function shortOfCredits(line) {
    if (!balanceKnown) return;
    const left = aiCreditsLeft(account, ai);
    if (left >= cost) return;
    line.append(` You have ${credits(left)} for AI images.`);
    if (account.user.plan === 'free' && ai.free_plan_allowance !== true) line.append(' On the Free plan, top-up images pay for them; the monthly images do not.');
    line.append(' ', el('a', { href: '/pricing' }, 'See top-ups and plans'));
  }

  /**
   * The form's button and the note beside it. Without free previews the button is the paid one: "Make the cover",
   * then "Make another", with the note saying when the credit is used (and, when the account cannot pay, its balance).
   * With them it makes a free preview, and the facts stand beside the paid buttons of the result instead (showCredits,
   * showFinal).
   */
  function labelSubmit() {
    const paid = !freePreviews && signedIn();
    // The last read of the account failed: read it again, for the balance beside the button.
    if (paid && !balanceKnown && !accountRead) refreshAccount();
    if (!freePreviews) submit.textContent = submitLabel(cost, signedIn(), made);
    note.replaceChildren();
    if (paid) {
      note.append(chargeNote(cost, made));
      shortOfCredits(note);
    }
    note.hidden = !paid;
    if (paid) submit.setAttribute('aria-describedby', note.id);
    else submit.removeAttribute('aria-describedby');
  }
  labelSubmit();

  const checkId = params.get('check_id');
  if (checkId && CHECK_ID.test(checkId)) {
    form.elements.check_id.value = checkId;
    const stored = tabMemory.get(CHECK_KEY);
    const checkLine = $('ai-from-check');
    if (stored && stored.id === checkId) {
      fill(form, stored, palette);
      checkLine.textContent = `The text comes from your check of ${stored.url || 'the page'}. Change it if you like; the picture is drawn from the style, colours and motif only.`;
    } else {
      checkLine.textContent = checkNote(freePreviews);
    }
    checkLine.hidden = false;
  }

  function resumeHref() {
    const query = new URLSearchParams({ resume: '1' });
    if (form.elements.check_id.value) query.set('check_id', form.elements.check_id.value);
    return signInHref(`${PAGE}?${query}`);
  }

  function showCredits() {
    const line = credits$;
    line.replaceChildren();
    if (!signedIn()) {
      const size = ai.sizes?.find((each) => each.id === 'cover');
      line.textContent = `The full ${size ? `${size.width} × ${size.height} ` : ''}cover needs an account and costs ${credits(cost)}.`;
      signin.href = resumeHref();
      signin.hidden = false;
      buy.hidden = true;
      return;
    }
    const left = aiCreditsLeft(account, ai);
    // Not while a request holds the lock: a lookup reads the account once it ends (refreshAccount), and a read meanwhile
    // could answer from before the charge of the request looked for.
    if (!balanceKnown && !accountRead && !lock.held) refreshAccount();
    // While the balance is not known, it is left out, not said as it was before, and the Free plan's rule with it: that
    // rule's "them" is the AI images of the balance's sentence (D2-PAGE-2).
    line.append(balanceKnown ? `${chargeNote(cost, false, true)} You have ${credits(left)} for AI images.` : chargeNote(cost, false, true));
    if (balanceKnown && account.user.plan === 'free' && ai.free_plan_allowance !== true) line.append(' On the Free plan, top-up images pay for them; the monthly images do not.');
    if (balanceKnown && left < cost) line.append(' ', Object.assign(document.createElement('a'), { href: '/pricing', textContent: 'See top-ups and plans' }));
    signin.hidden = true;
    buy.hidden = false;
    // Not while a request holds the lock: "Get the cover" may be the tapped control, whose label then says what it does
    // ("Making the cover…", "Looking for it…"); the lock gives its own label back when it is released.
    if (!lock.held) buy.textContent = resultLabels(cost).buy;
  }

  function showPreview(focus) {
    foundCover = null;
    resultError.hidden = true;
    resultTitle.textContent = 'Preview';
    frame.show(preview.image_url, `Preview of the cover for “${preview.values.title || 'your page'}”`, preview.width ?? 600, preview.height ?? 315);
    $('ai-expires').textContent = `Free preview, ${preview.width ?? 600} × ${preview.height ?? 315} pixels, with a corner mark. Kept until ${localTime(preview.expires_at)}.`;
    $('ai-next').hidden = false;
    $('ai-final').hidden = true;
    showCredits();
    result.hidden = false;
    if (focus) resultTitle.focus();
  }

  /** The line over a full cover: its size and how long it is kept, after `found` (foundNote) when it was found in the account. */
  function finalLine(cover, found) {
    return `${found ? `${found} ` : ''}${cover.width} × ${cover.height} PNG. It is kept until you delete it in the dashboard.${account?.user?.plan === 'free' ? ' On the Free plan it carries the corner mark.' : ''}`;
  }

  /**
   * A new request starts: a cover shown with the found line ("…the cover of your last request: it was made and charged
   * once") keeps only its size and how long it is kept, since "your last request" is now the new one, whose outcome
   * is not known yet.
   */
  function newRequest() {
    if (foundCover) $('ai-expires').textContent = finalLine(foundCover);
    foundCover = null;
  }

  /** The account from the answer of a paid request (its usage, or signed out): newer than any account read on its way. */
  function setAccount(next) {
    account = next;
    accountUnknown = false;
    accountTurn += 1;
    balanceKnown = true;
  }

  /** Every line that states the balance, from the account as the page has it: the form's note, and the preview's line. */
  function accountShown() {
    labelSubmit();
    if (!result.hidden && !$('ai-next').hidden) showCredits();
  }

  /**
   * The account read again, for the balance beside the paid buttons: when a lookup ends, found or not (D1-PAID-1,
   * D1-PAGE-1), and whenever a balance is to be shown after a read that failed (D1-PAGE-2). Until it answers, no
   * sentence states the balance (balanceKnown). Not awaited, so nothing keeps the cover off the page or the lock held;
   * given up after LOOK_TIMEOUT_MS. Its answer is dropped when a paid answer set the account meanwhile (setAccount),
   * which is newer, or a later read was asked; a free preview's answer carries no account and drops nothing. Shown at
   * once where a balance is shown, or when the lock is released.
   */
  function refreshAccount() {
    balanceKnown = false;
    const turn = accountTurn;
    // Signed in not known (accountUnknown): asked again a few times, as when the page opens (P2). Signed in: a read with
    // no account is one that failed.
    const read = accountUnknown ? loadAccount() : loadMe({ within: LOOK_TIMEOUT_MS }).then((me) => (me ? { me } : { me: null, failed: true }));
    accountRead = read;
    void read.then(({ me, failed }) => {
      if (accountRead !== read) return;
      accountRead = null;
      // A read that failed changes nothing: asked again where a balance is to be shown. While signed in is not known, that
      // is every try without an answer that says, which is not "signed out" (PAGE-1, rule 4); only a 401 (no account, not
      // failed) is.
      if (turn !== accountTurn || failed) return;
      if (me && accountUnknown) showSignedInFields();
      accountUnknown = false;
      account = me;
      balanceKnown = true;
      if (!lock.held) accountShown();
    });
  }

  /**
   * The full cover, from the answer of POST /api/ai/covers or found in the account (`found`: the line saying so); `alt`,
   * its title. The frame shows its display copy when it has one (preview_url), and "Open the image" there the PNG.
   */
  function showFinal(cover, alt, found) {
    made = true;
    resultTitle.textContent = 'Your cover';
    frame.show(typeof cover.preview_url === 'string' && cover.preview_url !== '' ? cover.preview_url : cover.url, alt, cover.width, cover.height, { open: cover.url });
    $('ai-expires').textContent = finalLine(cover, found);
    foundCover = found ? cover : null;
    $('ai-open').href = cover.url;
    $('ai-meta-code').textContent = cover.meta_tags;
    $('ai-next').hidden = true;
    $('ai-final').hidden = false;
    // Without free previews, "New cover" would do what the form's button does: one paid button, not two.
    regenerate.hidden = !freePreviews;
    regenerate.textContent = resultLabels(cost).regenerate;
    finalNote.textContent = freePreviews ? chargeNote(cost, true, true) : '';
    finalNote.hidden = !freePreviews;
    errorBox.hidden = true;
    result.hidden = false;
    resultTitle.focus();
  }

  if (params.get('resume') === '1') {
    const saved = tabMemory.get(STATE_KEY);
    if (saved?.preview && Date.parse(saved.preview.expires_at) > Date.now()) {
      fill(form, saved.preview.values, palette);
      preview = saved.preview;
      showPreview(false);
    }
  }

  form.addEventListener('submit', async () => {
    // While a request runs, Enter in a text field (or any other way of sending the form) does nothing.
    if (lock.held) return;
    errorBox.hidden = true;
    const values = formValues(form);
    const title = form.elements.title;
    if (values.title.trim() === '' && !values.check_id) {
      title.setAttribute('aria-invalid', 'true');
      showProblem(errorBox, { title: 'Type a title.', message: 'It is the text set on the cover.' });
      title.focus();
      return;
    }
    title.removeAttribute('aria-invalid');
    if (!freePreviews) {
      // No free preview can be made here: the full cover with credits, or the sign-in first.
      if (signedIn()) await makeCover(submit, { fresh: true });
      else location.assign(resumeHref());
      return;
    }
    if (!widget.hasToken()) {
      showProblem(errorBox, { title: 'Complete the check that you are a person first.', message: 'It is just above the button.' });
      widget.focus();
      return;
    }
    lock.take(submit, 'Making the preview…');
    newRequest();
    status.textContent = 'Making the preview. Drawing and checking a background takes a few seconds.';
    let answer;
    try {
      answer = await request(API.coverPreview, { method: 'POST', json: coverPreviewRequest(values, widget.take(), max) });
    } catch {
      answer = { ok: false, status: 0, body: null };
    } finally {
      lock.release();
      accountShown();
      released();
    }
    if (!answer.ok) {
      const problem = problemOf(answer);
      showProblem(errorBox, problem);
      // The role=alert box says it: the status line does not say it a second time.
      status.textContent = '';
      // Signed in, the day's free previews are no reason to stop: the full cover needs none.
      if (problem.code === 'rate_limited' && signedIn()) {
        problem.message = 'Free previews start again after 00:00 UTC. Signed in, you can make the full cover without one.';
        showProblem(errorBox, problem);
        const direct = el('button', { class: 'btn btn-secondary btn-sm', type: 'button' }, resultLabels(cost).direct);
        lock.add(direct);
        direct.addEventListener('click', () => makeCover(direct, { fresh: true }));
        errorBox.append(' ', direct, ' ', chargeNote(cost, false, true));
      }
      const field = problem.field && form.elements[problem.field];
      if (field?.focus) field.focus();
      return;
    }
    preview = { ...answer.body, values: { ...values, palette: palette.values() } };
    tabMemory.set(STATE_KEY, { preview });
    status.textContent = 'The preview is ready.';
    showPreview(true);
  });

  /** The logo's upload id, uploading it first when a new file was chosen; null without a logo. */
  async function logoId() {
    const file = form.elements.logo?.files?.[0];
    if (!file) return null;
    if (logo?.file === file) return logo.id;
    if (!form.elements.rights.checked) throw { title: 'Confirm that the logo is yours.', message: 'Tick “The logo is mine, or I may use it”, or remove the file.' };
    let fitted;
    try {
      fitted = await fitImage(file, { maxSide: ai.uploads.logo.max_side, maxBytes: ai.uploads.logo.max_bytes });
    } catch (failure) {
      throw { title: 'This logo cannot be used.', message: failure.message };
    }
    const uploaded = await uploadImage(fitted, 'logo');
    if (uploaded.problem) throw uploaded.problem;
    logo = { file, id: uploaded.upload.id };
    return logo.id;
  }

  /**
   * After a paid request whose outcome is open, on this page or before it was reloaded (`pending`, pendingPaid): the
   * cover of that request is looked for in the account (findMadeImage, by its request_ref) until the request cannot be
   * running any more (paidRequestEnd, by the clock), and shown, made and charged once. The caller holds the lock all
   * that time, so no paid button is offered while the request may still make and charge a cover; the record stays, so
   * a reload looks again. The words go beside the control that was tapped (`control`), and no note says a cover "is
   * made" meanwhile; the note names the time until which the request can still be made only while that time is ahead.
   * Not found by then: the record goes and lostProblem is thrown (severalProblem when the last look saw two or more).
   * Found: the cover is shown first, then the record goes. Either way the account is read again without waiting for it
   * (refreshAccount), so nothing keeps the cover off the page or the lock held. From the start no sentence states the
   * balance: the request may make and charge a cover while the page looks.
   *
   * `why`: a request of this account that this entry did not send, taken over because the server named it running
   * (EARLIER: 'open' when the page opened, 'refused' after a tap the server refused). Its note says so, a cover found is
   * the one "you asked for earlier" (earlierFoundNote) with the alt "Your cover" when the record has no title, and the
   * preview kept for after the sign-in stays, since the cover found is not the one it was for. `seenRunning`: the server
   * has named this request running (a 409 naming the page's own reference), so a look that shows it ended without a
   * cover ends the lookup (findMadeImage); a request taken over has been named running too.
   */
  async function lookUp(pending, control, { why = null, seenRunning = false } = {}) {
    const box = control === buy ? credits$ : control === regenerate ? finalNote : note;
    // The control is described by the words beside it while it looks: "Make it now", and the form's button with free
    // previews, have no note of their own (D1-PAGE-4); labelSubmit sets the form's button back once the lock is released.
    control.setAttribute('aria-describedby', box.id);
    // The balance read before the request is not the balance while it may be charged (D2-PAID-1): the preview's line
    // beside "Get the cover", on screen when "Make it now" or a page opened again with its kept preview looks, says when
    // the credit is used without it. The account is read once the lookup ends (refreshAccount), not before.
    balanceKnown = false;
    if (box !== credits$ && !result.hidden && !$('ai-next').hidden) showCredits();
    lock.say(LOOKING.label);
    // A note of a cover made before would sit beside a paid button while this request's outcome is open.
    if (freePreviews && box !== finalNote) finalNote.textContent = chargeNote(cost, false, true);
    const say = () => {
      const words = lookingNote(stillRunningUntil(pending.at), why);
      if (box.textContent !== words) box.textContent = words;
    };
    say();
    box.hidden = false;
    status.textContent = 'Checking whether the cover was made.';
    const found = await findMadeImage('cover', pending.ref, { at: pending.at, beforeLook: say, seenRunning: seenRunning || why !== null });
    if (!found?.image) {
      pendingPaid.clear();
      const earlier = !result.hidden && !$('ai-final').hidden;
      // What the page shows now is no newer than before this request: no "made" words beside the paid buttons.
      made = false;
      if (freePreviews) finalNote.textContent = chargeNote(cost, false, true);
      // A cover may have been made and charged (two, when the last look saw two): the balance is read again.
      refreshAccount();
      if (box === credits$) showCredits();
      throw found?.several ? severalProblem(found.several, earlier) : lostProblem(cost, earlier);
    }
    const title = typeof pending.title === 'string' ? pending.title : '';
    const cover = { url: found.image.url, preview_url: found.image.preview_url, width: found.image.width, height: found.image.height };
    cover.meta_tags = coverMetaTags(cover.url, cover.width, cover.height, cutText(title, 300));
    const used = Number(found.image.credits_used);
    status.textContent = readyStatus(used);
    // A request taken over has no title in its record: the alt is the result's heading, "Your cover".
    showFinal(cover, title || 'Your cover', why ? earlierFoundNote(used) : foundNote(used));
    pendingPaid.clear();
    if (!why) tabMemory.remove(STATE_KEY);
    refreshAccount();
  }

  async function makeCover(control, { fresh }) {
    if (lock.held) return;
    resultError.hidden = true;
    // Under the button that was tapped: the form's own, or "Make it now", whose rate-limited alert it replaces
    // (D1-PAGE-4), or any without a result on screen; else the result's. Chosen when the problem is shown: the result's
    // alert only while the result card is on screen, never into a hidden one.
    const underForm = control === submit || control.closest('#ai-error') !== null;
    const problemBox = () => (underForm || result.hidden ? errorBox : resultError);
    const values = formValues(form);
    if (values.title.trim() === '') {
      showProblem(problemBox(), coverTitleProblem(freePreviews));
      form.elements.title.focus();
      return;
    }
    lock.take(control, 'Making the cover…');
    newRequest();
    status.textContent = freePreviews ? 'Making the full cover.' : 'Making the cover.';
    // The preview whose background this request buys: not offered again after a reload unless nothing was made.
    const bought = fresh ? null : preview;
    let refocus = null;
    try {
      const id = await logoId();
      const body = coverRequest({ ...values, background_id: fresh ? undefined : preview?.background_id, logo_id: id ?? undefined }, max);
      const pending = { tool: 'cover', ref: newRequestRef(), at: Date.now(), title: body.title };
      pendingPaid.set(pending);
      // From here the server may charge the request while its answer is still on its way, or stalled (R1-PAID-1): the
      // balance read before it is not known any more, and the preview's line on screen beside "Get the cover" ("Get
      // the cover" itself, or "Make it now") says when the credit is used without it. A clear answer gives the balance
      // back (setAccount); a definite failure, where nothing was charged, by the account read once the lock is released
      // (accountShown); a lost one, by the read once its lookup ends. No read while the lock holds (showCredits).
      balanceKnown = false;
      if (!result.hidden && !$('ai-next').hidden) showCredits();
      if (bought) tabMemory.remove(STATE_KEY);
      const answer = await paidRequest(API.covers, { ...body, request_ref: pending.ref }, pending.at);
      // Refused because a cover request of this account runs (409 request_in_progress): nothing was made or charged for
      // this tap, and the running request may still make and charge a cover, so no paid button is offered meanwhile.
      const running = refusedForRunning(answer, 'cover');
      if (running?.ref === pending.ref) {
        // This very request, delivered twice by the network: the lookup of its own cover, which the server named running.
        await lookUp(pending, control, { seenRunning: true });
        return;
      }
      if (running) {
        // Another one (another tab, entry or device): this entry takes it over as its record and looks for its cover.
        if (bought) tabMemory.set(STATE_KEY, { preview: bought });
        pendingPaid.clear();
        pendingPaid.set(running);
        await lookUp(running, control, { why: 'refused' });
        return;
      }
      if (outcomeUnknown(answer, (cover) => typeof cover?.url === 'string')) {
        // The cover may have been made and charged: never offer the same paid request again blindly.
        await lookUp(pending, control);
        return;
      }
      // An answer that says what happened.
      pendingPaid.clear();
      if (!answer.ok && bought) tabMemory.set(STATE_KEY, { preview: bought });
      if (answer.status === 401) {
        setAccount(null);
        showCredits();
        // "The full cover" only where a preview of it is made first (free previews); production makes no preview (W3).
        const message = freePreviews ? 'Sign in again to get the full cover.' : 'Sign in again to get the cover.';
        throw { title: 'You are signed out.', message, action: { text: 'Sign in', href: resumeHref() } };
      }
      // A 409 request_ref_used (the reference already paid for another image: nothing was charged) is shown with the
      // server's own words, as any other definite refusal.
      if (!answer.ok) throw problemOf(answer);
      if (account && answer.body.usage) setAccount({ ...account, usage: answer.body.usage });
      // Signed in not known (P2): no account to put the usage in, and a read asked before this answer could give the
      // balance from before its charge: dropped, so that the account is read again once the lock is released.
      else if (accountUnknown) accountRead = null;
      tabMemory.remove(STATE_KEY);
      const used = Number(answer.body.credits_used) || cost;
      status.textContent = readyStatus(used);
      if (answer.body.replayed === true) {
        // The server answered with the cover an earlier delivery of this same request made and charged (request_ref):
        // nothing more was charged. Shown as a cover found in the account, with meta tags from this request's title.
        showFinal({ ...answer.body, meta_tags: coverMetaTags(answer.body.url, answer.body.width, answer.body.height, cutText(body.title, 300)) }, body.title, foundNote(used));
      } else {
        showFinal(answer.body, body.title);
      }
    } catch (problem) {
      showProblem(problemBox(), isProblem(problem) ? problem : { title: 'That did not work.', message: 'Try again.' });
      // The role=alert box says it: the status line does not say it a second time.
      status.textContent = '';
      // The tapped control was disabled while it ran: focus goes back to it, or to the form's button if it is gone, or to
      // "Sign in to get the cover" when a 401 put that in the place of "Get the cover" (D2-PAGE-3).
      refocus = control.isConnected === false ? submit : control.hidden ? (signin.hidden ? submit : signin) : control;
    } finally {
      lock.release();
      accountShown();
      released();
      refocus?.focus();
    }
  }

  /**
   * A paid request of this page that had no clear answer when the page was reloaded or left, or (`why` 'open') a running
   * cover request of the account that the page took over as it opened: looked up first.
   */
  async function resumeLookup(pending, why = null) {
    lock.take(submit, LOOKING.label);
    let refocus = null;
    try {
      await lookUp(pending, submit, { why });
    } catch (problem) {
      showProblem(errorBox, isProblem(problem) ? problem : { title: 'That did not work.', message: 'Try again.' });
      status.textContent = '';
      refocus = submit;
    } finally {
      lock.release();
      accountShown();
      released();
      refocus?.focus();
    }
  }

  buy.addEventListener('click', () => makeCover(buy, { fresh: !preview }));
  regenerate.addEventListener('click', () => makeCover(regenerate, { fresh: true }));
  again.addEventListener('click', () => {
    // Locked while a request runs (a browser fires no click on a disabled button; this is for any other way in).
    if (lock.held) return;
    result.hidden = true;
    preview = null;
    tabMemory.remove(STATE_KEY);
    form.elements.title.focus();
  });

  // Signed in (or not known, accountUnknown: P2), a paid request this page sent before it was reloaded or left is looked
  // up before anything is offered.
  const pending = signedIn() ? pendingPaid.get('cover') : null;
  // Without one, signed in: a cover request of the account that runs now (GET /api/me ai_running: sent from another
  // entry of this page, another tab or another device) is taken over as this entry's record and looked up first too.
  const running = account && !pending ? pendingPaid.adopt(account, 'cover') : null;
  // The form's button is printed disabled (og-image-generator.html): before this script handles the form, a tap or Enter
  // would send it natively, a GET to this page that opens a new history entry without the record, which then offers the
  // paid button while the request may still run. It is enabled only here, once the record has been looked for: by the
  // lock's release when the lookup of a pending or running request ends, or at once without one.
  if (pending) void resumeLookup(pending);
  else if (running) void resumeLookup(running, 'open');
  else submit.disabled = false;
}

const aiMain = typeof document === 'undefined' ? null : document.querySelector('main[data-ai-tool="cover"]');
if (aiMain) start(aiMain);
