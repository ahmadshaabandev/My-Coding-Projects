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
//
// The batch start (docs/proposals/2026-12-next-change-plan.md, Part 2, with the owner's choices of 2026-12-05: 3 the
// re-sends, 6 the cover window, 7 no takeover when the page opens, 9). Each tap of "Make the covers" gets a new request
// reference (newRequestRef), sent as request_ref, and the server makes at most one batch per reference
// (src/ai/batches.ts startPageBatch): the same body and reference again is answered with that batch, and nothing more
// is created or charged. So a send whose answer is lost or unclear (startAnswer) is sent again, the same body with the
// same reference, at 3, 5, 7, 10 and 15 s after the tap (START_SEND_WAITS_MS; a send still waiting then goes as soon as
// the one before it ends), each send waited for 15 s plus 1 s per 32 KB of its body, so that an upload still sending is
// not cut off, and aborted then (startSendLimit: no request left open); then the page looks for the batch of the reference
// (GET /api/ai/batches?request_ref=, lookUntil) until the start cannot be running any more (paidRequestEnd of the last
// send: the cover and QR pages' window). From the first send until the tap is settled the page keeps a record of it,
// { tool: "bulk", ref, at } (at: the time of the last send), in the state of the history entry it was sent from
// (pendingPaid), and nowhere else; the body is kept in memory only. A reload of that entry, or Back or Forward to it,
// only looks (resumeLook), even when GET /api/me gets no answer that says. "Make the covers" and "Preview the first
// title" stay locked from the tap until it is settled, and #ai-expires is hidden and cleared at every tap. The words of
// each state are Part 2's, items 1 to 9 (BULK_LOOKING, BULK_FOUND, sameCoversLine, batchLostProblem,
// OLD_SERVER_PROBLEM); item 10, a time limit on the preset save, is left out, as the owner chose.
import {
  API,
  API_ERROR_CODES,
  batchRequest,
  coverPreviewRequest,
  fitImage,
  firstCsvTitle,
  formValues,
  freePreviewsOn,
  loadAccount,
  loadAiConfig,
  localTime,
  LOOK_TIMEOUT_MS,
  lookUntil,
  newRequestRef,
  notReached,
  paletteControl,
  pendingPaid,
  presetRequest,
  problemOf,
  readAccount,
  request,
  REQUEST_IN_PROGRESS,
  REQUEST_REF_USED,
  requestWithin,
  showFreePreviewsOff,
  showFreePreviewsOn,
  showProblem,
  signInHref,
  stillRunningUntil,
  switchedOff,
  turnstileWidget,
  uploadImage,
} from './ai-tools.js';

const PAGE = '/tools/bulk-blog-covers';
const POLL_MS = 3000;

/** The tool of the bulk page's record in history.state (pendingPaid): { tool: 'bulk', ref, at }. */
export const BULK_TOOL = 'bulk';
/**
 * When each send of one tap's batch start goes, counted from the tap (the owner's choice 3 of 2026-12-05, fixed times
 * from the tap): the first at once, then a re-send of the same body and reference at 3, 5, 7, 10 and 15 s, while no
 * send has settled the tap. Sends never overlap: one due while the send before it still waits goes when that one ends.
 */
export const START_SEND_WAITS_MS = [0, 3000, 5000, 7000, 10_000, 15_000];
/** The base of how long each send is waited for: no answer by then is "no answer", and the send is aborted. */
export const START_SEND_LIMIT_MS = 15_000;
/**
 * The upload speed a send's limit allows for on top of START_SEND_LIMIT_MS: 1 s per 32 KB of body (about 256 kbit/s),
 * so that a CSV still being uploaded on a slow line is not cut off. The largest body the server takes,
 * AI.maxBatchRequestBytes (2 MiB), gets 15 + 64 = 79 s.
 */
export const START_SEND_BYTES_PER_SECOND = 32 * 1024;
/** How long one send of a body of `bytes` bytes is waited for (startSendLimit(0) = START_SEND_LIMIT_MS). */
export function startSendLimit(bytes) {
  return START_SEND_LIMIT_MS + Math.ceil(Math.max(0, bytes) / START_SEND_BYTES_PER_SECOND) * 1000;
}

const credits = (count) => `${count.toLocaleString('en-US')} ${count === 1 ? 'credit' : 'credits'}`;

/**
 * What "Make the covers", the note in place of "Signed in as …" (#ai-account) and the status line say while the page
 * looks for the batch of a start whose answer was lost or unclear, or of a start whose record a reopened entry holds
 * (Part 2, item 1).
 */
export const BULK_LOOKING = {
  label: 'Looking for it…',
  note: 'Looking in your account for a batch from your last request.',
  status: 'Checking whether the batch was created.',
};

/**
 * The note while the page looks (item 1), with, only in the look phase (after the re-sends, or at once after a reload)
 * and while that time is ahead, the time until which it keeps looking (`until`, stillRunningUntil). "At the latest":
 * it stops earlier when a look settles the tap. It says only what the page does, not when the server can still create
 * the batch.
 */
export function bulkLookingNote(until) {
  return until ? `${BULK_LOOKING.note} This page keeps looking until ${until} (your time) at the latest.` : BULK_LOOKING.note;
}

/** Item 3: the line over the batch of the tap's own reference (a send answered replayed_by request_ref, or a look). */
export const BULK_FOUND = 'We looked in your account for the batch of your last request: this is it, and it was created once.';

/**
 * Item 5: the line over an unfinished batch of the same covers that a send (replayed_by same_covers) or a look
 * (matched) answered: `feed`, the posts came from a feed address (else a CSV file); `count`, ai.credits_per_image.
 */
export function sameCoversLine(feed, count) {
  return `A batch you asked for earlier, with the same ${feed ? 'feed address' : 'posts'}, site name, size, style, motif, text layout, colours and logo, had not finished. So no new batch was created, and nothing was charged for this request. Each finished cover of that batch costs ${credits(count)}, taken when it is stored.`;
}

/**
 * Item 6: nothing could be confirmed (no send or look settled the tap by the end, the early stop, a 409
 * request_ref_used, a re-send's 400 naming request_ref). `earlier`: the Progress view shows a batch of an earlier tap.
 */
export function batchLostProblem(count, earlier = false) {
  return {
    title: 'We could not tell whether your batch was created.',
    message: `If it was, leaving this page does not stop it, and each finished cover costs ${credits(count)}, taken when it is stored. Look under Batches in the AI images tab of your dashboard before you try again.${earlier ? ' The batch shown on this page is from an earlier request.' : ''}`,
    action: { text: 'Open your batches', href: '/dashboard#ai' },
  };
}

/** Item 8: the first send's 400 naming request_ref as an unknown field (a server from before this change, after a rollback). */
export const OLD_SERVER_PROBLEM = { title: 'This request was refused.', message: 'Reload the page and try again.' };

/**
 * What one send of a tap's batch start says (POST /api/ai/batches with the tap's request_ref `ref`; `first`: the tap's
 * first send; `answer.cut`: no answer within START_SEND_LIMIT_MS, aborted then):
 *   { kind: 'batch', batch, replayedBy }  a 2xx with a batch: created by this send (no replayed_by), or the batch of the
 *                                         reference (replayed_by request_ref), or an unfinished batch of the same covers
 *                                         or the one the reference was tied to (same_covers); items 3 to 5
 *   { kind: 'unclear', running }          item 1: no answer, status 0, an answer that is not our API's, internal_error, a
 *                                         2xx without a batch, a 409 request_in_progress naming `ref` (running: its start
 *                                         runs on the server), and on a re-send 401, 403 account_suspended, 429 and 503
 *   { kind: 'other' }                     item 2: a 409 request_in_progress naming another reference (another start of the
 *                                         account runs; nothing was created or charged for this send)
 *   { kind: 'refused', problem }          item 7: a definite refusal, shown with its existing words
 *   { kind: 'unknown' }                   item 6: a 409 request_ref_used, a re-send's 400 naming request_ref
 *   { kind: 'old' }                       item 8: the first send's 400 naming request_ref as an unknown field
 */
export function startAnswer(answer, ref, first) {
  if (answer.cut || answer.status === 0) return { kind: 'unclear', running: false };
  if (answer.ok) {
    const batch = batchOf(answer.body);
    if (!batch || typeof batch !== 'object' || typeof batch.id !== 'string' || batch.id === '') return { kind: 'unclear', running: false };
    return { kind: 'batch', batch, replayedBy: typeof answer.body.replayed_by === 'string' ? answer.body.replayed_by : null };
  }
  const error = answer.body && typeof answer.body === 'object' && answer.body.error && typeof answer.body.error === 'object' ? answer.body.error : null;
  const code = error?.code;
  // Not our API's answer (a proxy's 408, a page of Cloudflare's edge), or our internal_error: the start may have run.
  if (!API_ERROR_CODES.includes(code) || code === 'internal_error') return { kind: 'unclear', running: false };
  const details = error.details && typeof error.details === 'object' ? error.details : {};
  if (answer.status === 409 && code === 'conflict' && details.reason === REQUEST_IN_PROGRESS) return details.request_ref === ref ? { kind: 'unclear', running: true } : { kind: 'other' };
  if (answer.status === 409 && code === 'conflict' && details.reason === REQUEST_REF_USED) return { kind: 'unknown' };
  if (answer.status === 400 && code === 'invalid_request' && Array.isArray(details.unknown_fields) && details.unknown_fields.includes('request_ref')) return first ? { kind: 'old' } : { kind: 'unknown' };
  // Final on the first send only: on a re-send, an earlier send of the tap may have started the batch.
  if (!first && (answer.status === 401 || (answer.status === 403 && code === 'account_suspended') || answer.status === 429 || answer.status === 503)) return { kind: 'unclear', running: false };
  return { kind: 'refused', problem: problemOf(answer) };
}

/**
 * One send of a batch start: POST /api/ai/batches with the tap's body (its request_ref in it), waited for
 * startSendLimit(the body's size in bytes). With no answer by then it is aborted, so that no request is left open (plan item D), and answers
 * status 0 with `cut`: the page stopped waiting, and the request may still be on its way to the server.
 */
export async function sendStart(body) {
  const controller = new AbortController();
  let cut = false;
  const timer = setTimeout(() => {
    cut = true;
    controller.abort();
  }, startSendLimit(new TextEncoder().encode(JSON.stringify(body)).length));
  try {
    const answer = await request(API.batches, { method: 'POST', json: body, signal: controller.signal });
    return cut ? { ok: false, status: 0, body: null, headers: new Headers(), cut } : answer;
  } catch {
    return { ok: false, status: 0, body: null, headers: new Headers(), cut };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * One look for the batch of a start's reference (GET /api/ai/batches?request_ref=, given up after LOOK_TIMEOUT_MS), for
 * lookUntil: { batch, matched } when the answer names one (matched: it is the batch the reference was tied to by a
 * same_covers answer, item 5; else the reference's own batch, item 3); { ended: true } once the start has been seen
 * running (`seenRunning`: a 409 naming the reference, or an earlier look listing it in `running`) and this look lists it
 * neither running nor with a batch: it ended without one (the early stop, item 6; the server releases a start's run row
 * only after its batch is stored); else undefined. A look counts only if its answer carries `running`, which the server
 * reads in one batch with the reference's batch.
 */
export function batchLook(ref, seenRunning = false) {
  let named = seenRunning === true;
  return async () => {
    const answer = await requestWithin(`${API.batches}?request_ref=${encodeURIComponent(ref)}`, LOOK_TIMEOUT_MS);
    const body = answer.ok && answer.body && typeof answer.body === 'object' ? answer.body : null;
    if (!body || !Array.isArray(body.running)) return undefined;
    const batch = Array.isArray(body.batches) ? body.batches.find((each) => each && typeof each === 'object' && typeof each.id === 'string' && each.id !== '') : undefined;
    if (batch) return { batch, matched: body.matched === true };
    if (body.running.some((entry) => entry?.request_ref === ref)) named = true;
    else if (named) return { ended: true };
    return undefined;
  };
}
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
  const expires = $('ai-expires');
  const accountLine = $('ai-account');
  const signinLink = $('ai-signin');
  const max = Number(form.dataset.maxPalette) || 3;
  const palette = paletteControl($('ai-palette'), max);
  form.addEventListener('submit', (event) => event.preventDefault());
  // The record of a batch start in this history entry, if any, is carried from now on into an entry made by a link
  // within the page (the skip link to #content), also while the page waits for its config and account, and when it
  // cannot be used (notReached, switchedOff): a reload there still looks for that start's batch (LK-1).
  pendingPaid.get(BULK_TOOL);

  // Each asked again a few times while its answer does not say (ai-tools.js OPEN_RETRY_WAITS_MS): a config that still does
  // not come shows its problem, not "switched off" (P3); an account that does not come (not a 401) is signed out (P2),
  // unless this entry holds the record of a batch start: then signed in is not known (accountUnknown), and the page looks
  // for that start's batch all the same (Part 2, design line 12).
  const [config, first] = await Promise.all([loadAiConfig(), readAccount()]);
  if (config.problem) return notReached(form, errorBox, config.problem);
  const ai = config.ai;
  if (!ai) return switchedOff(form);
  /**
   * Whether signed in is not known: GET /api/me got no answer that says (not a 401), and this entry holds the record of
   * a batch start, whose visitor was signed in when it was sent. Until the account is read (asked again below, without
   * waiting), the note under the button is empty, the page offers what it offers a signed-in visitor, and a start it
   * sends is the server's to refuse (401).
   */
  let accountUnknown = Boolean(first.failed) && pendingPaid.get(BULK_TOOL) !== null;
  let me = first.failed && !accountUnknown ? (await loadAccount(first)).me : first.me;
  const signedIn = () => Boolean(me) || accountUnknown;
  main.dataset.aiReady = 'true';
  const freePreviews = freePreviewsOn(ai);
  const cost = ai.credits_per_image;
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
  /** From a tap of "Make the covers" (or a page opened with a record) until it is settled: no second start, no preview. */
  let starting = false;
  /** A free preview is being made ("Preview the first title"). */
  let previewing = false;

  /**
   * The note under "Make the covers", as it is when no start is looking: "Signed in as …" once GET /api/me has answered;
   * empty while signed in is not known; signed out, the printed words with the sign-in link.
   */
  function accountNote() {
    if (me) accountLine.textContent = `Signed in as ${me.user.email}. Each finished cover costs ${credits(cost)}, taken when it is stored.`;
    else if (accountUnknown) accountLine.textContent = '';
    else accountLine.replaceChildren('Making the covers needs an account. ', signinLink);
  }

  /** The signed-in fields (the saved presets) and the saved presets themselves. */
  async function showSignedIn() {
    for (const node of main.querySelectorAll('[data-ai-signed-in]')) node.hidden = false;
    const answer = await request(API.presets);
    if (answer.ok && Array.isArray(answer.body?.presets)) {
      presets = answer.body.presets;
      for (const preset of presets) picker.append(Object.assign(document.createElement('option'), { value: preset.id, textContent: preset.name }));
    }
  }

  signinLink.href = signInHref(PAGE);
  // Signed in (or not known), a start this entry sent before it was reloaded or left is looked for before anything is
  // offered (resumeLook, at the end); meanwhile the note does not say "Signed in as …".
  const pending = signedIn() ? pendingPaid.get(BULK_TOOL) : null;
  if (me) {
    if (!pending) accountNote();
    await showSignedIn();
  }
  if (accountUnknown) {
    // Asked again without waiting: the look goes on meanwhile. A read that still fails leaves it not known.
    void loadAccount().then(async ({ me: read, failed }) => {
      if (failed) return;
      accountUnknown = false;
      me = read;
      if (!starting) accountNote();
      if (me) await showSignedIn();
    });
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
    // Locked from a tap of "Make the covers" until it is settled (a browser fires no click on a disabled button; this is
    // for any other way in).
    if (!widget || starting) return;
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
    previewing = true;
    status.textContent = 'Making the preview. Drawing and checking a background takes a few seconds.';
    const answer = await request(API.coverPreview, { method: 'POST', json: coverPreviewRequest({ ...values, title, url: undefined }, widget.take(), max) });
    previewing = false;
    setBusy(tryButton, false);
    // A start tapped meanwhile keeps it locked until that start is settled.
    if (starting) tryButton.disabled = true;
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
      // Not while a tap is being settled: the status line then says what that tap's start does (an earlier batch shown
      // here may end meanwhile); the line of the tap's own batch is set once it is shown (showProgress).
      if (!starting) status.textContent = batchStatusText(batch);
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

  /**
   * The Progress view of a batch, reset as after a 202 (the frame and the line hidden, the batch followed), with `line`
   * in #ai-expires, above the batch line, and in the status line when given (items 3 and 5).
   */
  function showProgress(batch, line) {
    resultTitle.textContent = 'Progress';
    $('ai-frame').hidden = true;
    $('ai-image').removeAttribute('src');
    expires.textContent = line ?? '';
    expires.hidden = !line;
    resultError.hidden = true;
    result.hidden = false;
    follow(batch);
    if (line) status.textContent = line;
    resultTitle.focus();
  }

  /**
   * A batch a send or a look answered (startAnswer, batchLook): `found`, the batch of this tap's reference (item 3: a
   * send's replayed_by request_ref, or a look); `same`, an unfinished batch of the same covers, or the one the reference
   * was tied to (item 5: replayed_by same_covers, or a look's matched); else the batch a send created (item 4 when
   * `resent`), or one answered with a replayed_by this page does not know, shown with no line.
   */
  function showBatch(batch, { found = false, same = false, feed = null, resent = false } = {}) {
    // Item 5's words name what the posts came from: this tap's form, or the batch's own source after a reload.
    if (same) showProgress(batch, sameCoversLine(feed ?? batch.source === 'rss', cost));
    else if (found) showProgress(batch, BULK_FOUND);
    else {
      // Created by this tap (202), or answered with a batch the page cannot say more of: "Progress", with no line.
      showProgress(batch);
      // Item 4: a re-send created it. The status said "Checking whether the batch was created." or the empty one of item 2.
      if (resent) status.textContent = '';
    }
  }

  /** Item 6, with its sentence about the batch on this page while the Progress view shows one of an earlier tap. */
  const lost = () => batchLostProblem(cost, !result.hidden && resultTitle.textContent === 'Progress' && followed !== null);

  /** Item 1's note, with the time it names only in the look phase (`at`: the record's time) and while that is ahead. */
  function sayLooking(at) {
    const words = bulkLookingNote(at === undefined ? '' : stillRunningUntil(at));
    if (accountLine.textContent !== words) accountLine.textContent = words;
  }

  /** Item 1 begins: its words on the button, in the note (without a time during the re-sends) and in the status line. */
  function showLooking(at) {
    submit.textContent = BULK_LOOKING.label;
    sayLooking(at);
    if (status.textContent !== BULK_LOOKING.status) status.textContent = BULK_LOOKING.status;
  }

  /**
   * The look phase (item 1, after the re-sends, or at once on a page opened with a record): the batch of the record's
   * reference is looked for (batchLook) until the start cannot be running any more (lookUntil, paidRequestEnd of the
   * record's time), and shown (items 3 and 5); else the record goes and item 6 is thrown. `named`: a send got a 409
   * naming this reference (its start ran on the server), for the early stop; `feed`: whether this tap's posts came from
   * a feed address (null after a reload: the batch's own source says).
   */
  async function lookFor(record, { named = false, feed = null } = {}) {
    showLooking(record.at);
    const found = await lookUntil(record.at, batchLook(record.ref, named), { beforeLook: () => sayLooking(record.at) });
    pendingPaid.clear();
    if (!found?.batch) throw lost();
    showBatch(found.batch, { found: !found.matched, same: found.matched, feed });
  }

  /**
   * One tap's batch start, once its preset is saved: the body with a new request reference, sent and sent again
   * (START_SEND_WAITS_MS) while no answer settles the tap, each send waited for START_SEND_LIMIT_MS, then the look phase
   * when a send had an unclear answer. Before each send the record { tool: 'bulk', ref, at } (at: that send's time) is
   * written in this entry's history state, and it goes once the tap is settled. Resolves with a batch shown (items 3,
   * 4, 5, or the batch the first send created); throws the problem to show (items 2, 6, 7, 8).
   *   - An unclear answer (item 1) shows item 1's words, which then stay until the tap is settled, whatever later sends
   *     get (a later 409 naming another reference does not bring back "Starting…").
   *   - A 409 naming another reference (item 2) keeps "Starting…"; the status line is emptied at the first re-send. When
   *     every send got it, no send ran and none is on its way: the server's message under "That did not work." (S1).
   *   - A definite refusal (item 7) is final, unless an earlier send of the tap is still unanswered: one that had no
   *     answer within its limit, and may still be on its way to the server. Then the page stays in item 1.
   */
  async function startBatch(body, feed) {
    const ref = newRequestRef();
    const json = { ...body, request_ref: ref };
    let unclear = false;
    let unanswered = false;
    let named = false;
    let other = null;
    let record = null;
    const tapAt = Date.now();
    for (let index = 0; index < START_SEND_WAITS_MS.length; index += 1) {
      if (index > 0) {
        // Fixed times from the tap; a send whose time has passed while the one before it waited goes at once.
        await new Promise((resolve) => setTimeout(resolve, Math.max(0, tapAt + START_SEND_WAITS_MS[index] - Date.now())));
        // Item 2: the preset is not saved again, so the status line no longer says it is.
        if (index === 1 && !unclear) status.textContent = '';
      }
      record = { tool: BULK_TOOL, ref, at: Date.now() };
      pendingPaid.set(record);
      const answer = await sendStart(json);
      const said = startAnswer(answer, ref, index === 0);
      if (said.kind === 'batch') {
        pendingPaid.clear();
        showBatch(said.batch, { found: said.replayedBy === 'request_ref', same: said.replayedBy === 'same_covers', feed, resent: index > 0 });
        return;
      }
      if (said.kind === 'refused' && !unanswered) {
        pendingPaid.clear();
        throw said.problem;
      }
      if (said.kind === 'unknown') {
        pendingPaid.clear();
        throw lost();
      }
      if (said.kind === 'old') {
        pendingPaid.clear();
        throw OLD_SERVER_PROBLEM;
      }
      if (said.kind === 'other') {
        other = answer;
        continue;
      }
      // Unclear (item 1), or a refusal while an earlier send is still unanswered.
      if (answer.cut) unanswered = true;
      if (said.running) named = true;
      if (!unclear) {
        unclear = true;
        showLooking();
      }
    }
    if (!unclear) {
      pendingPaid.clear();
      throw problemOf(other);
    }
    await lookFor(record, { named, feed });
  }

  form.addEventListener('submit', async () => {
    // While a start runs, or the page looks for its batch: "Make the covers" is disabled, but a script
    // (form.requestSubmit) still sends the form, and a second start would be a second batch of the same posts (CHG-1).
    if (starting) return;
    errorBox.hidden = true;
    // At every tap: a line about the batch of the last request (items 3 and 5) never stays up into the next tap.
    expires.hidden = true;
    expires.textContent = '';
    if (!signedIn()) {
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
    tryButton.disabled = true;
    status.textContent = 'Saving the preset and starting the batch.';
    try {
      const presetId = await savePreset();
      const csv = rssUrl ? undefined : await csvFile.text();
      const siteName = form.elements.site_name.value.trim();
      await startBatch({ ...batchRequest(presetId, { rss_url: rssUrl, csv }), ...(siteName ? { site_name: siteName } : {}) }, Boolean(rssUrl));
    } catch (problem) {
      showProblem(errorBox, problem?.title ? problem : { title: 'That did not work.', message: 'Try again.' });
      status.textContent = problem?.title ?? 'That did not work.';
      const field = problem?.field && form.elements[problem.field];
      if (field?.focus) field.focus();
    } finally {
      settled();
    }
  });

  /** A tap (or a page opened with a record) is settled: the button and the note go back, and the preview is offered again. */
  function settled() {
    setBusy(submit, false);
    tryButton.disabled = !freePreviews || previewing;
    starting = false;
    accountNote();
  }

  /**
   * A batch start this history entry sent, whose record it holds (a reload, or Back or Forward to it): the page only
   * looks (lookFor), with "Make the covers" and "Preview the first title" locked until it is settled. No takeover of
   * another start (the owner's choice 7): a start this entry did not send is not looked for.
   */
  async function resumeLook(record) {
    starting = true;
    setBusy(submit, true, BULK_LOOKING.label);
    tryButton.disabled = true;
    try {
      await lookFor(record);
    } catch (problem) {
      showProblem(errorBox, problem?.title ? problem : { title: 'That did not work.', message: 'Try again.' });
      status.textContent = problem?.title ?? 'That did not work.';
    } finally {
      settled();
    }
  }

  // "Make the covers" is printed disabled (bulk-blog-covers.html): before this script handles the form, a tap or Enter
  // would send it natively, a GET to this page with the form's fields in its address. Enabled now that the handler
  // above sends it, or, on a page opened with the record of a start, once that start's batch has been looked for.
  if (pending) void resumeLook(pending);
  else submit.disabled = false;
}

const aiMain = typeof document === 'undefined' ? null : document.querySelector('main[data-ai-tool="bulk"]');
if (aiMain) start(aiMain);
