// /tools/word-to-pdf, /tools/excel-to-pdf and /tools/powerpoint-to-pdf: one file sent to POST /api/office/convert
// with the session (src/routes/office.ts), its PDF offered for download. The page's form says which type it takes
// (data-type) and the size limit (data-max-bytes, OFFICE.maxInputBytes). Nothing is kept by the page or the server.
//
// What the page may say about a charge: the server takes the credit right before it answers 200 with the PDF, and
// keeps no copy of it. So "Nothing was charged" is said only by the server's own error answers; a PDF whose download
// breaks after the 200 was charged; and a send that fails before any answer may or may not have been.

const TYPES = {
  docx: { label: 'Word (.docx)', article: 'a', page: 'Word to PDF', href: '/tools/word-to-pdf' },
  xlsx: { label: 'Excel (.xlsx)', article: 'an', page: 'Excel to PDF', href: '/tools/excel-to-pdf' },
  pptx: { label: 'PowerPoint (.pptx)', article: 'a', page: 'PowerPoint to PDF', href: '/tools/powerpoint-to-pdf' },
};

/** "2.4 MB" / "830 KB". */
export function formatSize(bytes) {
  if (bytes >= 1024 * 1024) return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** The office type a file's name ends in (docx, xlsx or pptx), or null. */
export function officeTypeOf(name) {
  const match = /\.([a-z]+)$/.exec(String(name || '').toLowerCase());
  return match && Object.prototype.hasOwnProperty.call(TYPES, match[1]) ? match[1] : null;
}

/** The tool page for a file of another office type than this page's, as { name, href }; else null. */
export function otherPage(file, type) {
  const other = file ? officeTypeOf(file.name) : null;
  return other && other !== type ? { name: TYPES[other].page, href: TYPES[other].href } : null;
}

/** Why the page will not send this file, or null when it can. */
export function fileProblem(file, type, maxBytes) {
  if (!file) return 'Choose a file first.';
  const other = officeTypeOf(file.name);
  if (other !== type) {
    if (other) return `This page converts ${TYPES[type].label} files. This is ${TYPES[other].article} ${TYPES[other].label} file: convert it on the ${TYPES[other].page} page.`;
    return `This page converts ${TYPES[type].label} files. Choose a .${type} file.`;
  }
  if (file.size === 0) return 'The file is empty.';
  if (file.size > maxBytes) return `The file is larger than ${formatSize(maxBytes)}. Files up to ${formatSize(maxBytes)} can be converted.`;
  return null;
}

const creditText = (credits) => (credits === 1 ? '1 credit' : `${credits} credits`);

/** What to show for an error answer of the API (its JSON body, when it had one). */
export function errorMessage(status, body, credits) {
  if (status === 401) return `Sign in to convert files. Each file uses ${creditText(credits)} from your plan's monthly images or a top-up.`;
  const message = body && body.error && typeof body.error.message === 'string' ? body.error.message : '';
  if (message) return message;
  if (status === 413) return 'The file is too large.';
  // No message of ours: the page cannot tell what happened on the server, so it says nothing about a charge.
  return `No PDF came back (error ${status}). Try again in a minute.`;
}

/** A send that failed before any answer arrived: the server may have made and charged the PDF, or not. */
export function sendFailedMessage(credits) {
  return `The file could not be sent, or the answer did not arrive. Check your connection. If the PDF was made before the connection broke, it used ${creditText(credits)}.`;
}

/** The answer was 200, so the credit was taken, but its PDF did not download whole; the server keeps no copy. */
export function downloadFailedMessage(credits) {
  return (
    `Your PDF was made and ${credits === 1 ? '1 credit was' : `${credits} credits were`} used, but the download did not finish. ` +
    `The PDF is not stored, so it cannot be downloaded again; converting the file again uses ${credits === 1 ? 'another credit' : `${credits} more credits`}.`
  );
}

/** The PDF's name from the answer's Content-Disposition, else from the file's own name. */
export function pdfName(disposition, fileName) {
  const match = /filename="([^"]+)"/.exec(disposition || '');
  if (match) return match[1];
  const base = String(fileName || 'document').replace(/\.[^.]+$/, '');
  return `${base || 'document'}.pdf`;
}

export function setup() {
  const form = document.getElementById('office-form');
  if (!form) return;
  const type = form.getAttribute('data-type');
  const maxBytes = Number(form.getAttribute('data-max-bytes'));
  const credits = Number(form.getAttribute('data-credits'));
  const input = document.getElementById('office-file');
  const chosen = document.getElementById('office-chosen');
  const submit = document.getElementById('office-submit');
  const wait = document.getElementById('office-wait');
  const errorBox = document.getElementById('office-error');
  const result = document.getElementById('office-result');
  const resultText = document.getElementById('office-result-text');
  const download = document.getElementById('office-download');
  const status = document.getElementById('office-status');
  let url = null;

  /** Shows `text`; when `link` names a page in it, that name is a link to the page. */
  function showError(text, link) {
    errorBox.textContent = text;
    const at = link ? text.indexOf(link.name) : -1;
    if (at >= 0) {
      const anchor = document.createElement('a');
      anchor.href = link.href;
      anchor.textContent = link.name;
      errorBox.textContent = '';
      errorBox.append(text.slice(0, at), anchor, text.slice(at + link.name.length));
    }
    errorBox.hidden = false;
    errorBox.focus();
  }

  function fail(text) {
    showError(text, null);
    status.textContent = '';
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
    if (file && problem) showError(problem, otherPage(file, type));
  });

  async function convert(file) {
    let response;
    try {
      response = await fetch(`/api/office/convert?type=${type}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/octet-stream', 'x-file-type': type, 'x-file-name': encodeURIComponent(file.name) },
        body: file,
      });
    } catch (error) {
      fail(sendFailedMessage(credits));
      return;
    }
    if (!response.ok) {
      let body = null;
      try {
        body = await response.json();
      } catch (error) {
        body = null;
      }
      fail(errorMessage(response.status, body, credits));
      return;
    }
    // From here on the credit is taken: the server charges right before it answers 200 with the PDF.
    let blob;
    try {
      blob = await response.blob();
    } catch (error) {
      fail(downloadFailedMessage(credits));
      return;
    }
    const pages = response.headers.get('x-ltc-pages');
    const left = response.headers.get('x-ltc-credits-left');
    url = URL.createObjectURL(blob);
    download.href = url;
    download.download = pdfName(response.headers.get('content-disposition'), file.name);
    resultText.textContent =
      `Your PDF is ready${pages ? `: ${pages} ${pages === '1' ? 'page' : 'pages'}` : ''}. ${creditText(credits)} used` + (left !== null ? `, ${left} left.` : '.');
    result.hidden = false;
    status.textContent = 'Your PDF is ready.';
    download.focus();
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    reset();
    const file = current();
    const problem = fileProblem(file, type, maxBytes);
    if (problem) {
      showError(problem, otherPage(file, type));
      return;
    }
    submit.disabled = true;
    input.disabled = true;
    submit.textContent = 'Converting…';
    if (wait) wait.hidden = false;
    status.textContent = wait ? `Converting… ${wait.textContent}` : 'Converting…';
    try {
      await convert(file);
    } finally {
      if (wait) wait.hidden = true;
      input.disabled = false;
      submit.textContent = 'Convert to PDF';
      submit.disabled = fileProblem(current(), type, maxBytes) !== null;
    }
  });
}

if (typeof document !== 'undefined') setup();
