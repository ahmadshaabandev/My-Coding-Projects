// Tool 3, a scan-safe QR code on an AI background: /tools/ai-qr-code-art (site feature "ai").
//
// 1. A free preview: link, style and colours plus a Turnstile token -> POST /api/tools/ai/qr-preview.
//    The server refuses some links (422 url_refused, details.reason) and reads every code back
//    before it answers; the page shows the address the code was read back as.
// 2. Signed in: POST /api/ai/qr with the preview's background_id -> a PNG and the QR code as SVG,
//    one credit. Signed out, the preview is kept in sessionStorage across the sign-in (?resume=1).
// 3. "Report this QR code": POST /api/tools/ai/report -> 202.
//
// Without free previews (GET /api/config ai.free_previews false: the deployment has no Turnstile yet,
// and every free preview would answer 503), the page says so (#ai-no-free), shows no check, and its
// button makes the PNG and SVG with credits when signed in (step 2, a new background), or leads to the
// sign-in when not. A note beside the paid button says when the credit is used (chargeNote); once a
// code is made the button reads "Make another". The buttons' words fit a 320 px phone: no label is
// wider than its card's content box (236 px there, in the form and in the result).
//
// The page checks the link's form before it asks the server, so a typing mistake costs no preview;
// the server's checks decide. Text is only ever set as a value, an attribute or textContent.
//
// One lock (pageLock) covers every make, preview and paid control, and "Another picture", which would
// hide the result card with the button that says "Looking for it…" and the words beside it: from the
// first tap until its request ends, none of them can send another or take the result off the page. A
// paid request whose outcome is open (outcomeUnknown) is not offered again blindly: the account's
// images are looked up for the request's own reference (findMadeImage, request_ref) until the request
// cannot be running any more (lookupWaits, by the clock, so a page whose timers slept stops on time),
// and the code it made is shown, or the visitor is sent to look in the dashboard. The page keeps a
// record of the request in the history entry it was sent from until it has an answer (pendingPaid), so
// a reload of that entry, or Back or Forward to it, while the request runs leads to the same lookup
// before the paid button is offered again (resumeLookup). Another entry of the page (opened from a
// link, or an earlier one), another tab or another device learns of a running QR code request from the
// server, which runs one per account at a time (docs/proposals/2026-12-live-hold.md): when it opens
// (GET /api/me ai_running), it takes that request over as its own record and looks for its code
// (EARLIER.open); when its tap is refused for it (409 request_in_progress: nothing made or charged), the
// same (EARLIER.refused). A code found so is said to be the one "you asked for earlier"
// (earlierFoundNote). A 409 that names this page's own reference (its request delivered twice) is the
// lookup of its own request; a repeat that the server answers with the code the reference already paid
// for ("replayed") is shown as found. A lookup stops early once a look shows the request ended without
// a code (findMadeImage). Once a lookup ends, found or not, the account is read again, and until it answers no sentence
// states the balance (balanceKnown, refreshAccount); nor does any from the moment a paid request is sent, while its
// answer is on its way and while the page looks, since the request may be charged then.
// The image frame shows the image as it arrives, under a line, and "Load it again" with a link to the file when it is
// slow or does not load; a stuck download is cancelled at 30 s (imageFrame). It shows the code's smaller display copy
// when the server names one (preview_url); the downloads and the frame's "Open the image" keep the PNG.
// Both forms' submit buttons are printed disabled, so that nothing sends a form natively (a GET to this page, a new
// history entry without the record) before this script handles it: "Send the report" is enabled once its handler is
// in place (startReport), the paid form's button only once the record has been looked for (the end of start). The
// paid form's Link field is printed disabled too, and enabled as soon as the form's submit is stopped: it is the form's
// only text field, and Safari 15 (WebKit before 16.0) skips a disabled submit button and sends a form with one text
// field when Enter or Go is pressed in it (R1-PAGE-1).
// GET /api/config and GET /api/me are asked again a few times when they get no answer that says (OPEN_RETRY_WAITS_MS):
// a config that still does not come shows its problem, not "switched off" (notReached, P3); an account that does not
// come (not a 401) with a record of a paid request in the history entry leaves signed in not known (accountUnknown),
// and the record is looked up all the same, with the paid controls locked (P2).
import {
  API,
  URL_REASONS,
  aiCreditsLeft,
  el,
  findMadeImage,
  formValues,
  freePreviewsOn,
  imageFrame,
  isProblem,
  linkParts,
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
  qrPreviewRequest,
  qrRequest,
  readAccount,
  refusedForRunning,
  reportRequest,
  request,
  showFreePreviewsOff,
  showFreePreviewsOn,
  showProblem,
  signInHref,
  stillRunningUntil,
  switchedOff,
  tabMemory,
  turnstileWidget,
} from './ai-tools.js';

const PAGE = '/tools/ai-qr-code-art';
const STATE_KEY = 'ltc-ai-qr';

const credits = (count) => `${count.toLocaleString('en-US')} ${count === 1 ? 'credit' : 'credits'}`;

/**
 * When the credit of a paid QR code is used, beside its paid button (owner's request of 2026-12-04). It is taken
 * after the code is read back and its PNG and SVG are stored, in the batch that marks it paid (src/ai/service.ts
 * paidQr, chargeAiImage); the SVG costs nothing of its own, and GET /i/ai/ never charges. `made`: a code was made on
 * this page. `freePreviews`: the note stands under the downloads, and the form's button makes a free preview.
 */
export function chargeNote(count, made, freePreviews = false) {
  if (!made) return `${credits(count)} ${count === 1 ? 'is' : 'are'} used once the PNG and SVG are made, for both together. Downloading them is free.`;
  const more = `${count.toLocaleString('en-US')} more ${count === 1 ? 'credit' : 'credits'}`;
  const next = freePreviews ? `Previews stay free; each new PNG and SVG uses ${more}.` : `Each new QR code uses ${more}.`;
  return `Your QR code is made and ${credits(count)} ${count === 1 ? 'was' : 'were'} used, for the PNG and SVG together. Downloading them is free. ${next}`;
}

/** The paid button's words (labelSubmit): each fits the form card on a 320 px phone. */
export function submitLabel(count, signedIn, made) {
  if (!signedIn) return 'Sign in to make the code';
  return made ? `Make another (${credits(count)})` : `Make the code (${credits(count)})`;
}

/** The label of the paid button in the result (free previews): it fits the result card on a 320 px phone. */
export function buyLabel(count) {
  return `Get the code (${credits(count)})`;
}

/** What the role=status line says once a paid code is shown. */
export function readyStatus(count) {
  return `The QR code is ready. ${credits(count)} ${count === 1 ? 'was' : 'were'} used, for the PNG and SVG together.`;
}

/** What the tapped control and the note beside it say while the account is looked up for the code of a request. */
export const LOOKING = { label: 'Looking for it…', note: 'Looking in your account for a QR code from your last request.' };

/**
 * The note while the page looks for a QR code request this entry did not send, which the server named running (the
 * owner's sentences of 2026-12-05, choice 5.2 (b): "may still be", as a run row left behind by a stopped Worker counts
 * as running for up to 5 minutes). open: the page opened while it runs (GET /api/me ai_running); refused: the server
 * refused this page's tap because it runs (409 request_in_progress), so nothing was made or charged for the tap.
 */
export const EARLIER = {
  open: 'A QR code you asked for earlier may still be in progress. Looking in your account for it.',
  refused: 'A QR code you asked for earlier may still be in progress, so nothing was made or charged just now. Looking in your account for that QR code.',
};

/**
 * The note while the account is looked up (EARLIER[why] for a request taken over, else LOOKING.note), with the time
 * until which the request can still be running (stillRunningUntil). "At the latest": the page stops earlier once a look
 * shows the request ended without a code (findMadeImage).
 */
export function lookingNote(until, why) {
  const note = why === 'open' || why === 'refused' ? EARLIER[why] : LOOKING.note;
  return until ? `${note} It can still be made until ${until} (your time), and this page keeps looking until then at the latest.` : note;
}

/**
 * The line over a code found in the account by the reference of the page's last paid request (findMadeImage). True
 * however the page got there: after an answer that did not say, or on a page opened again from its history entry.
 */
export function foundNote(count) {
  return `We looked in your account for the QR code of your last request: it was made and charged once (${credits(count)}, for the PNG and SVG together).`;
}

/** The line over a code found for a request taken over (EARLIER): the one the visitor asked for earlier (sentence 8). */
export function earlierFoundNote(count) {
  return `We looked in your account for the QR code you asked for earlier: it was made and charged once (${credits(count)}, for the PNG and SVG together).`;
}

/**
 * The problem shown when no code of a paid request was found by the time the request could no longer be running.
 * `earlier`: a code made before is still shown on the page, which this sentence is not about ("on this page", not
 * "below": the problem shows under the button that was tapped, which is above that code when it is the form's).
 */
export function lostProblem(count, earlier = false) {
  return {
    title: 'We could not tell whether your QR code was made.',
    message: `If it was, ${credits(count)} ${count === 1 ? 'was' : 'were'} used and it is listed under Recent AI images in your dashboard. Look there before you try again.${earlier ? ' The QR code shown on this page is from an earlier request.' : ''}`,
    action: { text: 'Open Recent AI images', href: '/dashboard#ai' },
  };
}

/**
 * The problem shown when, by the time the request could no longer be running, the last look saw two or more paid QR codes
 * with the reference of the page's last request (the same request delivered to the server twice, which it does not
 * refuse): `images` are those codes, each charged once with its credits_used. `earlier` as for lostProblem.
 */
export function severalProblem(images, earlier = false) {
  const used = images.reduce((sum, image) => sum + (Number(image.credits_used) || 0), 0);
  return {
    title: `Your last request made ${images.length.toLocaleString('en-US')} QR codes.`,
    message: `Each was charged once, for its PNG and SVG together: ${credits(used)} in all. They are listed under Recent AI images in your dashboard.${earlier ? ' The QR code shown on this page is from an earlier request.' : ''}`,
    action: { text: 'Open Recent AI images', href: '/dashboard#ai' },
  };
}

/**
 * The reason the server would refuse this link for its form alone (src/ai/url-safety.ts parseQrUrl),
 * or null. Shorteners, blocklists and the security resolver are the server's to check.
 */
export function urlProblem(value, maxChars) {
  const text = String(value ?? '').trim();
  if (text === '') return 'empty';
  if (text.length > maxChars) return 'too_long';
  let url;
  try {
    url = new URL(text);
  } catch {
    return /^[a-z][a-z0-9+.-]*:/i.test(text) ? 'invalid_url' : 'no_scheme';
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'not_http';
  if (url.username || url.password) return 'credentials';
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(url.hostname) || url.hostname.startsWith('[')) return 'ip_address';
  if (!url.hostname.includes('.')) return 'not_public_host';
  return null;
}

function setBusy(control, busy, label) {
  if (busy) {
    control.dataset.label ??= control.textContent;
    control.textContent = label;
    control.setAttribute('aria-busy', 'true');
  } else {
    if (control.dataset.label) control.textContent = control.dataset.label;
    control.removeAttribute('aria-busy');
  }
  control.disabled = busy;
}

function startReport() {
  const form = document.getElementById('ai-report');
  if (!form) return;
  const box = document.getElementById('ai-report-status');
  const send = form.querySelector('button[type="submit"]');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    box.hidden = true;
    const values = reportRequest(Object.fromEntries(new FormData(form)));
    const missing = !values.url_or_id ? form.elements.url_or_id : !values.reason ? form.elements.reason : null;
    if (missing) {
      box.className = 'alert alert-danger';
      showProblem(box, { title: 'Fill in both required fields.', message: 'The link or image address, and what is wrong.' });
      missing.focus();
      return;
    }
    setBusy(send, true, 'Sending…');
    const answer = await request(API.report, { method: 'POST', json: values });
    setBusy(send, false);
    if (answer.ok) {
      form.reset();
      box.className = 'alert alert-ok';
      box.textContent = 'Thank you. The report was sent, and we will look into it.';
    } else {
      box.className = 'alert alert-danger';
      showProblem(box, problemOf(answer));
    }
    box.hidden = false;
  });
  // Printed disabled (ai-qr-code-art.html), so that the report form is never sent natively, a GET to this page that
  // opens a new history entry without the record of a paid request: enabled now that this handler sends it.
  send.disabled = false;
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
  const finalNote = $('ai-final-note');
  const credits$ = $('ai-credits');
  const again = $('ai-again');
  const frame = imageFrame(image, $('ai-image-status'), { status });
  // "Another picture" too: it hides the result card, with the busy button and the lookup's words in it (free previews).
  const lock = pageLock([submit, buy, again]);
  const urlInput = form.elements.url;
  const max = Number(form.dataset.maxPalette) || 3;
  const maxChars = urlInput.maxLength > 0 ? urlInput.maxLength : 512;
  const palette = paletteControl($('ai-palette'), max);
  form.addEventListener('submit', (event) => event.preventDefault());
  // Printed disabled (ai-qr-code-art.html): Enter or Go in it, the form's only text field, sent the form natively on
  // Safari 15 even with its button disabled. Nothing sends it natively now that its submit is stopped.
  urlInput.disabled = false;
  startReport();
  // The record of a paid request in this history entry, if any, is carried from now on into an entry made by a link
  // within the page (the skip link to #content, "Report a QR code"), also while the page waits for its config and
  // account, and when it cannot be used (notReached, switchedOff): a reload there still looks for that request's image
  // (LK-1).
  pendingPaid.get('qr');

  const [config, first] = await Promise.all([loadAiConfig(), readAccount()]);
  // GET /api/config did not say, after its tries: its problem, not "switched off" (P3).
  if (config.problem) {
    notReached(form, errorBox, config.problem);
    return;
  }
  const ai = config.ai;
  if (!ai) {
    switchedOff(form);
    return;
  }
  main.dataset.aiReady = 'true';
  /**
   * Whether signed in is not known (P2): GET /api/me got no answer that says (not a 401), and this page's history entry
   * holds a record of a paid request of this page (pendingPaid), whose visitor was signed in when it was sent. The record
   * is looked up all the same, with every paid control locked (resumeLookup: a look that gets a 401 or no answer is a
   * failed look); meanwhile the page offers what it offers a signed-in visitor whose balance it does not know (signedIn),
   * never "Sign in to make the code", and a paid request it sends is the server's to refuse (401). The account is asked
   * again (refreshAccount, a few tries), and then known: signed in, or signed out after a 401. A read whose tries all
   * fail leaves it not known (PAGE-1, rule 4: a failure of GET /api/me is not "signed out"); it is asked again where the
   * page next needs a balance (labelSubmit, showCredits), and a paid request's 401 says signed out.
   * Without a record, GET /api/me is asked again a few times here before the visitor is taken to be signed out.
   */
  let accountUnknown = Boolean(first.failed) && pendingPaid.get('qr') !== null;
  let account = first.failed && !accountUnknown ? (await loadAccount(first)).me : first.me;
  /** Signed in, or not known to be signed out (accountUnknown): what the page offers a signed-in visitor. */
  const signedIn = () => Boolean(account) || accountUnknown;
  const freePreviews = freePreviewsOn(ai);
  const cost = ai.credits_per_image;
  // Shown first, so that the widget can hide its box again when there is no site key (a local server).
  if (!freePreviews) showFreePreviewsOff(main);
  else showFreePreviewsOn(main);
  const widget = freePreviews ? turnstileWidget($('ai-widget'), ai.turnstile_site_key, { onerror: (problem) => showProblem(errorBox, problem) }) : null;
  let preview = null;
  let made = false; // a paid code was made on this page: the form's button makes another one
  let foundSize = null; // the line over a code shown as found in the account, without the found words (showCode, newRequest)
  /**
   * Whether `account` holds the balance as the server has it now. Not from the moment a paid request is sent (makeCode)
   * until its answer gives the balance (setAccount) or GET /api/me answers again after it (refreshAccount): the server
   * may charge the request before its answer arrives, the request looked for may be charged while the page looks, a
   * code found in the account was charged after the account was read, and one not found may have been. Meanwhile no
   * sentence states the balance, but for production's note beside the button that is busy with the request: it states
   * one only when the account cannot pay, and then the server charges nothing. Never while signed in is not known
   * (accountUnknown, with no account to read a balance from): only the read that makes it known sets this again.
   */
  let balanceKnown = !accountUnknown;
  let accountTurn = 0; // the account set from a paid answer (setAccount), so an account read asked before it is dropped
  let accountRead = null; // the account read under way (refreshAccount)

  const resumeHref = () => signInHref(`${PAGE}?resume=1`);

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
   * The form's button and the note beside it. Without free previews the button is the paid one: "Make the code",
   * then "Make another", with the note saying when the credit is used (and, when the account cannot pay, its balance).
   * With them it makes a free preview, and the facts stand beside the paid button of the result instead (showCredits,
   * showCode).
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

  function showCredits() {
    const line = credits$;
    line.replaceChildren();
    if (!signedIn()) {
      line.textContent = `The ${ai.qr.paid_side} × ${ai.qr.paid_side} PNG and the SVG need an account and cost ${credits(cost)}.`;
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
    line.append(balanceKnown ? `${chargeNote(cost, false)} You have ${credits(left)} for AI images.` : chargeNote(cost, false));
    if (balanceKnown && account.user.plan === 'free' && ai.free_plan_allowance !== true) line.append(' On the Free plan, top-up images pay for them; the monthly images do not.');
    if (balanceKnown && left < cost) line.append(' ', Object.assign(document.createElement('a'), { href: '/pricing', textContent: 'See top-ups and plans' }));
    signin.hidden = true;
    buy.hidden = false;
    // Not while a request holds the lock: "Get the code" may be the tapped control, whose label then says what it does
    // ("Making the code…", "Looking for it…"); the lock gives its own label back when it is released.
    if (!lock.held) buy.textContent = buyLabel(cost);
  }

  /**
   * "Read back by our server: the code opens <the address>. ..." On a narrow screen the address breaks only at its
   * natural points (linkParts). ai-tools.css gives code in the result's hint lines word-break: break-all, which breaks
   * anywhere, mid-word, whatever a <wbr> says; this one element sets it back to normal through the CSSOM (no stylesheet
   * changes), so site.css's overflow-wrap: anywhere for code stays the fallback for a part wider than its line.
   */
  function verifiedLine(target, url, extra) {
    const address = el('code', {}, ...linkParts(url));
    address.style.wordBreak = 'normal';
    target.replaceChildren('Read back by our server: the code opens ', address, `. ${extra}`);
  }

  /**
   * A new request starts: a code shown with the found line ("…the QR code of your last request: it was made and
   * charged once") keeps only its size and how long it is kept, since "your last request" is now the new one, whose
   * outcome is not known yet.
   */
  function newRequest() {
    if (foundSize) $('ai-verified').textContent = foundSize;
    foundSize = null;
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
   * sentence states the balance (balanceKnown). Not awaited, so nothing keeps the code off the page or the lock held;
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
      accountUnknown = false;
      account = me;
      balanceKnown = true;
      if (!lock.held) accountShown();
    });
  }

  function showPreview(focus) {
    foundSize = null;
    resultError.hidden = true;
    resultTitle.textContent = 'Preview';
    frame.show(preview.image_url, `Preview of a QR code for ${preview.encoded_url}`, preview.width ?? ai.qr.preview_side, preview.width ?? ai.qr.preview_side);
    verifiedLine($('ai-verified'), preview.encoded_url, `Free preview with a corner mark, kept until ${localTime(preview.expires_at)}.`);
    $('ai-next').hidden = false;
    $('ai-final').hidden = true;
    showCredits();
    result.hidden = false;
    if (focus) resultTitle.focus();
  }

  /**
   * The paid code, from the answer of POST /api/ai/qr, or found in the account (`found`: the line saying so; the
   * answer's encoded_url is then not known, so the line says what is). The frame shows its display copy when it has
   * one (preview_url), and "Open the image" there the PNG. `keepPreview`: the code is of a request taken over (EARLIER),
   * so the preview kept for after the sign-in stays, as the code is not the one it was for.
   */
  function showCode(code, found, { keepPreview = false } = {}) {
    made = true;
    if (!keepPreview) tabMemory.remove(STATE_KEY);
    resultTitle.textContent = 'Your QR code';
    const size = `${code.width} × ${code.height} PNG, kept until you delete it in the dashboard.${account?.user?.plan === 'free' ? ' On the Free plan it carries the corner mark.' : ''}`;
    foundSize = found ? size : null;
    const shown = typeof code.preview_url === 'string' && code.preview_url !== '' ? code.preview_url : code.png_url;
    if (found) {
      frame.show(shown, 'Your QR code', code.width, code.width, { open: code.png_url });
      $('ai-verified').textContent = `${found} ${size}`;
    } else {
      frame.show(shown, `QR code for ${code.encoded_url}`, code.width, code.width, { open: code.png_url });
      verifiedLine($('ai-verified'), code.encoded_url, size);
    }
    $('ai-png').href = code.png_url;
    $('ai-svg').href = code.svg_url ?? '';
    $('ai-svg').hidden = !code.svg_url;
    $('ai-next').hidden = true;
    $('ai-final').hidden = false;
    finalNote.textContent = freePreviews ? chargeNote(cost, true, true) : '';
    finalNote.hidden = !freePreviews;
    errorBox.hidden = true;
    result.hidden = false;
    status.textContent = readyStatus(Number(code.credits_used) || cost);
    resultTitle.focus();
  }

  if (new URLSearchParams(location.search).get('resume') === '1') {
    const saved = tabMemory.get(STATE_KEY);
    if (saved?.preview && Date.parse(saved.preview.expires_at) > Date.now()) {
      preview = saved.preview;
      urlInput.value = preview.values.url ?? '';
      if (preview.values.style) form.elements.style.value = preview.values.style;
      palette.set(preview.values.palette ?? []);
      showPreview(false);
    }
  }

  urlInput.addEventListener('input', () => urlInput.removeAttribute('aria-invalid'));

  form.addEventListener('submit', async () => {
    // While a request runs, Enter in a text field (or any other way of sending the form) does nothing.
    if (lock.held) return;
    errorBox.hidden = true;
    const values = formValues(form);
    const reason = urlProblem(values.url, maxChars);
    if (reason) {
      urlInput.setAttribute('aria-invalid', 'true');
      const message = reason === 'no_scheme' ? 'Start the address with https:// (or http://), as the code will hold it exactly.' : URL_REASONS[reason];
      showProblem(errorBox, reason === 'empty' ? { title: 'Paste a link first.', message: 'For example https://example.com/menu.' } : { title: 'This link cannot go in a QR code.', message });
      urlInput.focus();
      return;
    }
    if (!freePreviews) {
      // No free preview can be made here: the PNG and SVG with credits, or the sign-in first.
      if (signedIn()) await makeCode(submit);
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
    status.textContent = 'Making the preview. Checking the link, drawing the picture and reading the code back takes a few seconds.';
    let answer;
    try {
      answer = await request(API.qrPreview, { method: 'POST', json: qrPreviewRequest(values, widget.take(), max) });
    } catch {
      answer = { ok: false, status: 0, body: null };
    } finally {
      lock.release();
      accountShown();
    }
    if (!answer.ok) {
      const problem = problemOf(answer);
      showProblem(errorBox, problem);
      // The role=alert box says it: the status line does not say it a second time.
      status.textContent = '';
      if (problem.code === 'url_refused' || problem.field === 'url') {
        urlInput.setAttribute('aria-invalid', 'true');
        urlInput.focus();
      }
      return;
    }
    preview = { ...answer.body, values: { url: values.url.trim(), style: values.style, palette: palette.values() } };
    tabMemory.set(STATE_KEY, { preview });
    status.textContent = 'The preview is ready.';
    showPreview(true);
  });

  /**
   * After a paid request whose outcome is open, on this page or before it was reloaded (`pending`, pendingPaid): the
   * code of that request is looked for in the account (findMadeImage, by its request_ref) until the request cannot be
   * running any more (paidRequestEnd, by the clock), and shown, made and charged once, with the SVG stored with it. The
   * caller holds the lock all that time, so no paid button is offered while the request may still make and charge a
   * code; the record stays, so a reload looks again. The words go beside the control that was tapped (`control`), and
   * no note says a code "is made" meanwhile; the note names the time until which the request can still be made only
   * while that time is ahead. Not found by then: the record goes and lostProblem is thrown (severalProblem when the
   * last look saw two or more). Found: the code is shown first, then the record goes. Either way the account is read
   * again without waiting for it (refreshAccount), so nothing keeps the code off the page or the lock held. From the
   * start no sentence states the balance: the request may make and charge a code while the page looks.
   *
   * `why`: a request of this account that this entry did not send, taken over because the server named it running
   * (EARLIER: 'open' when the page opened, 'refused' after a tap the server refused). Its note says so, a code found is
   * the one "you asked for earlier" (earlierFoundNote), and the preview kept for after the sign-in stays. `seenRunning`:
   * the server has named this request running (a 409 naming the page's own reference), so a look that shows it ended
   * without a code ends the lookup (findMadeImage); a request taken over has been named running too.
   */
  async function lookUp(pending, control, { why = null, seenRunning = false } = {}) {
    const box = control === buy ? credits$ : note;
    // The control is described by the words beside it while it looks: the form's button with free previews has no note
    // of its own (D1-PAGE-4); labelSubmit sets it back once the lock is released.
    control.setAttribute('aria-describedby', box.id);
    // The balance read before the request is not the balance while it may be charged (D2-PAID-1, as on the cover page):
    // a preview's line beside "Get the code", were one on screen while the form's button looks, says when the credit is
    // used without it. The account is read once the lookup ends (refreshAccount), not before.
    balanceKnown = false;
    if (box !== credits$ && !result.hidden && !$('ai-next').hidden) showCredits();
    lock.say(LOOKING.label);
    const say = () => {
      const words = lookingNote(stillRunningUntil(pending.at), why);
      if (box.textContent !== words) box.textContent = words;
    };
    say();
    box.hidden = false;
    status.textContent = 'Checking whether the QR code was made.';
    const found = await findMadeImage('qr', pending.ref, { at: pending.at, beforeLook: say, seenRunning: seenRunning || why !== null });
    if (!found?.image) {
      pendingPaid.clear();
      const earlier = !result.hidden && !$('ai-final').hidden;
      // What the page shows now is no newer than before this request: no "made" words beside the paid button.
      made = false;
      // A code may have been made and charged (two, when the last look saw two): the balance is read again.
      refreshAccount();
      if (box === credits$) showCredits();
      throw found?.several ? severalProblem(found.several, earlier) : lostProblem(cost, earlier);
    }
    const svg = found.assets.find((asset) => asset?.kind === 'qr_svg' && asset.parent_id === found.image.id);
    const used = Number(found.image.credits_used);
    showCode(
      { png_url: found.image.url, svg_url: typeof svg?.url === 'string' ? svg.url : null, preview_url: found.image.preview_url, width: found.image.width, height: found.image.height, credits_used: found.image.credits_used },
      why ? earlierFoundNote(used) : foundNote(used),
      { keepPreview: why !== null },
    );
    pendingPaid.clear();
    refreshAccount();
  }

  /** The paid PNG and SVG: from the preview's background, or a new one without a preview (one credit either way). */
  async function makeCode(control) {
    if (!lock.take(control, 'Making the code…')) return;
    newRequest();
    resultError.hidden = true;
    // Under the button that was tapped: the form's own (or any, without a result on screen), or the result's. Chosen
    // when the problem is shown: the result's alert only while the result card is on screen, never into a hidden one.
    const problemBox = () => (control === submit || result.hidden ? errorBox : resultError);
    status.textContent = 'Making the full-size code.';
    // The preview whose background this request buys: not offered again after a reload unless nothing was made.
    const bought = preview?.background_id ? preview : null;
    let refocus = null;
    try {
      const values = { ...formValues(form), url: preview?.values.url ?? urlInput.value, background_id: preview?.background_id };
      const body = qrRequest(values, max);
      const pending = { tool: 'qr', ref: newRequestRef(), at: Date.now() };
      pendingPaid.set(pending);
      // From here the server may charge the request while its answer is still on its way, or stalled (R1-PAID-1, as on
      // the cover page): the balance read before it is not known any more, and the preview's line on screen beside "Get
      // the code" says when the credit is used without it. A clear answer gives the balance back (setAccount); a definite
      // failure, where nothing was charged, by the account read once the lock is released (accountShown); a lost one, by
      // the read once its lookup ends. No read while the lock holds (showCredits).
      balanceKnown = false;
      if (!result.hidden && !$('ai-next').hidden) showCredits();
      if (bought) tabMemory.remove(STATE_KEY);
      const answer = await paidRequest(API.qr, { ...body, request_ref: pending.ref }, pending.at);
      // Refused because a QR code request of this account runs (409 request_in_progress): nothing was made or charged
      // for this tap, and the running request may still make and charge a code, so no paid button is offered meanwhile.
      const running = refusedForRunning(answer, 'qr');
      if (running?.ref === pending.ref) {
        // This very request, delivered twice by the network: the lookup of its own code, which the server named running.
        await lookUp(pending, control, { seenRunning: true });
        return;
      }
      if (running) {
        // Another one (another tab, entry or device): this entry takes it over as its record and looks for its code.
        if (bought) tabMemory.set(STATE_KEY, { preview: bought });
        pendingPaid.clear();
        pendingPaid.set(running);
        await lookUp(running, control, { why: 'refused' });
        return;
      }
      if (outcomeUnknown(answer, (code) => typeof code?.png_url === 'string')) {
        // The code may have been made and charged: never offer the same paid request again blindly.
        await lookUp(pending, control);
        return;
      }
      // An answer that says what happened.
      pendingPaid.clear();
      if (!answer.ok && bought) tabMemory.set(STATE_KEY, { preview: bought });
      if (answer.status === 401) {
        setAccount(null);
        showCredits();
        showProblem(problemBox(), { title: 'You are signed out.', message: 'Sign in again to get the PNG and SVG.', action: { text: 'Sign in', href: resumeHref() } });
        status.textContent = '';
        // "Sign in to get the code" takes the place of "Get the code", which is hidden now: focus goes there (D2-PAGE-3).
        refocus = control.hidden ? (signin.hidden ? submit : signin) : control;
        return;
      }
      // A 409 request_ref_used (the reference already paid for another image: nothing was charged) is shown with the
      // server's own words, as any other definite refusal.
      if (!answer.ok) {
        const problem = problemOf(answer);
        showProblem(problemBox(), problem);
        // The role=alert box says it: the status line does not say it a second time.
        status.textContent = '';
        if (problem.code === 'url_refused' || problem.field === 'url') {
          urlInput.setAttribute('aria-invalid', 'true');
          urlInput.focus();
        } else {
          refocus = control;
        }
        return;
      }
      const code = answer.body;
      if (account && code.usage) setAccount({ ...account, usage: code.usage });
      // Signed in not known (P2): no account to put the usage in, and a read asked before this answer could give the
      // balance from before its charge: dropped, so that the account is read again once the lock is released.
      else if (accountUnknown) accountRead = null;
      // A repeat the server answered with the code an earlier delivery of this same request made and charged
      // (request_ref): nothing more was charged; shown as a code found in the account (its address is not in the answer).
      if (code.replayed === true) showCode(code, foundNote(Number(code.credits_used) || cost));
      else showCode(code);
    } catch (problem) {
      showProblem(problemBox(), isProblem(problem) ? problem : { title: 'That did not work.', message: 'Try again.' });
      status.textContent = '';
      // The tapped control was disabled while it ran: focus goes back to it.
      refocus = control;
    } finally {
      lock.release();
      accountShown();
      refocus?.focus();
    }
  }

  /**
   * A paid request of this page that had no clear answer when the page was reloaded or left, or (`why` 'open') a running
   * QR code request of the account that the page took over as it opened: looked up first.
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
      refocus?.focus();
    }
  }

  buy.addEventListener('click', () => makeCode(buy));

  again.addEventListener('click', () => {
    // Locked while a request runs (a browser fires no click on a disabled button; this is for any other way in).
    if (lock.held) return;
    result.hidden = true;
    preview = null;
    tabMemory.remove(STATE_KEY);
    submit.focus();
  });

  // Signed in (or not known, accountUnknown: P2), a paid request this page sent before it was reloaded or left is looked
  // up before anything is offered.
  const pending = signedIn() ? pendingPaid.get('qr') : null;
  // Without one, signed in: a QR code request of the account that runs now (GET /api/me ai_running: sent from another
  // entry of this page, another tab or another device) is taken over as this entry's record and looked up first too.
  const running = account && !pending ? pendingPaid.adopt(account, 'qr') : null;
  // The form's button is printed disabled (ai-qr-code-art.html): before this script handles the form, a tap or Enter
  // would send it natively, a GET to this page that opens a new history entry without the record, which then offers the
  // paid button while the request may still run. It is enabled only here, once the record has been looked for: by the
  // lock's release when the lookup of a pending or running request ends, or at once without one.
  if (pending) void resumeLookup(pending);
  else if (running) void resumeLookup(running, 'open');
  else submit.disabled = false;
}

const aiMain = typeof document === 'undefined' ? null : document.querySelector('main[data-ai-tool="qr"]');
if (aiMain) start(aiMain);
