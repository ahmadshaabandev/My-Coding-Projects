// /tools/word-to-pdf, /tools/excel-to-pdf and /tools/powerpoint-to-pdf: one file sent to POST /api/office/convert
// with the session (src/routes/office.ts), its PDF offered for download. The page's form says which type it takes
// (data-type) and the size limit (data-max-bytes, OFFICE.maxInputBytes). Nothing is kept by the page or the server.

const TYPES = {
  docx: 'Word (.docx)',
  xlsx: 'Excel (.xlsx)',
  pptx: 'PowerPoint (.pptx)',
};

/** "2.4 MB" / "830 KB". */
export function formatSize(bytes) {
  if (bytes >= 1024 * 1024) return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Why the page will not send this file, or null when it can. */
export function fileProblem(file, type, maxBytes) {
  if (!file) return 'Choose a file first.';
  const name = String(file.name || '').toLowerCase();
  if (!name.endsWith(`.${type}`)) return `This page converts ${TYPES[type]} files. Choose a .${type} file.`;
  if (file.size === 0) return 'The file is empty.';
  if (file.size > maxBytes) return `The file is ${formatSize(file.size)}; files up to ${formatSize(maxBytes)} can be converted.`;
  return null;
}

/** What to show for an error answer of the API (its JSON body, when it had one). */
export function errorMessage(status, body, credits) {
  if (status === 401) return `Sign in to convert files. Each file uses ${credits === 1 ? '1 credit' : `${credits} credits`} of your plan.`;
  const message = body && body.error && typeof body.error.message === 'string' ? body.error.message : '';
  if (message) return message;
  if (status === 413) return 'The file is too large.';
  return 'The conversion failed. Nothing was charged; try again in a minute.';
}

/** The PDF's name from the answer's Content-Disposition, else from the file's own name. */
export function pdfName(disposition, fileName) {
  const match = /filename="([^"]+)"/.exec(disposition || '');
  if (match) return match[1];
  const base = String(fileName || 'document').replace(/\.[^.]+$/, '');
  return `${base || 'document'}.pdf`;
}

function setup() {
  const form = document.getElementById('office-form');
  if (!form) return;
  const type = form.getAttribute('data-type');
  const maxBytes = Number(form.getAttribute('data-max-bytes'));
  const credits = Number(form.getAttribute('data-credits'));
  const input = document.getElementById('office-file');
  const chosen = document.getElementById('office-chosen');
  const submit = document.getElementById('office-submit');
  const errorBox = document.getElementById('office-error');
  const result = document.getElementById('office-result');
  const resultText = document.getElementById('office-result-text');
  const download = document.getElementById('office-download');
  const status = document.getElementById('office-status');
  let url = null;

  function showError(text) {
    errorBox.textContent = text;
    errorBox.hidden = false;
    errorBox.focus();
  }

  function reset() {
    errorBox.hidden = true;
    result.hidden = true;
    if (url) URL.revokeObjectURL(url);
    url = null;
  }

  function current() {
    return input.files && input.files.length > 0 ? input.files[0] : null;
  }

  input.addEventListener('change', () => {
    reset();
    const file = current();
    chosen.textContent = file ? `${file.name}, ${formatSize(file.size)}` : 'No file chosen.';
    const problem = fileProblem(file, type, maxBytes);
    submit.disabled = problem !== null;
    if (file && problem) showError(problem);
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    reset();
    const file = current();
    const problem = fileProblem(file, type, maxBytes);
    if (problem) {
      showError(problem);
      return;
    }
    submit.disabled = true;
    input.disabled = true;
    status.textContent = 'Converting…';
    submit.textContent = 'Converting…';
    try {
      const response = await fetch(`/api/office/convert?type=${type}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/octet-stream', 'x-file-type': type, 'x-file-name': encodeURIComponent(file.name) },
        body: file,
      });
      if (!response.ok) {
        let body = null;
        try {
          body = await response.json();
        } catch (error) {
          body = null;
        }
        showError(errorMessage(response.status, body, credits));
        status.textContent = '';
        return;
      }
      const blob = await response.blob();
      const pages = response.headers.get('x-ltc-pages');
      const left = response.headers.get('x-ltc-credits-left');
      url = URL.createObjectURL(blob);
      download.href = url;
      download.download = pdfName(response.headers.get('content-disposition'), file.name);
      resultText.textContent =
        `Your PDF is ready${pages ? `: ${pages} ${pages === '1' ? 'page' : 'pages'}` : ''}. ${credits === 1 ? '1 credit' : `${credits} credits`} used` +
        (left !== null ? `, ${left} left.` : '.');
      result.hidden = false;
      status.textContent = 'Your PDF is ready.';
      download.focus();
    } catch (error) {
      showError('The file could not be sent. Check your connection and try again. Nothing was charged.');
      status.textContent = '';
    } finally {
      input.disabled = false;
      submit.textContent = 'Convert to PDF';
      submit.disabled = fileProblem(current(), type, maxBytes) !== null;
    }
  });
}

if (typeof document !== 'undefined') setup();
