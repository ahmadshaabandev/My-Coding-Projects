// /tools/email-signature-generator: the findings about an existing signature (what makes it heavy and what
// a mail app may not show). No DOM, no network, no storage.
//
// Build spec 5.3 block (4) and 7.2 (reports/email-signature-tool/spec.md). lint() reads the plain SigModel that the
// HTML bundle's inspect() returns and the pipeline's analyse() completes (7.3), and the result of measure(). The
// page words each finding with the wording file's sentence of the same id (W-L4 ...; L5 with severity 'warn' is
// W-L5b, T1 is W-LT1) and shows W-L0 when nothing is found.
//
// `fix` names what removes a finding: a step of 5.5 ('editor-css', 'copy-residue', 'colours', 'whitespace',
// 'spans', 'classes', 'images') or 'cleanup', the clean-up that always runs; several are separated by one space.

/** The sixteen rules of version 1, in the order of the table of 5.3; severity E 'error', W 'warn', I 'info'. */
export const RULES = Object.freeze([
  Object.freeze({ id: 'L4', severity: 'warn', fix: 'images' }),
  Object.freeze({ id: 'L5', severity: 'error', fix: null }),
  Object.freeze({ id: 'L6', severity: 'warn', fix: null }),
  Object.freeze({ id: 'L7', severity: 'warn', fix: 'colours' }),
  Object.freeze({ id: 'L9', severity: 'warn', fix: 'cleanup' }),
  Object.freeze({ id: 'L10', severity: 'warn', fix: null }),
  Object.freeze({ id: 'L11', severity: 'warn', fix: null }),
  Object.freeze({ id: 'L13', severity: 'warn', fix: null }),
  Object.freeze({ id: 'L16', severity: 'warn', fix: 'images' }),
  Object.freeze({ id: 'L17', severity: 'warn', fix: 'images' }),
  Object.freeze({ id: 'L18', severity: 'warn', fix: null }),
  Object.freeze({ id: 'L29', severity: 'info', fix: 'copy-residue' }),
  Object.freeze({ id: 'L30', severity: 'info', fix: 'cleanup editor-css' }),
  Object.freeze({ id: 'L32', severity: 'info', fix: 'whitespace spans colours' }),
  Object.freeze({ id: 'L36', severity: 'warn', fix: null }),
  Object.freeze({ id: 'T1', severity: 'info', fix: null }),
]);

/** Parts the clean-up removes that Gmail and Outlook for Windows (classic) strip or ignore (L9), in this order. */
const UNSUPPORTED = ['script', 'iframe', 'object', 'embed', 'svg', 'math', 'video', 'audio', 'canvas', 'input', 'button', 'select', 'textarea', 'link'];
/** Picture types not every mail app shows (L6): the type of a removed data: picture, the end of a kept path. */
const RISKY_TYPES = ['svg', 'webp', 'avif', 'heic', 'tif', 'tiff', 'ico'];
/** Newer colour forms (L7); a space-separated rgb() or rgba() is the form the `colours` step rewrites. */
const NEWER_COLOUR = /(?:^|[^a-z0-9-])(?:hsl|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)\(/;
const SPACED_RGB = /(?:^|[^a-z0-9-])rgba?\(\s*[-+]?[\d.]+%?\s+[-+\d.]/;
/** The editor-only Office declarations of the `editor-css` step (5.5): with hidden Office data and Mso classes, the only
 * Word residue L30 reports. A unit tidy alone (0pt to 0) is not Word residue: the tool's own layouts hold
 * mso-table-lspace:0pt on purpose. */
const EDITOR_ONLY = /^(mso-no-proof|mso-style-[a-z-]+|mso-theme(color|shade|tint)|mso-yfti-[a-z-]+|mso-pagination|mso-ligatures|mso-font-(charset|pitch|signature|alt|kerning)|mso-generic-font-family|mso-outline-level|mso-layout-grid-align|mso-header-margin|mso-footer-margin|mso-paper-source|mso-default-props|mso-bookmark|panose-1)$/;
/** The least an empty <span></span> or <font></font> and an rgb(r, g, b) written as hex save, for "about" (L32). */
const EMPTY_WRAPPER_CHARS = '<span></span>'.length;
const RGB_TO_HEX_CHARS = 'rgb(0, 0, 0)'.length - '#000000'.length;

const list = (value) => (Array.isArray(value) ? value : []);
const count = (value) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);
const isInt = (value) => typeof value === 'number' && Number.isInteger(value);
const imageName = (image) => (image.kind === 'data' ? 'data:' + (image.mime || 'image') : String(image.src || ''));
const declaration = ([property, value]) => `${property}:${value}`;
const plain = (value) => String(value == null ? '' : value).toLowerCase().replace(/\s*!\s*important\s*$/, '').trim();

/** Whether a declaration uses a layout method Word's engine does not support (L18). */
function layoutMethod(property, value) {
  const name = String(property).toLowerCase();
  const v = plain(value);
  if (name === 'display') return /^(?:inline-)?(?:flex|grid)$|^inline-block$/.test(v);
  if (name === 'float') return v !== 'none';
  if (name === 'position') return v !== 'static';
  return name === 'gap';
}

const steps = (pairs) => pairs.filter(([present]) => present).map(([, step]) => step).join(' ') || null;

/**
 * The findings: one entry per rule that fires (L5 can give two, an error and a warning), in the order of RULES.
 * model: SigModel (7.3); measurement: the result of measure(). [] when nothing is found.
 * -> Array<{ rule, severity, count, sample, fix }>: count is how many (for L29, L30 and L32: about how many
 * characters); sample is the first one found, the list of part names for L9 and of hosts for T1, or null.
 */
export function lint(model, measurement, limits) {
  const m = model && typeof model === 'object' ? model : {};
  const report = m.report && typeof m.report === 'object' ? m.report : {};
  const images = list(m.images).filter((image) => image && typeof image === 'object');
  const elements = list(m.elements).filter((element) => element && typeof element === 'object');
  const declarations = [];
  for (const element of elements) for (const pair of list(element.style)) if (Array.isArray(pair) && pair.length >= 2) declarations.push(pair);
  const savings = m.savings && typeof m.savings === 'object' ? m.savings : {};
  const removed = list(report.imagesRemoved).filter((image) => image && typeof image === 'object');
  const out = [];
  const add = (rule, severity, found, sample, fix) => {
    if (found > 0) out.push({ rule, severity, count: found, sample: sample == null || sample === '' ? null : sample, fix });
  };

  // L4: a picture stored in the code.
  const data = images.filter((image) => image.kind === 'data');
  add('L4', 'warn', data.length, data.length ? imageName(data[0]) : null, 'images');

  // L5: a picture the clean-up removed (error); a picture on an http: address (warning).
  add('L5', 'error', removed.length, removed.length ? removed[0].name || removed[0].alt || removed[0].reason : null, null);
  const http = images.filter((image) => /^http:/i.test(String(image.src || '')));
  add('L5', 'warn', http.length, http.length ? imageName(http[0]) : null, null);

  // L6: a removed data: picture of a risky type, or a kept picture whose path ends in one.
  const riskyRemoved = removed.filter((image) => RISKY_TYPES.indexOf(String(image.type || '').toLowerCase()) !== -1);
  const riskyKept = images.filter((image) => RISKY_TYPES.indexOf(String(image.extension || '').toLowerCase().replace(/^\./, '')) !== -1);
  const risky = riskyRemoved.map((image) => image.name || image.type).concat(riskyKept.map(imageName));
  add('L6', 'warn', risky.length, risky[0], null);

  // L7: a colour in a newer form.
  const newer = declarations.filter(([, value]) => NEWER_COLOUR.test(plain(value)) || SPACED_RGB.test(plain(value)));
  add('L7', 'warn', newer.length, newer.length ? declaration(newer[0]) : null, newer.some(([, value]) => SPACED_RGB.test(plain(value))) ? 'colours' : null);

  // L9: parts the clean-up removed that Gmail and Outlook classic strip or ignore.
  const dropped = report.dropped && typeof report.dropped === 'object' ? report.dropped : {};
  const unwrapped = report.unwrapped && typeof report.unwrapped === 'object' ? report.unwrapped : {};
  const unsupported = UNSUPPORTED.filter((name) => count(dropped[name]) + count(unwrapped[name]) > 0);
  add('L9', 'warn', unsupported.reduce((sum, name) => sum + count(dropped[name]) + count(unwrapped[name]), 0), unsupported.join(', '), 'cleanup');

  // L10: a style block remains and parts have a class but no style of their own.
  const classOnly = m.hasStyleBlock ? elements.filter((element) => element.attrs && String(element.attrs.class || '').trim() !== '' && list(element.style).length === 0) : [];
  add('L10', 'warn', classOnly.length, classOnly.length ? String(classOnly[0].attrs.class).trim() : null, null);

  // L11: a picture without integer width and height attributes.
  const unsized = images.filter((image) => !isInt(image.widthAttr) || !isInt(image.heightAttr));
  add('L11', 'warn', unsized.length, unsized.length ? imageName(unsized[0]) : null, null);

  // L13: a picture without an alt attribute.
  const noAlt = images.filter((image) => image.alt == null);
  add('L13', 'warn', noAlt.length, noAlt.length ? imageName(noAlt[0]) : null, null);

  // L16: more than twice the pixels it is shown at, or fewer (pixel size known, integer attributes).
  const misfit = images.filter((image) => {
    if (!isInt(image.pixelWidth) || !isInt(image.pixelHeight) || !isInt(image.widthAttr) || !isInt(image.heightAttr)) return false;
    if (image.widthAttr < 1 || image.heightAttr < 1) return false;
    return image.pixelWidth > 2 * image.widthAttr || image.pixelHeight > 2 * image.heightAttr || image.pixelWidth < image.widthAttr || image.pixelHeight < image.heightAttr;
  });
  add('L16', 'warn', misfit.length, misfit.length ? imageName(misfit[0]) : null, 'images');

  // L17: a picture in the warn or heavy band of our size guide.
  const heavy = images.filter((image) => typeof image.bytes === 'number' && Number.isFinite(image.bytes) && image.bytes > limits.imageGoodBytes);
  add('L17', 'warn', heavy.length, heavy.length ? imageName(heavy[0]) : null, 'images');

  // L18: layout methods Word's engine does not support.
  const layout = declarations.filter(([property, value]) => layoutMethod(property, value));
  add('L18', 'warn', layout.length, layout.length ? declaration(layout[0]) : null, null);

  // L29: what a browser adds to a copied block.
  add('L29', 'info', count(savings.copyResidueChars), null, 'copy-residue');

  // L30: Word residue: hidden Office data, Mso classes, editor-only mso- settings.
  const hidden = measurement && typeof measurement === 'object' ? count(measurement.hiddenBytes) : 0;
  const hasHidden = hidden > 0 || (measurement && measurement.comparable === false) || count(report.officeComments) > 0;
  const msoClasses = elements.filter((element) => element.attrs && /(?:^|\s)Mso/.test(String(element.attrs.class || '')));
  const msoChars = msoClasses.reduce((sum, element) => sum + ` class="${element.attrs.class}"`.length, 0);
  const editor = count(savings.editorCssChars);
  const editorOnly = declarations.some(([property]) => EDITOR_ONLY.test(plain(property)));
  if (hasHidden || msoClasses.length > 0 || editorOnly) {
    out.push({ rule: 'L30', severity: 'info', count: hidden + editor + msoChars, sample: null, fix: steps([[hasHidden, 'cleanup'], [editor > 0, 'editor-css']]) });
  }

  // L32: extra white space, empty wrappers, rgb() colours that could be hex.
  const spaces = count(savings.whitespaceChars);
  const wrappers = count(savings.emptyWrappers);
  const colours = count(savings.rgbColours);
  add('L32', 'info', spaces + wrappers * EMPTY_WRAPPER_CHARS + colours * RGB_TO_HEX_CHARS, null, steps([[spaces > 0, 'whitespace'], [wrappers > 0, 'spans'], [colours > 0, 'colours']]));

  // L36: a picture the page holds with more than one frame.
  const animated = images.filter((image) => typeof image.frames === 'number' && image.frames > 1);
  add('L36', 'warn', animated.length, animated.length ? imageName(animated[0]) : null, null);

  // T1: a remote picture of 0 or 1 pixel, or hidden by its style: a tracking picture.
  const tiny = (a, b) => isInt(a) && isInt(b) && a <= 1 && b <= 1;
  const tracking = images.filter((image) => image.kind === 'remote' && (image.hiddenByStyle === true || tiny(image.widthAttr, image.heightAttr) || tiny(image.styleWidth, image.styleHeight)));
  const hosts = [];
  for (const image of tracking) if (image.host && hosts.indexOf(image.host) === -1) hosts.push(image.host);
  add('T1', 'info', tracking.length, hosts.join(', '), null);

  return out;
}
