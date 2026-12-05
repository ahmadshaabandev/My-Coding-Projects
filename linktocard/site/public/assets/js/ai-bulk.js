// Tool 2, bulk covers and newsletter headers: /tools/bulk-blog-covers (site feature "ai").
//
// Without an account: "Preview the first title" makes one free preview of the preset's look
// (POST /api/tools/ai/cover-preview, Turnstile), from the first title of the CSV file or a typed one.
// Signed in: the saved presets fill the form (GET /api/ai/presets); "Make the covers" saves the preset
// (POST /api/ai/presets, or PATCH /api/ai/presets/{id} for a saved one, with a logo uploaded first
// through POST /api/ai/uploads), starts a batch from the feed address or the CSV file
// (POST /api/ai/batches) and follows it (GET /api/ai/batches/{id}) until it ends, then links its ZIP
// (GET /api/ai/batches/{id}/zip). The dashboard's AI images tab shows the same presets and batches.
// Without free previews (GET /api/config ai.free_previews false: the deployment has no Turnstile yet,
// and every free preview would answer 503), the page says so (#ai-no-free) and "Preview the first
// title" and its check go; "Make the covers" works as before.
import {
  API,
  batchRequest,
  coverPreviewRequest,
  fitImage,
  firstCsvTitle,
  formValues,
  freePreviewsOn,
  loadAccount,
  loadAiConfig,
  localTime,
  notReached,
  paletteControl,
  presetRequest,
  problemOf,
  request,
  showFreePreviewsOff,
  showFreePreviewsOn,
  showProblem,
  signInHref,
  switchedOff,
  turnstileWidget,
  uploadImage,
} from './ai-tools.js';

const PAGE = '/tools/bulk-blog-covers';
const POLL_MS = 3000;
/** Batch states after which nothing more happens on its own (src/db/migrations/0009_ai.sql). */
export const BATCH_ENDED = ['done', 'partial', 'failed', 'cancelled'];

/** Finished and failed covers of a batch (its `counts`, src/ai/batches.ts aiBatchJson). */
export function batchCounts(batch) {
  const counts = batch?.counts && typeof batch.counts === 'object' ? batch.counts : (batch ?? {});
  return { total: Number(batch?.total) || 0, done: Number(counts.done) || 0, failed: Number(counts.failed) || 0 };
}

/**
 * What "Make the covers" says to a visitor who is signed out. The preview is named only where this
 * deployment makes one (freePreviewsOn): without it, "Preview the first title" is hidden, and so must
 * be any word of it.
 */
export function signInProblem(freePreviews, href) {
  return {
    title: 'Making the covers needs an account.',
    message: freePreviews ? 'Sign in with your email address; the preview needs none.' : 'Sign in with your email address.',
    action: { text: 'Sign in', href },
  };
}

/** Whether a batch waits for credits (status paused_no_credits). */
export const batchPaused = (batch) => batch?.status === 'paused_no_credits' || batch?.status === 'paused';

/** The words for a batch's state, from GET /api/ai/batches/{id}. */
export function batchStatusText(batch) {
  const { total, done, failed } = batchCounts(batch);
  const count = `${done.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} covers made`;
  const failures = failed > 0 ? `, ${failed.toLocaleString('en-US')} could not be made` : '';
  switch (batch?.status) {
    case 'queued':
      return `Waiting to start. ${count}.`;
    case 'running':
      return `Making the covers: ${count}${failures}.`;
    case 'paused':
    case 'paused_no_credits': {
      const reason = batch.paused?.reason ?? batch.paused_reason;
      // The credits are there, held by the account's other AI image requests for longer than the batch waits (src/ai/batches.ts).
      if (reason === 'credits_held') return `Paused: your credits stayed held by your other AI image requests for longer than the batch waits for them. ${count}${failures}. Nothing was charged for the covers not made yet. Resume the batch in a few minutes; the covers already made are kept.`;
      // One of its covers stayed in progress in an earlier try, or that try had just failed (src/ai/batches.ts COVER_IN_PROGRESS): not a lack of credits.
      if (reason === 'cover_in_progress') return `Paused: one of the batch’s covers was still being made by an earlier try, or that try had just failed, for longer than the batch waits for it. ${count}${failures}. Nothing was charged for the covers not made yet. Resume the batch: that cover is then made, or charged once if it was made already; the covers already made are kept.`;
      return `Paused: ${reason === 'ai_credits_required' ? 'the Free plan’s monthly images do not pay for AI images' : 'no credits are left for AI images'}. ${count}${failures}. Add credits, then resume the batch; the covers already made are kept.`;
    }
    case 'done':
      return `Finished: ${count}.`;
    case 'partial':
      return `Finished: ${count}${failures}.`;
    case 'failed':
      return `The batch failed: ${count}${failures}.`;
    case 'cancelled':
      return `Cancelled: ${count}.`;
    default:
      return count;
  }
}

/** The batch row in an answer: { batch: {...} } or the row itself. */
export const batchOf = (body) => (body && typeof body === 'object' && body.batch && typeof body.batch === 'object' ? body.batch : body);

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

export async function start(main) {
  const $ = (id) => document.getElementById(id);
  const form = $('ai-form');
  const submit = $('ai-submit');
  const tryButton = $('ai-try');
  const errorBox = $('ai-error');
  const status = $('ai-status');
  const result = $('ai-result');
  const resultTitle = $('ai-result-title');
  const resultError = $('ai-result-error');
  const picker = $('ai-preset-pick');
  const max = Number(form.dataset.maxPalette) || 3;
  const palette = paletteControl($('ai-palette'), max);
  form.addEventListener('submit', (event) => event.preventDefault());

  // Each asked again a few times while its answer does not say (ai-tools.js OPEN_RETRY_WAITS_MS): a config that still does
  // not come shows its problem, not "switched off" (P3); an account that does not come (not a 401) is signed out (P2).
  const [config, account] = await Promise.all([loadAiConfig(), loadAccount()]);
  if (config.problem) return notReached(form, errorBox, config.problem);
  const ai = config.ai;
  if (!ai) return switchedOff(form);
  const me = account.me;
  main.dataset.aiReady = 'true';
  const freePreviews = freePreviewsOn(ai);
  const widget = freePreviews ? turnstileWidget($('ai-widget'), ai.turnstile_site_key, { onerror: (problem) => showProblem(errorBox, problem) }) : null;
  if (!freePreviews) {
    showFreePreviewsOff(main);
    tryButton.hidden = true;
    tryButton.disabled = true;
  } else {
    showFreePreviewsOn(main);
  }
  let presets = [];
  let logo = null; // { file, id }
  let poll = null;

  if (me) {
    for (const node of main.querySelectorAll('[data-ai-signed-in]')) node.hidden = false;
    $('ai-account').textContent = `Signed in as ${me.user.email}. Each finished cover costs ${ai.credits_per_image} ${ai.credits_per_image === 1 ? 'credit' : 'credits'}, taken when it is stored.`;
    const answer = await request(API.presets);
    if (answer.ok && Array.isArray(answer.body?.presets)) {
      presets = answer.body.presets;
      for (const preset of presets) picker.append(Object.assign(document.createElement('option'), { value: preset.id, textContent: preset.name }));
    }
  } else {
    $('ai-signin').href = signInHref(PAGE);
  }

  picker.addEventListener('change', () => {
    const preset = presets.find((each) => each.id === picker.value);
    if (!preset) return;
    form.elements.name.value = preset.name;
    form.elements.size.value = preset.size;
    form.elements.style.value = preset.style;
    form.elements.motif.value = preset.motif;
    for (const radio of form.querySelectorAll('input[name="layout"]')) radio.checked = radio.value === preset.layout;
    palette.set(preset.palette);
    form.elements.logo.value = '';
    logo = null;
    const hint = $('ai-logo-hint');
    hint.querySelector('[data-kept]')?.remove();
    if (preset.logo_id) hint.append(Object.assign(document.createElement('span'), { textContent: ' This preset keeps its logo unless you choose another file.' }));
    hint.lastElementChild?.setAttribute('data-kept', '');
  });

  form.elements.csv.addEventListener('change', async () => {
    const file = form.elements.csv.files?.[0];
    if (!file || form.elements.preview_title.value.trim() !== '') return;
    form.elements.preview_title.value = firstCsvTitle(await file.text()).slice(0, form.elements.preview_title.maxLength > 0 ? form.elements.preview_title.maxLength : 120);
  });

  tryButton.addEventListener('click', async () => {
    if (!widget) return;
    errorBox.hidden = true;
    const values = formValues(form);
    const title = values.preview_title.trim();
    if (title === '') {
      showProblem(errorBox, { title: 'Type a title to try.', message: 'Or choose a CSV file: its first title is used.' });
      form.elements.preview_title.focus();
      return;
    }
    if (!widget.hasToken()) {
      showProblem(errorBox, { title: 'Complete the check that you are a person first.', message: 'It is just above the buttons.' });
      widget.focus();
      return;
    }
    setBusy(tryButton, true, 'Making the preview…');
    status.textContent = 'Making the preview. Drawing and checking a background takes a few seconds.';
    const answer = await request(API.coverPreview, { method: 'POST', json: coverPreviewRequest({ ...values, title, url: undefined }, widget.take(), max) });
    setBusy(tryButton, false);
    if (!answer.ok) {
      const problem = problemOf(answer);
      showProblem(errorBox, problem);
      status.textContent = problem.title;
      return;
    }
    const image = $('ai-image');
    image.hidden = true;
    image.onload = () => {
      image.hidden = false;
    };
    image.width = answer.body.width ?? 600;
    image.height = answer.body.height ?? 315;
    image.alt = `Preview of a cover for “${title}”`;
    image.src = answer.body.image_url;
    $('ai-frame').hidden = false;
    $('ai-expires').textContent = `Free preview with a corner mark, kept until ${localTime(answer.body.expires_at)}. Each cover of a batch gets its own background.`;
    $('ai-expires').hidden = false;
    resultTitle.textContent = 'Preview';
    $('ai-progress').textContent = '';
    $('ai-meter').hidden = true;
    $('ai-batch-actions').hidden = true;
    resultError.hidden = true;
    result.hidden = false;
    status.textContent = 'The preview is ready.';
    resultTitle.focus();
  });

  /** The preset's id after saving what the form shows: a new preset, or the saved one changed. */
  async function savePreset() {
    const values = formValues(form);
    if (values.name.trim() === '') throw { title: 'Give the preset a name.', message: 'For example the name of your blog.', field: 'name' };
    const file = form.elements.logo.files?.[0];
    let logoId;
    if (file) {
      if (!form.elements.rights.checked) throw { title: 'Confirm that the logo is yours.', message: 'Tick the box under the logo, or remove the file.', field: 'rights' };
      if (logo?.file !== file) {
        let fitted;
        try {
          fitted = await fitImage(file, { maxSide: ai.uploads.logo.max_side, maxBytes: ai.uploads.logo.max_bytes });
        } catch (failure) {
          throw { title: 'This logo cannot be used.', message: failure.message, field: 'logo' };
        }
        const uploaded = await uploadImage(fitted, 'logo');
        if (uploaded.problem) throw { ...uploaded.problem, field: 'logo' };
        logo = { file, id: uploaded.upload.id };
      }
      logoId = logo.id;
    }
    const body = presetRequest({ ...values, logo_id: logoId }, max);
    const saved = presets.find((each) => each.id === picker.value);
    const answer = saved ? await request(`${API.presets}/${encodeURIComponent(saved.id)}`, { method: 'PATCH', json: body }) : await request(API.presets, { method: 'POST', json: body });
    if (!answer.ok) throw problemOf(answer);
    const preset = answer.body?.preset ?? answer.body;
    if (!saved && preset?.id) {
      presets.push(preset);
      picker.append(Object.assign(document.createElement('option'), { value: preset.id, textContent: preset.name, selected: true }));
      picker.value = preset.id;
    }
    return preset.id;
  }

  let followed = null;

  function follow(batch) {
    clearTimeout(poll);
    followed = batch;
    const meter = $('ai-meter');
    const zip = $('ai-zip');
    const { total, done, failed } = batchCounts(batch);
    $('ai-progress').textContent = batchStatusText(batch);
    meter.max = Math.max(1, total);
    meter.value = done + failed;
    meter.hidden = false;
    $('ai-batch-actions').hidden = false;
    $('ai-dashboard-link').href = '/dashboard#ai';
    const ended = BATCH_ENDED.includes(batch.status);
    const paused = batchPaused(batch);
    $('ai-resume').hidden = !paused;
    if ((ended || paused) && done > 0) {
      zip.href = `${API.batches}/${encodeURIComponent(batch.id)}/zip`;
      zip.removeAttribute('aria-disabled');
      zip.hidden = false;
    } else {
      zip.hidden = true;
    }
    // The newest finished cover, so the visitor sees what the batch makes.
    // Not .at(-1): Safari has it only from 15.4 (D2-PAGE-4).
    const finished = Array.isArray(batch.items) ? batch.items.filter((item) => item?.cover?.url) : [];
    const latest = finished.length > 0 ? finished[finished.length - 1] : null;
    if (latest) {
      const image = $('ai-image');
      if (image.getAttribute('src') !== latest.cover.url) {
        image.width = latest.cover.width;
        image.height = latest.cover.height;
        image.alt = `Cover for “${latest.title}”`;
        image.onload = () => {
          image.hidden = false;
        };
        image.src = latest.cover.url;
      }
      $('ai-frame').hidden = false;
    }
    if (ended || paused) {
      status.textContent = batchStatusText(batch);
      return;
    }
    poll = setTimeout(async () => {
      const answer = await request(`${API.batches}/${encodeURIComponent(batch.id)}`);
      if (answer.ok) follow(batchOf(answer.body));
      else {
        showProblem(resultError, problemOf(answer));
        poll = setTimeout(() => follow(batch), POLL_MS * 3);
      }
    }, POLL_MS);
  }

  $('ai-resume').addEventListener('click', async () => {
    if (!followed) return;
    const control = $('ai-resume');
    resultError.hidden = true;
    setBusy(control, true, 'Resuming…');
    const answer = await request(`${API.batches}/${encodeURIComponent(followed.id)}/resume`, { method: 'POST' });
    setBusy(control, false);
    if (!answer.ok) return showProblem(resultError, problemOf(answer));
    follow({ ...followed, ...batchOf(answer.body) });
  });

  /** A batch is being started (the preset saved, then its POST): until that ends, sending the form again does nothing. */
  let starting = false;

  form.addEventListener('submit', async () => {
    // While a start runs: "Make the covers" is disabled, but a script (form.requestSubmit) still sends the form, and a
    // second POST /api/ai/batches would start and charge a second batch of the same posts (CHG-1).
    if (starting) return;
    errorBox.hidden = true;
    if (!me) {
      showProblem(errorBox, signInProblem(freePreviews, signInHref(PAGE)));
      return;
    }
    const rssUrl = form.elements.rss_url.value.trim();
    const csvFile = form.elements.csv.files?.[0];
    if (!rssUrl && !csvFile) {
      showProblem(errorBox, { title: 'Add your posts.', message: 'Give a feed address or choose a CSV file.' });
      form.elements.rss_url.focus();
      return;
    }
    starting = true;
    setBusy(submit, true, 'Starting…');
    status.textContent = 'Saving the preset and starting the batch.';
    try {
      const presetId = await savePreset();
      const csv = rssUrl ? undefined : await csvFile.text();
      const siteName = form.elements.site_name.value.trim();
      const answer = await request(API.batches, { method: 'POST', json: { ...batchRequest(presetId, { rss_url: rssUrl, csv }), ...(siteName ? { site_name: siteName } : {}) } });
      if (!answer.ok) throw problemOf(answer);
      resultTitle.textContent = 'Progress';
      $('ai-frame').hidden = true;
      $('ai-image').removeAttribute('src');
      $('ai-expires').hidden = true;
      resultError.hidden = true;
      result.hidden = false;
      follow(batchOf(answer.body));
      resultTitle.focus();
    } catch (problem) {
      showProblem(errorBox, problem?.title ? problem : { title: 'That did not work.', message: 'Try again.' });
      status.textContent = problem?.title ?? 'That did not work.';
      const field = problem?.field && form.elements[problem.field];
      if (field?.focus) field.focus();
    } finally {
      setBusy(submit, false);
      starting = false;
    }
  });
  // "Make the covers" is printed disabled (bulk-blog-covers.html): before this script handles the form, a tap or Enter
  // would send it natively, a GET to this page with the form's fields in its address. Enabled now that the handler
  // above sends it.
  submit.disabled = false;
}

const aiMain = typeof document === 'undefined' ? null : document.querySelector('main[data-ai-tool="bulk"]');
if (aiMain) start(aiMain);
