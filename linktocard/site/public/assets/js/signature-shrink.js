// /tools/email-signature-generator: the pipeline of "Shrink a signature you have": read and clean the signature
// once (analyse), then run the optional steps the visitor ticked, each kept only when the look check finds no
// difference from the cleaned copy (shrink).
//
// Build spec 5.1, 5.5, 5.6 and 7.3 (reports/email-signature-tool/spec.md). The HTML engine is the bundle
// vendor/signature-html.js (lane 2a), loaded with import() on the first use of SHRINK and passed in as `deps.engine`;
// this module reaches it only by the names of 7.3. Limits come from `deps.limits` (the SIGNATURE object of
// src/config.ts). The rendered layer of the look check (`deps.renderSnapshot`, signature-look.js) and the picture
// step (`deps.optimiseImage`, signature-images.js) are passed in too: in Node tests they are null, and only the pure
// layer of the look check runs.
//
// Codes, not sentences: the page turns `error`, `reason`, the diffs and the picture notes into its own wording.
// Neither function ever throws: a failure is { ok: false, error }.

import { compare } from './signature-look.js';
import { bytesToDataUri, dataUriToBytes, sniffImage } from './signature-images.js';
import { CONTACT_GLYPHS, ourPicture } from './signature-core.js';

/** The HTML engine, relative to this module. */
export const HTML_ENGINE_URL = './vendor/signature-html.js';

let enginePromise = null;
/** The HTML engine (one import, cached); a failed load is tried again on the next call. */
export function loadEngine() {
  enginePromise ??= import(HTML_ENGINE_URL).catch((error) => {
    enginePromise = null;
    throw error;
  });
  return enginePromise;
}

/* ------------------------------------------------------------------ helpers */

const utf8Bytes = (text) => new TextEncoder().encode(text).length;

/** The file extension written for a picture type (only PNG and JPEG are ever written; the others keep theirs). */
const EXTENSIONS = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/bmp': 'bmp', 'image/webp': 'webp' };

const SAME_TYPE = { 'image/png': /^png$/i, 'image/jpeg': /^(jpg|jpeg|jpe|jfif)$/i, 'image/gif': /^gif$/i, 'image/bmp': /^bmp$/i, 'image/webp': /^webp$/i };

/**
 * The name of a picture's file: the chosen file's own name when its extension already says the type, so that a copy
 * of "logo.jpeg" or "IMAGE.PNG" takes the old file's place under the name the HTML uses (5.1); else the stem with the
 * extension of the type.
 */
function fileNameOf(stem, chosenName, mime) {
  const last = chosenName == null ? '' : String(chosenName).split(/[\\/]/).pop() || '';
  const dot = last.lastIndexOf('.');
  if (dot > 0 && SAME_TYPE[mime] && SAME_TYPE[mime].test(last.slice(dot + 1))) return last;
  return `${stem}.${EXTENSIONS[mime] || 'png'}`;
}

/** "image001.PNG" -> "image001"; a path keeps only its last part. */
function baseName(name) {
  const last = String(name == null ? '' : name).split(/[\\/]/).pop() || '';
  const dot = last.lastIndexOf('.');
  return dot > 0 ? last.slice(0, dot) : last;
}

/** The bytes of a file the visitor chose, or null. */
function fileBytes(files, index) {
  const file = files && files[index];
  return file && file.bytes instanceof Uint8Array && file.bytes.length > 0 ? file : null;
}

/**
 * The data: pictures the preview shows as the grey placeholder (5.2): bytes that do not sniff as PNG, JPEG, GIF or BMP,
 * or a header that declares more than maxImagePixels. Positions in SigModel.images.
 */
function placeholdersOf(images, limits) {
  const list = [];
  images.forEach((image, index) => {
    if (image.kind !== 'data') return;
    const decoded = dataUriToBytes(image.src);
    const sniffed = decoded ? sniffImage(decoded.bytes) : null;
    const drawable = sniffed && sniffed.mime !== 'image/webp' && sniffed.width * sniffed.height <= limits.maxImagePixels;
    if (!drawable) list.push(index);
  });
  return list;
}

/**
 * Fills bytes, pixelWidth, pixelHeight and frames of each picture in `model` (7.3): a data: picture from its own
 * bytes, another picture from the file the visitor chose for it (`files`, by position in model.images).
 */
function fillPictures(model, files) {
  model.images.forEach((image, index) => {
    let bytes = null;
    if (image.kind === 'data') {
      const decoded = dataUriToBytes(image.src);
      bytes = decoded ? decoded.bytes : null;
    } else {
      const file = fileBytes(files, index);
      bytes = file ? file.bytes : null;
    }
    if (!bytes) return;
    const sniffed = sniffImage(bytes);
    image.bytes = bytes.length;
    image.pixelWidth = sniffed ? sniffed.width : null;
    image.pixelHeight = sniffed ? sniffed.height : null;
    image.frames = sniffed ? sniffed.frames : null;
  });
  return model;
}

/**
 * Our own icon, logo and flag pictures in `model` (spec-round2.md 1.15), recognised by host (`iconHosts`: the page's
 * host and linktocard.com) and path: each gets `ours` ('icon' or 'flag'), the exact bytes of its file and its pixel size
 * (the files are twice the size they are shown at), so that the meter measures them. Nothing else changes.
 */
function fillOurs(model, iconHosts) {
  const hosts = Array.isArray(iconHosts) ? iconHosts : [];
  if (hosts.length === 0) return model;
  for (const image of model.images) {
    if (image.kind !== 'remote') continue;
    const found = ourPicture(image.src, hosts);
    if (!found) continue;
    image.ours = found.type;
    image.bytes = found.bytes;
    image.pixelWidth = 2 * (found.type === 'icon' ? found.px : found.width);
    image.pixelHeight = 2 * (found.type === 'icon' ? found.px : (found.width * 3) / 4);
    image.frames = 1;
  }
  return model;
}

/** The glyphs of our contact icons whose alt text BUILD's plain text writes as a word ("Phone: ..."); the company's is not. */
const WORD_GLYPHS = new Set(Object.keys(CONTACT_GLYPHS).filter((line) => line !== 'company').map((line) => CONTACT_GLYPHS[line]));

/**
 * The plain text of a tree for "Copy plain text", the text/plain part of "Copy the signature" and the meter: the
 * bundle's linkedTextOf (the text with each link's address, as BUILD writes it, spec-round2.md 1.12) without the lines
 * that held nothing else. Our contact icons (recognised on `iconHosts`) give their word before the text, as BUILD does.
 */
export function plainTextOf(engine, tree, iconHosts) {
  const hosts = Array.isArray(iconHosts) ? iconHosts : [];
  const wordPicture = (src) => {
    const found = hosts.length > 0 ? ourPicture(src, hosts) : null;
    return Boolean(found) && found.type === 'icon' && WORD_GLYPHS.has(found.glyph);
  };
  return engine
    .linkedTextOf(tree, { wordPicture })
    .split('\n')
    .map((line) => line.replace(/\uFFFC/g, '').replace(/ +/g, ' ').replace(/^ | $/g, ''))
    .filter((line) => line !== '')
    .join('\n');
}

/** True when the cleaned tree holds an element or a visible character (5.1: W-S7 otherwise). */
function hasContent(engine, tree) {
  const anyElement = (nodes) => nodes.some((node) => node.t === 'el');
  return anyElement(tree) || engine.textOf(tree).trim() !== '';
}

/* ------------------------------------------------------------------ analyse */

/**
 * Reads and cleans a signature (5.1 to 5.3). deps: { engine, limits, pictureMarker, files, iconHosts }. Never throws.
 * -> { ok: false, error: 'too-large' | 'too-complex' | 'empty' | 'failed' }
 *  | { ok: true, input: { chars, bytes }, sanitized, model, weights, hiddenBytes, baselineHtml, baselinePreview,
 *      baselineText, placeholderImages, iconHosts }
 * model.images[i].bytes, pixelWidth, pixelHeight and frames are filled here (our own icons and flags from their known
 * files, with `ours`). hiddenBytes is the 'office' row of weights.
 * placeholderImages: the data: pictures the previews show as the grey placeholder (shrink uses the same list).
 */
export async function analyse(html, deps) {
  try {
    const { engine, limits } = deps;
    const source = typeof html === 'string' ? html : String(html == null ? '' : html);
    const input = { chars: source.length, bytes: utf8Bytes(source) };
    if (input.bytes > limits.maxInputBytes) return { ok: false, error: 'too-large' };
    let sanitized;
    try {
      sanitized = engine.sanitize(source, limits, deps.pictureMarker ? { pictureMarker: deps.pictureMarker } : {});
    } catch (error) {
      return { ok: false, error: error && error.code === 'too-complex' ? 'too-complex' : 'failed' };
    }
    if (!hasContent(engine, sanitized.tree)) return { ok: false, error: 'empty' };
    const iconHosts = Array.isArray(deps.iconHosts) ? deps.iconHosts : [];
    const model = fillOurs(fillPictures(engine.inspect(sanitized, limits), deps.files), iconHosts);
    const weights = engine.weigh(source, limits);
    const office = weights.find((row) => row.id === 'office');
    const placeholderImages = placeholdersOf(model.images, limits);
    return {
      ok: true,
      input,
      sanitized,
      model,
      weights,
      hiddenBytes: office ? office.bytes : 0,
      baselineHtml: engine.serialize(sanitized),
      baselinePreview: engine.serialize(sanitized, { preview: true, placeholderImages }),
      baselineText: plainTextOf(engine, sanitized.tree, iconHosts),
      placeholderImages,
      iconHosts,
    };
  } catch {
    return { ok: false, error: 'failed' };
  }
}

/* ------------------------------------------------------------------ the look check */

/** The first place two texts differ, with a few characters around it on each side (as compare() of signature-look.js). */
function textDiff(a, b) {
  let at = 0;
  while (at < a.length && a[at] === b[at]) at += 1;
  return { kind: 'text', at, before: a.slice(Math.max(0, at - 12), at + 12), after: b.slice(Math.max(0, at - 12), at + 12) };
}

/**
 * Layer 1 (pure, the bundle's sameContent) as Diff entries: { kind: 'text', at, before, after } like layer 2, and
 * { kind: 'links' | 'images', detail } for the link addresses and the picture references.
 */
function contentDiffs(engine, baseline, candidate) {
  return engine.sameContent(baseline, candidate).map((diff) => (diff.kind === 'text' ? textDiff(engine.textOf(baseline.tree), engine.textOf(candidate.tree)) : { kind: diff.kind, detail: diff.detail }));
}

/** A promise that rejects after `ms`, so a frame that never answers cannot hold the pipeline (5.5: lookTimeoutMs). */
function withTimeout(promise, ms) {
  let timer = 0;
  const timeout = new Promise((resolve, reject) => {
    timer = setTimeout(() => {
      const error = new Error('signature look check: no answer in time');
      error.code = 'look-timeout';
      reject(error);
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/* ------------------------------------------------------------------ the picture step */

/**
 * The bytes of picture `index` when the page has them (a data: picture: its own; another: the file the visitor chose
 * for it), with its pictures-list entry as it is before any step. null when the page does not have its bytes.
 */
function pictureOf(image, index, files) {
  const isData = image.kind === 'data';
  const decoded = isData ? dataUriToBytes(image.src) : null;
  const chosen = isData ? null : fileBytes(files, index);
  const bytes = decoded ? decoded.bytes : chosen ? chosen.bytes : null;
  if (!bytes) return null;
  const sniffed = sniffImage(bytes);
  const mime = sniffed ? sniffed.mime : decoded ? decoded.mime : null;
  // 5.1: a chosen file's copy is named after the chosen file, with the extension of its type.
  const stem = isData ? `signature-picture-${index + 1}` : baseName(chosen.name) || `picture-${index + 1}`;
  const chosenName = isData ? null : chosen.name;
  const entry = { imageIndex: index, name: fileNameOf(stem, chosenName, mime), mime, before: bytes.length, after: bytes.length, bytes: null, replaced: false, notes: [] };
  return { bytes, stem, chosenName, entry };
}

/** Each picture whose bytes the page has, as it is (the list when the images step does not run or is thrown away). */
function listPictures(model, files) {
  const list = [];
  model.images.forEach((image, index) => {
    const found = pictureOf(image, index, files);
    if (found) list.push(found.entry);
  });
  return list;
}

/**
 * 5.5 `images`: the displayed size of picture `index`. A data: picture: its box in the baseline snapshot when there is
 * one and the previews do not draw it as the placeholder; otherwise (and for every other picture) its integer pixel width and height attributes, when the inline style
 * does not give other values. null: not known, so the picture is saved again at its own size (W-S69).
 */
function displayedSize(image, index, baselineSnapshot, placeholders) {
  // A picture the previews draw as the grey placeholder has the placeholder's box there, not its own.
  if (image.kind === 'data' && placeholders.indexOf(index) === -1 && baselineSnapshot && Array.isArray(baselineSnapshot.images) && baselineSnapshot.images[index]) {
    const box = baselineSnapshot.images[index];
    if (box[2] >= 1 && box[3] >= 1) return { width: box[2], height: box[3] };
  }
  const width = image.widthAttr;
  const height = image.heightAttr;
  if (width === null || height === null || width < 1 || height < 1) return null;
  if (image.styleWidth !== null && image.styleWidth !== width) return null;
  if (image.styleHeight !== null && image.styleHeight !== height) return null;
  return { width, height };
}

/**
 * Runs optimiseImage on each picture whose bytes the page has (5.4, 5.5 `images`). Scale 2 for a picture on a website,
 * else choices.scale; keepMime for every picture that is not data: (it goes back under its old name or address). A
 * smaller data: picture is written back into the tree (replaceImage, the type inside the URI follows the new file);
 * any other smaller picture becomes a download. A picture whose new file is not smaller, an animation and a type that
 * is not written again are left as they are; a refusal of optimiseImage too, with its code among the notes.
 * -> { pictures, tree, tried } where tried counts the pictures for which a new file was made.
 */
async function pictureStep(tree, model, choices, deps, baselineSnapshot, placeholders) {
  const { engine, limits } = deps;
  const pictures = [];
  let result = tree;
  let tried = 0;
  for (let index = 0; index < model.images.length; index += 1) {
    const image = model.images[index];
    const found = pictureOf(image, index, choices.files);
    if (!found) continue;
    const { bytes, stem, chosenName, entry } = found;
    pictures.push(entry);
    const size = displayedSize(image, index, baselineSnapshot, placeholders);
    if (!size) entry.notes.push('own-size');
    const options = {
      displayWidth: size ? size.width : null,
      displayHeight: size ? size.height : null,
      scale: image.kind === 'remote' ? 2 : choices.scale === 1 ? 1 : 2,
      fewColours: Boolean(choices.fewColours),
      flatten: Boolean(choices.flatten),
      firstFrameOnly: false,
      keepMime: image.kind !== 'data',
    };
    let made;
    try {
      made = await deps.optimiseImage(bytes, options, limits);
    } catch (error) {
      entry.notes.push(error && typeof error.code === 'string' ? error.code : 'encode-failed');
      continue;
    }
    const notes = Array.isArray(made && made.notes) ? made.notes : [];
    for (const note of notes) if (!entry.notes.includes(note)) entry.notes.push(note);
    if (notes.includes('animated-kept') || notes.includes('type-kept')) continue;
    tried += 1;
    if (!(made.bytes instanceof Uint8Array) || made.bytes.length >= bytes.length) continue;
    const mime = made.mime === 'image/jpeg' ? 'image/jpeg' : 'image/png';
    if (image.kind === 'data') {
      result = engine.replaceImage(result, index, { src: bytesToDataUri(made.bytes, mime) });
      entry.replaced = true;
    } else {
      entry.bytes = made.bytes;
    }
    entry.name = fileNameOf(stem, chosenName, mime);
    entry.mime = mime;
    entry.after = made.bytes.length;
  }
  return { pictures, tree: result, tried };
}

/** The pictures list with every data: replacement taken back: the step's HTML was thrown away. */
function undoReplacements(pictures, model) {
  return pictures.map((picture) => {
    if (!picture.replaced) return picture;
    const found = pictureOf(model.images[picture.imageIndex], picture.imageIndex, {});
    return found ? { ...found.entry, notes: picture.notes } : { ...picture, replaced: false, after: picture.before };
  });
}

/* ------------------------------------------------------------------ shrink */

/**
 * Runs the ticked steps (choices.steps[id] === true) in REDUCE_ORDER on the cleaned signature (5.5). After each step
 * the look check compares the result with the cleaned copy (the baseline): layer 1 (the bundle's sameContent) always,
 * layer 2 (deps.renderSnapshot, then compare) when it is given. A step is applied only when it changes something,
 * makes the HTML shorter (the images step: or gives a smaller picture file to download) and the check finds no
 * difference; otherwise its result is thrown away and the pipeline goes on from the last good state. Never throws.
 *
 * choices: { steps, files, scale: 1 | 2, fewColours, flatten }.  deps: { engine, limits, renderSnapshot, optimiseImage }.
 * A step line's reason: 'not-applicable' (nothing to do in this signature, W-S52), 'no-saving' (it changes something
 * but the result is not smaller, W-S51), 'look' (`diffs` says what, W-S50, W-S59), 'look-unavailable' (the rendered
 * check could not finish, W-S50b). The images step is applied with savedChars 0 when its only gain is smaller files
 * to download (pictures that are not data:).
 * pictures: one entry per picture whose bytes the page has; `bytes` is the smaller file to download (null when it was
 * written back into the HTML or left as it was); `replaced`: the data: URI in the HTML was replaced.
 */
export async function shrink(analysis, choices, deps) {
  try {
    if (!analysis || analysis.ok !== true) return { ok: false, error: 'failed' };
    const { engine, limits } = deps;
    const picked = choices || {};
    const ticked = picked.steps || {};
    const files = picked.files || {};
    const placeholderImages = analysis.placeholderImages || [];
    const baseline = analysis.sanitized;
    const lengthOf = (s) => engine.serialize(s).length;
    const previewOf = (s) => engine.serialize(s, { preview: true, placeholderImages });
    const render = (previewHtml) =>
      withTimeout(Promise.resolve().then(() => deps.renderSnapshot(previewHtml, limits.lookFrameWidthPx, limits.lookTimeoutMs)), limits.lookTimeoutMs + 1000);

    // The baseline is drawn once, the first time a step needs it; if that fails, every rendered check is unavailable.
    let baselineDrawn = null;
    const baselineSnapshot = () => {
      baselineDrawn ??= render(analysis.baselinePreview);
      return baselineDrawn;
    };

    /** The look check of one candidate against the baseline: { diffs, unavailable }. */
    const check = async (candidate) => {
      const diffs = contentDiffs(engine, baseline, candidate);
      if (diffs.length > 0 || !deps.renderSnapshot) return { diffs, unavailable: false };
      try {
        const before = await baselineSnapshot();
        const after = await render(previewOf(candidate));
        return { diffs: compare(before, after, limits.lookTolerancePx), unavailable: false };
      } catch {
        return { diffs: [], unavailable: true };
      }
    };

    let current = baseline;
    let currentLength = lengthOf(current);
    const steps = [];
    let pictures = null;
    for (const step of engine.REDUCE_ORDER) {
      if (ticked[step] !== true) continue;
      const line = { step, applied: false, savedChars: 0, reason: null, diffs: [] };
      steps.push(line);
      let candidate;
      if (step === 'images') {
        if (!deps.optimiseImage) {
          line.reason = 'not-applicable';
          continue;
        }
        let sizes = null;
        if (deps.renderSnapshot) {
          try {
            sizes = await baselineSnapshot();
          } catch {
            sizes = null;
          }
        }
        const done = await pictureStep(current, analysis.model, picked, deps, sizes, placeholderImages);
        pictures = done.pictures;
        const downloads = pictures.some((picture) => picture.bytes !== null);
        let replaced = pictures.some((picture) => picture.replaced);
        if (replaced && lengthOf(done.tree) >= currentLength) {
          pictures = undoReplacements(pictures, analysis.model);
          replaced = false;
        }
        if (!replaced) {
          if (downloads) line.applied = true;
          else line.reason = done.tried > 0 ? 'no-saving' : 'not-applicable';
          continue;
        }
        candidate = done.tree;
      } else {
        const reduced = engine.reduce(current, step);
        if (!reduced.applicable || reduced.changed === 0) {
          line.reason = 'not-applicable';
          continue;
        }
        candidate = reduced.result;
      }
      const candidateLength = lengthOf(candidate);
      if (candidateLength >= currentLength) {
        line.reason = 'no-saving';
        continue;
      }
      const verdict = await check(candidate);
      if (verdict.unavailable || verdict.diffs.length > 0) {
        line.reason = verdict.unavailable ? 'look-unavailable' : 'look';
        line.diffs = verdict.diffs;
        // A picture written back into the HTML goes with the step; a smaller file to download stays (it is not in
        // the HTML, and the look check does not look inside pictures).
        if (step === 'images') pictures = undoReplacements(pictures, analysis.model);
        continue;
      }
      line.applied = true;
      line.savedChars = currentLength - candidateLength;
      current = candidate;
      currentLength = candidateLength;
    }

    // Every picture whose bytes the page has is listed, also when the images step did not run.
    if (pictures === null) pictures = listPictures(analysis.model, files);
    // The result's model: a picture with a smaller file to download is measured as that file (it takes the old one's place).
    const model = fillOurs(fillPictures(engine.inspect(current, limits), files), analysis.iconHosts);
    for (const picture of pictures) {
      const image = model.images[picture.imageIndex];
      if (!image || picture.bytes === null) continue;
      const sniffed = sniffImage(picture.bytes);
      image.bytes = picture.bytes.length;
      image.pixelWidth = sniffed ? sniffed.width : null;
      image.pixelHeight = sniffed ? sniffed.height : null;
      image.frames = sniffed ? sniffed.frames : null;
    }
    return { ok: true, sanitized: current, html: engine.serialize(current), previewHtml: previewOf(current), text: plainTextOf(engine, current.tree, analysis.iconHosts), model, steps, pictures };
  } catch {
    return { ok: false, error: 'failed' };
  }
}
