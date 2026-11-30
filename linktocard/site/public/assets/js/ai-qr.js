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
// sign-in when not.
//
// The page checks the link's form before it asks the server, so a typing mistake costs no preview;
// the server's checks decide. Text is only ever set as a value, an attribute or textContent.
import {
  API,
  URL_REASONS,
  aiCreditsLeft,
  formValues,
  freePreviewsOn,
  loadAiConfig,
  loadMe,
  localTime,
  paletteControl,
  problemOf,
  qrPreviewRequest,
  qrRequest,
  reportRequest,
  request,
  showFreePreviewsOff,
  showFreePreviewsOn,
  showProblem,
  signInHref,
  switchedOff,
  tabMemory,
  turnstileWidget,
} from './ai-tools.js';

const PAGE = '/tools/ai-qr-code-art';
const STATE_KEY = 'ltc-ai-qr';

const credits = (count) => `${count.toLocaleString('en-US')} ${count === 1 ? 'credit' : 'credits'}`;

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
  const urlInput = form.elements.url;
  const max = Number(form.dataset.maxPalette) || 3;
  const maxChars = urlInput.maxLength > 0 ? urlInput.maxLength : 512;
  const palette = paletteControl($('ai-palette'), max);
  form.addEventListener('submit', (event) => event.preventDefault());
  startReport();

  const [ai, me] = await Promise.all([loadAiConfig(), loadMe()]);
  if (!ai) {
    switchedOff(form);
    return;
  }
  main.dataset.aiReady = 'true';
  let account = me;
  const freePreviews = freePreviewsOn(ai);
  const widget = freePreviews ? turnstileWidget($('ai-widget'), ai.turnstile_site_key, { onerror: (problem) => showProblem(errorBox, problem) }) : null;
  if (!freePreviews) {
    showFreePreviewsOff(main);
    submit.textContent = account ? `Make the PNG and SVG (${credits(ai.credits_per_image)})` : 'Sign in to make the QR code';
  } else {
    showFreePreviewsOn(main);
  }
  let preview = null;

  const resumeHref = () => signInHref(`${PAGE}?resume=1`);

  function showImage(src, alt, side) {
    image.hidden = true;
    image.onload = () => {
      image.hidden = false;
    };
    image.onerror = () => showProblem(resultError, { title: 'The image could not be loaded.', message: 'Reload the page and try again.' });
    image.width = side;
    image.height = side;
    image.alt = alt;
    image.src = src;
  }

  function showCredits() {
    const line = $('ai-credits');
    line.replaceChildren();
    if (!account) {
      line.textContent = `The ${ai.qr.paid_side} × ${ai.qr.paid_side} PNG and the SVG need an account and cost ${credits(ai.credits_per_image)}.`;
      signin.href = resumeHref();
      signin.hidden = false;
      buy.hidden = true;
      return;
    }
    const left = aiCreditsLeft(account, ai);
    line.append(`The ${ai.qr.paid_side} × ${ai.qr.paid_side} PNG and the SVG cost ${credits(ai.credits_per_image)}. You have ${credits(left)} for AI images.`);
    if (account.user.plan === 'free' && ai.free_plan_allowance !== true) line.append(' On the Free plan, top-up images pay for them; the monthly images do not.');
    if (left < ai.credits_per_image) line.append(' ', Object.assign(document.createElement('a'), { href: '/pricing', textContent: 'See top-ups and plans' }));
    signin.hidden = true;
    buy.hidden = false;
    buy.textContent = `Get the PNG and SVG (${credits(ai.credits_per_image)})`;
    delete buy.dataset.label;
  }

  function verifiedLine(target, url, extra) {
    target.replaceChildren('Read back by our server: the code opens ', Object.assign(document.createElement('code'), { textContent: url }), `. ${extra}`);
  }

  function showPreview(focus) {
    resultError.hidden = true;
    resultTitle.textContent = 'Preview';
    showImage(preview.image_url, `Preview of a QR code for ${preview.encoded_url}`, preview.width ?? ai.qr.preview_side);
    verifiedLine($('ai-verified'), preview.encoded_url, `Free preview with a corner mark, kept until ${localTime(preview.expires_at)}.`);
    $('ai-next').hidden = false;
    $('ai-final').hidden = true;
    showCredits();
    result.hidden = false;
    if (focus) resultTitle.focus();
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
      if (account) await makeCode(submit);
      else location.assign(resumeHref());
      return;
    }
    if (!widget.hasToken()) {
      showProblem(errorBox, { title: 'Complete the check that you are a person first.', message: 'It is just above the button.' });
      widget.focus();
      return;
    }
    setBusy(submit, true, 'Making the preview…');
    status.textContent = 'Making the preview. Checking the link, drawing the picture and reading the code back takes a few seconds.';
    const answer = await request(API.qrPreview, { method: 'POST', json: qrPreviewRequest(values, widget.take(), max) });
    setBusy(submit, false);
    if (!answer.ok) {
      const problem = problemOf(answer);
      showProblem(errorBox, problem);
      status.textContent = `${problem.title} ${problem.message}`;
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

  /** The paid PNG and SVG: from the preview's background, or a new one without a preview (one credit either way). */
  async function makeCode(control) {
    resultError.hidden = true;
    // Without a preview on screen, problems show under the form.
    const problemBox = result.hidden ? errorBox : resultError;
    setBusy(control, true, 'Making the code…');
    status.textContent = 'Making the full-size code.';
    const values = { ...formValues(form), url: preview?.values.url ?? urlInput.value, background_id: preview?.background_id };
    const answer = await request(API.qr, { method: 'POST', json: qrRequest(values, max) });
    setBusy(control, false);
    if (answer.status === 401) {
      account = null;
      showCredits();
      showProblem(problemBox, { title: 'You are signed out.', message: 'Sign in again to get the PNG and SVG.', action: { text: 'Sign in', href: resumeHref() } });
      return;
    }
    if (!answer.ok) {
      const problem = problemOf(answer);
      showProblem(problemBox, problem);
      status.textContent = problem.title;
      if (problem.code === 'url_refused' || problem.field === 'url') {
        urlInput.setAttribute('aria-invalid', 'true');
        urlInput.focus();
      }
      return;
    }
    const code = answer.body;
    if (code.usage) account = { ...account, usage: code.usage };
    tabMemory.remove(STATE_KEY);
    resultTitle.textContent = 'Your QR code';
    showImage(code.png_url, `QR code for ${code.encoded_url}`, code.width);
    verifiedLine($('ai-verified'), code.encoded_url, `${code.width} × ${code.height} PNG, kept until you delete it in the dashboard.${account?.user?.plan === 'free' ? ' On the Free plan it carries the corner mark.' : ''}`);
    $('ai-png').href = code.png_url;
    $('ai-svg').href = code.svg_url;
    $('ai-next').hidden = true;
    $('ai-final').hidden = false;
    errorBox.hidden = true;
    result.hidden = false;
    status.textContent = 'The QR code is ready.';
    resultTitle.focus();
  }

  buy.addEventListener('click', () => makeCode(buy));

  $('ai-again').addEventListener('click', () => {
    result.hidden = true;
    preview = null;
    tabMemory.remove(STATE_KEY);
    submit.focus();
  });
}

const aiMain = typeof document === 'undefined' ? null : document.querySelector('main[data-ai-tool="qr"]');
if (aiMain) start(aiMain);
