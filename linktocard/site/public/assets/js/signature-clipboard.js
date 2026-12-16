// /tools/email-signature-generator: copying the signature (as it looks, as HTML, as plain text) and downloading it
// as a file. Build spec 7.5 (reports/email-signature-tool/spec.md).
//
// "Copy the signature" must put our exact string on the clipboard. The first way is a `copy` event of our own: a
// listener sets the HTML and the text flavours itself and the browser's own copy is cancelled, so the browser adds
// nothing (measured in Chromium: the string read back is exactly ours). Only when that does not run is the
// asynchronous Clipboard API used, which some browsers sanitise (the page then says so, W-A5). Both must be called
// inside the click handler of a button: browsers allow copying only during a user gesture.
//
// Nothing here sends anything anywhere: the clipboard and a file the visitor saves are the only ways out.
// `env` is the browser by default; the tests pass a fake.

function browserEnv() {
  const g = globalThis;
  return { document: g.document, window: g.window, navigator: g.navigator, URL: g.URL, Blob: g.Blob, ClipboardItem: g.ClipboardItem };
}

/**
 * Selects the one word of #sig-copy-anchor (browsers that copy only with a selection need one; Chromium does not) and
 * returns a function that puts the visitor's own selection back. Does nothing where the page has no anchor.
 */
function selectAnchor(env) {
  const doc = env.document;
  const anchor = doc && typeof doc.getElementById === 'function' ? doc.getElementById('sig-copy-anchor') : null;
  const selection = anchor && env.window && typeof env.window.getSelection === 'function' ? env.window.getSelection() : null;
  if (!selection || typeof doc.createRange !== 'function') return () => undefined;
  const saved = [];
  for (let i = 0; i < (selection.rangeCount || 0); i += 1) saved.push(selection.getRangeAt(i));
  const range = doc.createRange();
  range.selectNodeContents(anchor);
  selection.removeAllRanges();
  selection.addRange(range);
  return () => {
    selection.removeAllRanges();
    for (const item of saved) selection.addRange(item);
  };
}

/**
 * Runs document.execCommand('copy') with a `copy` listener that writes `flavours` ({ type: text }) itself. True when
 * the command returned true and the listener ran. The listener is removed in every case, so a later copy by hand is
 * never taken over.
 */
function copyByEvent(flavours, env) {
  const doc = env.document;
  if (!doc || typeof doc.addEventListener !== 'function' || typeof doc.execCommand !== 'function') return false;
  let ran = false;
  const listener = (event) => {
    if (!event || !event.clipboardData) return;
    for (const type of Object.keys(flavours)) event.clipboardData.setData(type, flavours[type]);
    event.preventDefault();
    ran = true;
  };
  let returned = false;
  try {
    doc.addEventListener('copy', listener);
    const restore = selectAnchor(env);
    try {
      returned = Boolean(doc.execCommand('copy'));
    } finally {
      restore();
    }
  } catch {
    returned = false;
  } finally {
    if (typeof doc.removeEventListener === 'function') doc.removeEventListener('copy', listener);
  }
  return returned && ran;
}

const clipboardOf = (env) => (env.navigator && env.navigator.clipboard ? env.navigator.clipboard : null);

/**
 * Copies the signature as it looks: { html, text } as the two flavours. -> 'event' (our exact strings), 'item' (the
 * Clipboard API was used; the browser may add to the HTML) or 'failed' (the page then selects the HTML for Ctrl+C).
 */
export async function copyRich({ html, text }, env = browserEnv()) {
  if (copyByEvent({ 'text/html': String(html), 'text/plain': String(text) }, env)) return 'event';
  const clipboard = clipboardOf(env);
  if (clipboard && typeof clipboard.write === 'function' && typeof env.ClipboardItem === 'function' && typeof env.Blob === 'function') {
    try {
      const item = new env.ClipboardItem({
        'text/html': new env.Blob([String(html)], { type: 'text/html' }),
        'text/plain': new env.Blob([String(text)], { type: 'text/plain' }),
      });
      await clipboard.write([item]);
      return 'item';
    } catch {
      return 'failed';
    }
  }
  return 'failed';
}

/** Copies plain text (the HTML source, or the plain-text version). -> 'event', 'api' or 'failed'. */
export async function copyPlain(text, env = browserEnv()) {
  if (copyByEvent({ 'text/plain': String(text) }, env)) return 'event';
  const clipboard = clipboardOf(env);
  if (clipboard && typeof clipboard.writeText === 'function') {
    try {
      await clipboard.writeText(String(text));
      return 'api';
    } catch {
      return 'failed';
    }
  }
  return 'failed';
}

/** Hands the visitor a file to save: `content` (a string or a Uint8Array) of MIME type `type`, named `filename`. */
export function download(content, type, filename, env = browserEnv()) {
  const doc = env.document;
  const url = env.URL.createObjectURL(new env.Blob([content], { type }));
  const link = doc.createElement('a');
  link.href = url;
  link.download = filename;
  link.hidden = true;
  const parent = doc.body || doc.documentElement;
  if (parent) parent.append(link);
  link.click();
  link.remove();
  // The browser has read the file once the click returns; the address is released a moment later.
  setTimeout(() => env.URL.revokeObjectURL(url), 1000);
}
