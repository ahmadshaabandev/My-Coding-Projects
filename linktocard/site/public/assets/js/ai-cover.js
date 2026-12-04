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
// Signed out, "Sign in to get the full cover" keeps the preview in sessionStorage and comes back
// here with ?resume=1 after the sign-in link. Text from the visitor and the server is only ever set
// as a value, an attribute or textContent.
//
// Without free previews (GET /api/config ai.free_previews false: the deployment has no Turnstile yet,
// and every free preview would answer 503), the page says so (#ai-no-free), shows no check, and its
// button makes the full cover with credits when signed in (step 3), or leads to the sign-in when not.
// A note beside the paid button says when the credit is used (chargeNote); once a cover is made the
// button reads "Make another", and "New background" (the same request) is not shown. The button's
// words fit a 320 px phone: no label is wider than the form card's content box (236 px there).
//
// One lock (pageLock) covers every make, preview and paid control: from the first tap until its
// request ends, none of them can send another. A paid request whose outcome is open (outcomeUnknown:
// no answer, or one that does not say) is not offered again blindly: the account's images are looked
// up for the request's own reference (findMadeImage, request_ref), and the cover it made is shown, or
// the visitor is sent to look in the dashboard. The page keeps a record of the request in its history
// entry until it has an answer (pendingPaid), so a reload, or Back to the page, while it runs leads to
// the same lookup before the paid button is offered again (resumeLookup).
// The image frame shows a line while the image loads, and a link to the file if it does not (imageFrame).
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
  LOOKUP_WAITS_MS,
  loadAiConfig,
  loadMe,
  localTime,
  newRequestRef,
  outcomeUnknown,
  PAID_REQUEST_MAX_MS,
  pageLock,
  paidRequest,
  paletteControl,
  pendingPaid,
  problemOf,
  request,
  showFreePreviewsOff,
  showFreePreviewsOn,
  showProblem,
  signInHref,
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
 * When the credit of a full cover is used, beside its paid button (owner's request of 2026-12-04). It is taken after
 * the cover is made and stored, in the batch that marks it paid (src/ai/service.ts paidCover, chargeAiImage), and
 * GET /i/ai/ never charges. `made`: a full cover was made on this page. `newBackground`: the note stands beside
 * "New background" (free previews), which makes the next cover; else beside the form's "Make another".
 */
export function chargeNote(count, made, newBackground = false) {
  if (!made) return `${credits(count)} ${count === 1 ? 'is' : 'are'} used once the full cover is made. Opening or downloading it is free.`;
  const more = `${count.toLocaleString('en-US')} more ${count === 1 ? 'credit' : 'credits'}`;
  const next = newBackground ? `A new background makes a new cover and uses ${more}.` : `Each new cover uses ${more}.`;
  return `Your cover is made and ${credits(count)} ${count === 1 ? 'was' : 'were'} used. Opening or downloading it is free. ${next}`;
}

/** The paid button's words (labelSubmit): each fits the form card on a 320 px phone. */
export function submitLabel(count, signedIn, made) {
  if (!signedIn) return 'Sign in to make the cover';
  return made ? `Make another (${credits(count)})` : `Make the cover (${credits(count)})`;
}

/** What the tapped control and the note say while the account is looked up for the cover of a request. */
export const LOOKING = { label: 'Looking for it…', note: 'Looking in your account for a cover from your last request.' };

/** The line over a cover found in the account after its request ended without a clear answer (findMadeImage). */
export function foundNote(count) {
  return `Your request ended without a clear answer, so we looked in your account: this cover was made and charged once (${credits(count)}).`;
}

/** The problem shown when a paid request ended without a clear answer and no cover of it was found. */
export function lostProblem(count) {
  return {
    title: 'We could not tell whether your cover was made.',
    message: `If it was, ${credits(count)} ${count === 1 ? 'was' : 'were'} used and it is listed under Recent AI images in your dashboard, which can take a few minutes. Look there before you try again.`,
    action: { text: 'Open Recent AI images', href: '/dashboard#ai' },
  };
}

/** The meta tags of a cover, as the server writes them (src/ai/service.ts coverMetaTags), for a cover found in the account. */
export function coverMetaTags(url, width, height, alt) {
  const attr = (text) => String(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return [
    `<meta property="og:image" content="${attr(url)}">`,
    `<meta property="og:image:width" content="${width}">`,
    `<meta property="og:image:height" content="${height}">`,
    `<meta property="og:image:alt" content="${attr(alt)}">`,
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
    : { title: 'Type the title for the cover.', message: 'The full cover needs the title in the form.' };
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
  const frame = imageFrame(image, $('ai-image-status'), { announce: (text) => (status.textContent = text) });
  const lock = pageLock([submit, buy, regenerate]);
  const max = Number(form.dataset.maxPalette) || 3;
  const palette = paletteControl($('ai-palette'), max);
  form.addEventListener('submit', (event) => event.preventDefault());

  const [ai, me] = await Promise.all([loadAiConfig(), loadMe()]);
  if (!ai) return switchedOff(form);
  main.dataset.aiReady = 'true';
  let account = me;
  if (account) for (const node of main.querySelectorAll('[data-ai-signed-in]')) node.hidden = false;
  const freePreviews = freePreviewsOn(ai);
  const cost = ai.credits_per_image;
  // Shown first, so that the widget can hide its box again when there is no site key (a local server).
  if (!freePreviews) showFreePreviewsOff(main);
  else showFreePreviewsOn(main);
  const widget = freePreviews ? turnstileWidget($('ai-widget'), ai.turnstile_site_key, { onerror: (problem) => showProblem(errorBox, problem) }) : null;

  let preview = null;
  let made = false; // a full cover was made on this page: the form's button makes another one
  let logo = null; // { file, id } of the last logo uploaded, so a new background does not upload it again
  const params = new URLSearchParams(location.search);

  /**
   * The form's button and the note beside it. Without free previews the button is the paid one: "Make the cover",
   * then "Make another", with the note saying when the credit is used. With them it makes a free preview, and the
   * facts stand beside the paid buttons of the result instead (showCredits, showFinal).
   */
  function labelSubmit() {
    const paid = !freePreviews && account;
    if (!freePreviews) submit.textContent = submitLabel(cost, Boolean(account), made);
    note.textContent = paid ? chargeNote(cost, made) : '';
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
    const line = $('ai-credits');
    line.replaceChildren();
    if (!account) {
      const size = ai.sizes?.find((each) => each.id === 'cover');
      line.textContent = `The full ${size ? `${size.width} × ${size.height} ` : ''}cover needs an account and costs ${credits(cost)}.`;
      signin.href = resumeHref();
      signin.hidden = false;
      buy.hidden = true;
      return;
    }
    const left = aiCreditsLeft(account, ai);
    line.append(`${chargeNote(cost, false)} You have ${credits(left)} for AI images.`);
    if (account.user.plan === 'free' && ai.free_plan_allowance !== true) line.append(' On the Free plan, top-up images pay for them; the monthly images do not.');
    if (left < cost) line.append(' ', Object.assign(document.createElement('a'), { href: '/pricing', textContent: 'See top-ups and plans' }));
    signin.hidden = true;
    buy.hidden = false;
    buy.textContent = `Get the full cover (${credits(cost)})`;
  }

  function showPreview(focus) {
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

  /** The full cover, from the answer of POST /api/ai/covers or found in the account (`found`: the line saying so). */
  function showFinal(cover, title, found) {
    made = true;
    resultTitle.textContent = 'Your cover';
    frame.show(cover.url, title, cover.width, cover.height);
    $('ai-expires').textContent = `${found ? `${found} ` : ''}${cover.width} × ${cover.height} PNG. It is kept until you delete it in the dashboard.${account?.user?.plan === 'free' ? ' On the Free plan it carries the corner mark.' : ''}`;
    $('ai-open').href = cover.url;
    $('ai-meta-code').textContent = cover.meta_tags;
    $('ai-next').hidden = true;
    $('ai-final').hidden = false;
    // Without free previews, "New background" would do what the form's button does: one paid button, not two.
    regenerate.hidden = !freePreviews;
    regenerate.textContent = `New background (${credits(cost)})`;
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
      if (account) await makeCover(submit, { fresh: true });
      else location.assign(resumeHref());
      return;
    }
    if (!widget.hasToken()) {
      showProblem(errorBox, { title: 'Complete the check that you are a person first.', message: 'It is just above the button.' });
      widget.focus();
      return;
    }
    lock.take(submit, 'Making the preview…');
    status.textContent = 'Making the preview. Drawing and checking a background takes a few seconds.';
    let answer;
    try {
      answer = await request(API.coverPreview, { method: 'POST', json: coverPreviewRequest(values, widget.take(), max) });
    } catch {
      answer = { ok: false, status: 0, body: null };
    } finally {
      lock.release();
      labelSubmit();
    }
    if (!answer.ok) {
      const problem = problemOf(answer);
      showProblem(errorBox, problem);
      status.textContent = problem.title;
      // Signed in, the day's free previews are no reason to stop: the full cover needs none.
      if (problem.code === 'rate_limited' && account) {
        problem.message = 'Free previews start again after 00:00 UTC. Signed in, you can make the full cover without one.';
        showProblem(errorBox, problem);
        const direct = el('button', { class: 'btn btn-secondary btn-sm', type: 'button' }, `Make the full cover without a preview (${credits(cost)})`);
        lock.add(direct);
        direct.addEventListener('click', () => makeCover(direct, { fresh: true }));
        errorBox.append(' ', direct, ' ', chargeNote(cost, false));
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
   * cover of that request is looked for in the account (findMadeImage, by its request_ref) and shown, made and charged
   * once. Not found: throws lostProblem, and the record stays while the request may still be running, so that a reload
   * looks again. The caller holds the lock; the tapped control and the note say what the page is doing.
   */
  async function lookUp(pending) {
    lock.say(LOOKING.label);
    note.textContent = LOOKING.note;
    note.hidden = false;
    status.textContent = 'Checking whether the cover was made.';
    const over = Date.now() - pending.at > PAID_REQUEST_MAX_MS;
    const found = await findMadeImage('cover', pending.ref, { waits: over ? [0] : LOOKUP_WAITS_MS });
    if (!found) {
      if (over) pendingPaid.clear();
      throw lostProblem(cost);
    }
    pendingPaid.clear();
    account = (await loadMe().catch(() => null)) ?? account;
    tabMemory.remove(STATE_KEY);
    const title = typeof pending.title === 'string' ? pending.title : '';
    const cover = { url: found.image.url, width: found.image.width, height: found.image.height };
    cover.meta_tags = coverMetaTags(cover.url, cover.width, cover.height, cutText(title, 300));
    status.textContent = 'The cover is ready.';
    showFinal(cover, title, foundNote(Number(found.image.credits_used)));
  }

  async function makeCover(control, { fresh }) {
    if (lock.held) return;
    resultError.hidden = true;
    // Under the button that was tapped: the form's own (or any, without a result on screen), or the result's.
    const problemBox = control === submit || result.hidden ? errorBox : resultError;
    const values = formValues(form);
    if (values.title.trim() === '') {
      showProblem(problemBox, coverTitleProblem(freePreviews));
      form.elements.title.focus();
      return;
    }
    lock.take(control, 'Making the cover…');
    status.textContent = 'Making the full cover.';
    // The preview whose background this request buys: not offered again after a reload unless nothing was made.
    const bought = fresh ? null : preview;
    try {
      const id = await logoId();
      const body = coverRequest({ ...values, background_id: fresh ? undefined : preview?.background_id, logo_id: id ?? undefined }, max);
      const pending = { tool: 'cover', ref: newRequestRef(), at: Date.now(), title: body.title };
      pendingPaid.set(pending);
      if (bought) tabMemory.remove(STATE_KEY);
      const answer = await paidRequest(API.covers, { ...body, request_ref: pending.ref });
      if (outcomeUnknown(answer, (cover) => typeof cover?.url === 'string')) {
        // The cover may have been made and charged: never offer the same paid request again blindly.
        await lookUp(pending);
        return;
      }
      // An answer that says what happened.
      pendingPaid.clear();
      if (!answer.ok && bought) tabMemory.set(STATE_KEY, { preview: bought });
      if (answer.status === 401) {
        account = null;
        showCredits();
        throw { title: 'You are signed out.', message: 'Sign in again to get the full cover.', action: { text: 'Sign in', href: resumeHref() } };
      }
      if (!answer.ok) throw problemOf(answer);
      if (account && answer.body.usage) account = { ...account, usage: answer.body.usage };
      tabMemory.remove(STATE_KEY);
      status.textContent = 'The cover is ready.';
      showFinal(answer.body, body.title);
    } catch (problem) {
      showProblem(problemBox, problem?.title ? problem : { title: 'That did not work.', message: 'Try again.' });
      status.textContent = problem?.title ?? 'That did not work.';
    } finally {
      lock.release();
      labelSubmit();
    }
  }

  /** A paid request of this page that had no clear answer when the page was reloaded or left: looked up first. */
  async function resumeLookup(pending) {
    lock.take(submit, LOOKING.label);
    try {
      await lookUp(pending);
    } catch (problem) {
      showProblem(errorBox, problem?.title ? problem : { title: 'That did not work.', message: 'Try again.' });
      status.textContent = problem?.title ?? 'That did not work.';
    } finally {
      lock.release();
      labelSubmit();
    }
  }

  buy.addEventListener('click', () => makeCover(buy, { fresh: !preview }));
  regenerate.addEventListener('click', () => makeCover(regenerate, { fresh: true }));
  $('ai-again').addEventListener('click', () => {
    result.hidden = true;
    preview = null;
    tabMemory.remove(STATE_KEY);
    form.elements.title.focus();
  });

  // Signed in, a paid request this page sent before it was reloaded or left is looked up before anything is offered.
  const pending = account ? pendingPaid.get('cover') : null;
  if (pending) void resumeLookup(pending);
}

const aiMain = typeof document === 'undefined' ? null : document.querySelector('main[data-ai-tool="cover"]');
if (aiMain) start(aiMain);
