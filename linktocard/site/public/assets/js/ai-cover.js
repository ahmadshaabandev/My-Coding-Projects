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
import {
  API,
  aiCreditsLeft,
  coverPreviewRequest,
  coverRequest,
  cutText,
  el,
  fitImage,
  formValues,
  freePreviewsOn,
  loadAiConfig,
  loadMe,
  localTime,
  paletteControl,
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

async function start(main) {
  const $ = (id) => document.getElementById(id);
  const form = $('ai-form');
  const submit = $('ai-submit');
  const errorBox = $('ai-error');
  const status = $('ai-status');
  const result = $('ai-result');
  const resultTitle = $('ai-result-title');
  const image = $('ai-image');
  const resultError = $('ai-result-error');
  const buy = $('ai-buy');
  const signin = $('ai-signin');
  const regenerate = $('ai-regenerate');
  const max = Number(form.dataset.maxPalette) || 3;
  const palette = paletteControl($('ai-palette'), max);
  form.addEventListener('submit', (event) => event.preventDefault());

  const [ai, me] = await Promise.all([loadAiConfig(), loadMe()]);
  if (!ai) return switchedOff(form);
  main.dataset.aiReady = 'true';
  let account = me;
  if (account) for (const node of main.querySelectorAll('[data-ai-signed-in]')) node.hidden = false;
  const freePreviews = freePreviewsOn(ai);
  const widget = freePreviews ? turnstileWidget($('ai-widget'), ai.turnstile_site_key, { onerror: (problem) => showProblem(errorBox, problem) }) : null;
  if (!freePreviews) {
    showFreePreviewsOff(main);
    submit.textContent = account ? `Make the full cover (${credits(ai.credits_per_image)})` : 'Sign in to make the full cover';
  } else {
    showFreePreviewsOn(main);
  }

  let preview = null;
  let logo = null; // { file, id } of the last logo uploaded, so a new background does not upload it again
  const params = new URLSearchParams(location.search);

  const checkId = params.get('check_id');
  if (checkId && CHECK_ID.test(checkId)) {
    form.elements.check_id.value = checkId;
    const stored = tabMemory.get(CHECK_KEY);
    const note = $('ai-from-check');
    if (stored && stored.id === checkId) {
      fill(form, stored, palette);
      note.textContent = `The text comes from your check of ${stored.url || 'the page'}. Change it if you like; the picture is drawn from the style, colours and motif only.`;
    } else {
      note.textContent = checkNote(freePreviews);
    }
    note.hidden = false;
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
      line.textContent = `The full ${size ? `${size.width} × ${size.height} ` : ''}cover needs an account and costs ${credits(ai.credits_per_image)}.`;
      signin.href = resumeHref();
      signin.hidden = false;
      buy.hidden = true;
      return;
    }
    const left = aiCreditsLeft(account, ai);
    line.append(`The full cover costs ${credits(ai.credits_per_image)}. You have ${credits(left)} for AI images.`);
    if (account.user.plan === 'free' && ai.free_plan_allowance !== true) line.append(' On the Free plan, top-up images pay for them; the monthly images do not.');
    if (left < ai.credits_per_image) line.append(' ', Object.assign(document.createElement('a'), { href: '/pricing', textContent: 'See top-ups and plans' }));
    signin.hidden = true;
    buy.hidden = false;
    buy.textContent = `Get the full cover (${credits(ai.credits_per_image)})`;
    delete buy.dataset.label;
  }

  function showImage(src, alt, width, height) {
    image.hidden = true;
    image.onload = () => {
      image.hidden = false;
    };
    image.onerror = () => showProblem(resultError, { title: 'The image could not be loaded.', message: 'Reload the page and try again.' });
    image.width = width;
    image.height = height;
    image.alt = alt;
    image.src = src;
  }

  function showPreview(focus) {
    resultError.hidden = true;
    resultTitle.textContent = 'Preview';
    showImage(preview.image_url, `Preview of the cover for “${preview.values.title || 'your page'}”`, preview.width ?? 600, preview.height ?? 315);
    $('ai-expires').textContent = `Free preview, ${preview.width ?? 600} × ${preview.height ?? 315} pixels, with a corner mark. Kept until ${localTime(preview.expires_at)}.`;
    $('ai-next').hidden = false;
    $('ai-final').hidden = true;
    showCredits();
    result.hidden = false;
    if (focus) resultTitle.focus();
  }

  function showFinal(cover, title) {
    resultTitle.textContent = 'Your cover';
    showImage(cover.url, title, cover.width, cover.height);
    $('ai-expires').textContent = `${cover.width} × ${cover.height} PNG. It is kept until you delete it in the dashboard.${account?.user?.plan === 'free' ? ' On the Free plan it carries the corner mark.' : ''}`;
    $('ai-open').href = cover.url;
    $('ai-meta-code').textContent = cover.meta_tags;
    $('ai-next').hidden = true;
    $('ai-final').hidden = false;
    regenerate.textContent = `New background (${credits(ai.credits_per_image)})`;
    delete regenerate.dataset.label;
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
    setBusy(submit, true, 'Making the preview…');
    status.textContent = 'Making the preview. Drawing and checking a background takes a few seconds.';
    const answer = await request(API.coverPreview, { method: 'POST', json: coverPreviewRequest(values, widget.take(), max) });
    setBusy(submit, false);
    if (!answer.ok) {
      const problem = problemOf(answer);
      showProblem(errorBox, problem);
      status.textContent = problem.title;
      // Signed in, the day's free previews are no reason to stop: the full cover needs none.
      if (problem.code === 'rate_limited' && account) {
        problem.message = 'Free previews start again after 00:00 UTC. Signed in, you can make the full cover without one.';
        showProblem(errorBox, problem);
        const direct = el('button', { class: 'btn btn-secondary btn-sm', type: 'button' }, `Make the full cover without a preview (${credits(ai.credits_per_image)})`);
        direct.addEventListener('click', () => makeCover(direct, { fresh: true }));
        errorBox.append(' ', direct);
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

  async function makeCover(control, { fresh }) {
    resultError.hidden = true;
    // Without a preview on screen, problems show under the form.
    const problemBox = result.hidden ? errorBox : resultError;
    const values = formValues(form);
    if (values.title.trim() === '') {
      showProblem(problemBox, coverTitleProblem(freePreviews));
      form.elements.title.focus();
      return;
    }
    setBusy(control, true, fresh ? 'Drawing a new background…' : 'Making the cover…');
    status.textContent = 'Making the full cover.';
    try {
      const id = await logoId();
      const body = coverRequest({ ...values, background_id: fresh ? undefined : preview?.background_id, logo_id: id ?? undefined }, max);
      const answer = await request(API.covers, { method: 'POST', json: body });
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
      setBusy(control, false);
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
}

const aiMain = typeof document === 'undefined' ? null : document.querySelector('main[data-ai-tool="cover"]');
if (aiMain) start(aiMain);
