// The dashboard's AI images tab (site feature "ai"; shown while GET /api/config says ai.enabled):
// brand presets (list, editor, delete), batches of covers with their progress and ZIP, and the
// account's recent AI images with a delete button. Imported only when the tab is opened.
//
// Read-only mode (mountReadOnly): while AI is switched off (ai.enabled is not true) and GET /api/me
// says ai_read_only, the tab shows "New AI images are paused.", the recent AI images with Copy link
// and Delete, and the finished batches with their ZIP. No other controls.
//
// Each recent image says when it was made and, for a cover, a game image, a clothing design or a QR code, the credits
// its own charge used and what paid it (creditLine); a game image (stored as a cover) is named by its size, and a Roblox
// clothing design (stored as a cover too) by its type (kindLabel).
// While AI is on, "Make a cover" and "Make a QR code" sit beside the "Recent AI images" heading, so they show above an
// empty list too.
//
//   GET/POST /api/ai/presets, PATCH/DELETE /api/ai/presets/{id}
//   GET /api/ai/batches, GET /api/ai/batches/{id}, GET /api/ai/batches/{id}/zip
//   GET /api/ai/assets?limit=100, DELETE /api/ai/assets/{id}
//   POST /api/ai/uploads (a preset's logo)
//
// Everything from the server is set as text or as an attribute (dom.js h()).
import { API, aiCreditsLeft, fitImage, linkParts, LOOKUP_LIMIT, paletteControl, presetRequest, problemOf, request, uploadImage } from '../ai-tools.js';
import { BATCH_ENDED, batchCounts, batchOf, batchPaused, batchStatusText } from '../ai-bulk.js';
import { alertBox, button, confirmDialog, copyButton, dataTable, errorSlot, field, h, toast } from './dom.js';
import { formatDateTime } from './helpers.js';

const POLL_MS = 5000;

/** "soft-gradient" -> "Soft gradient". */
export const label = (id) => {
  const words = String(id ?? '').replace(/-/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const KIND_LABELS = { cover: 'Cover', qr: 'QR code', logo: 'Logo', reference: 'Reference image' };
/** A game image is stored as a cover (no new kind without a migration) and named by its tool, the size it was made at. */
const GAME_LABELS = { icon: 'Icon', thumbnail: 'Thumbnail' };
/** A Roblox clothing design is stored as a cover too, and named by its tool, the type it was made as. */
const CLOTHING_LABELS = { shirt: 'Shirt template', pants: 'Pants template' };

/** What a card calls its image: a game image by its size, a clothing design by its type (GET /api/ai/assets `tool`), else by its kind. */
export function kindLabel(asset) {
  if (asset?.kind === 'cover' && GAME_LABELS[asset.tool]) return GAME_LABELS[asset.tool];
  if (asset?.kind === 'cover' && CLOTHING_LABELS[asset.tool]) return CLOTHING_LABELS[asset.tool];
  return KIND_LABELS[asset?.kind] ?? label(asset?.kind);
}

/**
 * What one AI image costs, beside the balance: AI.creditsPerImage, and each game size that costs another number of
 * credits (GET /api/config ai.game_sizes: the 1920 x 1080 thumbnail).
 */
export function costLine(ai) {
  const each = ai?.credits_per_image ?? 1;
  const word = (count) => (count === 1 ? 'credit' : 'credits');
  const other = (Array.isArray(ai?.game_sizes) ? ai.game_sizes : []).filter((size) => Number.isInteger(size?.credits) && size.credits !== each && GAME_LABELS[size.id]);
  const except = other.map((size) => `a ${size.width} × ${size.height} ${size.id}, which costs ${size.credits} ${word(size.credits)}`);
  return `Each image costs ${each} ${word(each)}${except.length > 0 ? `, except ${except.join(' and ')}` : ''}.`;
}

/** A date and time in the style of every other tab (helpers.js formatDateTime): "Dec 4, 2026, 7:27 PM"; '' for none. */
export function when(iso) {
  const date = typeof iso === 'string' ? new Date(iso) : new Date(Number.NaN);
  return Number.isNaN(date.getTime()) ? '' : formatDateTime(iso);
}

/** Where a batch's posts came from, in words. */
export function batchSource(batch) {
  if (batch?.source === 'rss') {
    try {
      return `Feed ${new URL(batch.source_url).host}`;
    } catch {
      return 'Feed';
    }
  }
  return batch?.source === 'csv' ? 'CSV file' : batch?.source === 'items' ? 'List (API)' : '';
}

/**
 * The batch's "Posts" cell: the preset's name and batchSource, with the feed's host able to break before its dots and
 * after its hyphens (linkParts) on a 320 px phone instead of mid-word. Nodes for h(), text set as text.
 */
export function batchPosts(batch) {
  const name = batch?.preset?.name ? `${batch.preset.name}: ` : '';
  const source = batchSource(batch);
  return source.startsWith('Feed ') ? [`${name}Feed `, ...linkParts(source.slice('Feed '.length))] : [`${name}${source}`];
}

async function load(path, key) {
  const answer = await request(path);
  if (!answer.ok) return { problem: problemOf(answer) };
  const list = answer.body?.[key];
  return { list: Array.isArray(list) ? list : [] };
}

function problemBox(problem) {
  return alertBox('danger', h('strong', {}, `${problem.title} `), problem.message ?? '', problem.action ? [' ', h('a', { href: problem.action.href }, problem.action.text)] : null);
}

/** What paid an image, as GET /api/ai/assets says it (charged_to). */
const PAID_FROM = { plan: 'the plan’s monthly images', topup: 'top-up images' };

/**
 * The credit line of one listed image, or null. GET /api/ai/assets gives each row's credits_used and charged_to,
 * written in the database batch that takes the credit (src/lib/quota.ts markAsset): 'plan' when the period's
 * allowance (the plan's monthly images) paid it, 'topup' when a top-up did. A QR code is charged once for its PNG and
 * its SVG (src/ai/service.ts createQr, chargeAiImage with the SVG as `extra`); the SVG's own row says credits_used 0,
 * charged_to null and is not a card of its own. A cover or QR code listed with charged_to null was paid in a way this
 * listing does not say (a ledger row written before the mark, a signed cover drawn again in the plan's new mark under
 * the charge-once rule: src/ai/storage.ts paidSql), so its card says nothing about a credit rather than guess.
 * Uploads (logo, reference) never take a credit (src/ai/service.ts createUpload).
 */
export function creditLine(asset) {
  if (asset?.kind === 'logo' || asset?.kind === 'reference') return 'No credit used: uploads cost nothing.';
  if (asset?.kind !== 'cover' && asset?.kind !== 'qr') return null;
  const from = asset.charged_to === 'plan' || asset.charged_to === 'topup' ? PAID_FROM[asset.charged_to] : null;
  const count = asset.credits_used;
  if (from === null || !Number.isInteger(count) || count < 1) return null;
  const used = `${count.toLocaleString('en-US')} ${count === 1 ? 'credit' : 'credits'} used`;
  return asset.kind === 'qr' ? `${used} for the PNG and the SVG, from ${from}.` : `${used}, from ${from}.`;
}

/** How long a card's thumbnail may take to load once it is in view: then its download is cancelled (thumbnail). */
export const THUMB_GIVE_UP_MS = 30_000;

/**
 * `start` once `img` comes into view: a lazy image is asked for no later than that, so its THUMB_GIVE_UP_MS run from
 * then, and one never scrolled to is never given up. Returns a function that stops watching. A browser without
 * IntersectionObserver starts at once.
 */
function whenInView(img, start) {
  if (typeof IntersectionObserver !== 'function') {
    start();
    return () => undefined;
  }
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    start();
  });
  observer.observe(img);
  return () => observer.disconnect();
}

/**
 * A card's thumbnail, linking to the full image. It is the listing's display copy when there is one (preview_url: the
 * JPEG the server stores beside a paid cover or QR code, src/ai/storage.ts) or the image itself, decoded off the main
 * thread and loaded only near the view.
 * A thumbnail that has not loaded THUMB_GIVE_UP_MS after it came into view, or that fails, has its download cancelled
 * (removeAttribute('src'): a stuck download holds a connection that the tool pages, and every other page of the site,
 * may be waiting for) and shows the card's kind name instead, still linking to the full image. No timer is left after
 * a load, and a download cancelled after the tab was left is cancelled all the same.
 */
function thumbnail(asset, kind) {
  const img = h('img', {
    src: asset.preview_url ?? asset.url,
    alt: `${kind}, ${asset.width} × ${asset.height}`,
    width: String(asset.width),
    height: String(asset.height),
    loading: 'lazy',
    decoding: 'async',
  });
  const link = h('a', { href: asset.url, class: 'ai-dash-thumb' }, img);
  let timer = null;
  let settled = false;
  let unwatch = () => undefined;
  const done = () => {
    settled = true;
    clearTimeout(timer);
    unwatch();
  };
  const giveUp = () => {
    if (settled) return;
    done();
    img.removeAttribute('src');
    link.replaceChildren(h('span', { class: 'ai-dash-nothumb' }, kind));
  };
  img.addEventListener('load', done);
  img.addEventListener('error', giveUp);
  unwatch = whenInView(img, () => {
    if (!settled) timer = setTimeout(giveUp, THUMB_GIVE_UP_MS);
  });
  return link;
}

/** One AI image: its thumbnail, Copy link, the SVG of a QR code (not in read-only mode) and Delete; `onDeleted` reloads the list. */
function imageCard(asset, svg, { readOnly = false, onDeleted }) {
  const kind = kindLabel(asset);
  const credit = creditLine(asset);
  // A cover is a page's og:image; a game image or a clothing design (stored as a cover) is no page's, so its Delete says
  // what every other image's says.
  const pageImage = asset.kind === 'cover' && !GAME_LABELS[asset.tool] && !CLOTHING_LABELS[asset.tool];
  return h(
    'li',
    { class: 'ai-dash-image' },
    asset.url ? thumbnail(asset, kind) : h('div', { class: 'ai-dash-thumb ai-dash-nothumb' }, kind),
    h('p', {}, h('strong', {}, kind), ` ${asset.width} × ${asset.height}`),
    h('p', { class: 'muted' }, when(asset.created_at), asset.expires_at ? `. Kept until ${when(asset.expires_at)}` : ''),
    credit ? h('p', { class: 'muted' }, credit) : null,
    h(
      'div',
      { class: 'cluster' },
      asset.url ? copyButton('Copy link', () => asset.url) : null,
      !readOnly && svg?.url ? h('a', { class: 'btn btn-secondary btn-sm', href: svg.url, download: true }, 'SVG') : null,
      button('Delete', {
        small: true,
        variant: 'danger',
        onclick: async () => {
          const sure = await confirmDialog({
            title: `Delete this ${kind.toLowerCase()}?`,
            body: pageImage ? 'Pages whose meta tags name it will show no image. This cannot be undone.' : 'This cannot be undone.',
            confirmLabel: 'Delete',
          });
          if (!sure) return;
          const answer = await request(`${API.assets}/${encodeURIComponent(asset.id)}`, { method: 'DELETE' });
          if (!answer.ok) return toast(problemOf(answer).message, 'error');
          toast('Deleted.');
          onDeleted();
        },
      }),
    ),
  );
}

/**
 * The recent AI images into `box`; uploads only outside read-only mode. As many rows as a look of the cover and QR pages
 * reads (LOOKUP_LIMIT, the most the server gives; asked for no number it gives 50), so an image within the rows those
 * pages looked at, which their problems say is listed here, is listed here too (D2-PAID-2).
 */
async function loadImagesInto(box, { readOnly = false, alive }) {
  const { list, problem } = await load(`${API.assets}?limit=${LOOKUP_LIMIT}`, 'assets');
  if (!alive()) return;
  if (problem) return box.replaceChildren(problemBox(problem));
  const svgs = new Map(list.filter((asset) => asset.kind === 'qr_svg').map((asset) => [asset.parent_id, asset]));
  const shown = list.filter((asset) => (readOnly ? asset.kind === 'cover' || asset.kind === 'qr' : asset.kind !== 'qr_svg'));
  const reload = () => loadImagesInto(box, { readOnly, alive });
  box.replaceChildren(
    shown.length === 0
      ? h('p', { class: 'muted' }, 'No AI images yet.')
      : h('ul', { class: 'ai-dash-images' }, shown.map((asset) => imageCard(asset, svgs.get(asset.id), { readOnly, onDeleted: reload }))),
  );
}

/** While AI is switched off: the account's AI images and finished batches, to look at, copy, delete and download. */
async function mountReadOnly() {
  let alive = true;
  const batchesBox = h('div', { class: 'ai-dash-block' });
  const imagesBox = h('div', { class: 'ai-dash-block' });
  const node = h(
    'section',
    { class: 'dash-section ai-dash' },
    h('h2', {}, 'AI images'),
    h('p', {}, 'New AI images are paused.'),
    h('h3', {}, 'Recent AI images'),
    imagesBox,
    h('h3', {}, 'Batches'),
    batchesBox,
  );

  async function loadFinishedBatches() {
    const { list, problem } = await load(API.batches, 'batches');
    if (!alive) return;
    if (problem) return batchesBox.replaceChildren(problemBox(problem));
    const finished = list.map(batchOf).filter((batch) => BATCH_ENDED.includes(batch.status) && batchCounts(batch).done > 0);
    batchesBox.replaceChildren(
      finished.length === 0
        ? h('p', { class: 'muted' }, 'No finished batches.')
        : dataTable(
            // The download in an action cell, as in the other tabs' tables: on a narrow screen it takes the row's whole
            // width, not the column beside the labels, where "Download the ZIP" stuck out at 320 px (D1-PAGE-3). In a
            // cluster, as in the table below, so that on a wide screen it stays where it was (an action cell aligns right).
            [{ label: 'Started' }, { label: 'Posts' }, { label: 'Covers' }, { label: '', class: 'cell-action' }],
            finished.map((batch) => [
              when(batch.created_at),
              batchPosts(batch),
              batchStatusText(batch),
              h('span', { class: 'cluster' }, h('a', { class: 'btn btn-secondary btn-sm', href: `${API.batches}/${encodeURIComponent(batch.id)}/zip` }, 'Download the ZIP')),
            ]),
          ),
    );
  }

  await Promise.all([loadImagesInto(imagesBox, { readOnly: true, alive: () => alive }), loadFinishedBatches()]);
  return {
    node,
    focus: 'h2',
    destroy() {
      alive = false;
    },
  };
}

export async function mount(ctx) {
  if (ctx.config.ai?.enabled !== true) return mountReadOnly();
  const ai = ctx.config.ai ?? {};
  let timer = null;
  let alive = true;

  const presetsBox = h('div', { class: 'ai-dash-block' });
  const batchesBox = h('div', { class: 'ai-dash-block' });
  const imagesBox = h('div', { class: 'ai-dash-block' });
  const editorSlot = h('div');
  const left = aiCreditsLeft(ctx.me, ai);

  const node = h(
    'section',
    { class: 'dash-section ai-dash' },
    h('h2', {}, 'AI images'),
    h(
      'p',
      { class: 'muted' },
      'Covers, newsletter headers and QR codes on backgrounds drawn by an AI model. Make them on the ',
      h('a', { href: '/tools/og-image-generator' }, 'OG image generator'),
      ', ',
      h('a', { href: '/tools/bulk-blog-covers' }, 'bulk blog covers'),
      ' and ',
      h('a', { href: '/tools/ai-qr-code-art' }, 'AI QR code art'),
      ' pages, or with the ',
      h('a', { href: '/docs/ai-images' }, 'API'),
      '.',
    ),
    h('p', {}, `You have ${left.toLocaleString('en-US')} ${left === 1 ? 'credit' : 'credits'} for AI images. ${costLine(ai)}`, ai.free_plan_allowance === false && ctx.me.user.plan === 'free' ? ' The Free plan’s monthly images do not pay for AI images; top-up images do.' : ''),
    h('div', { class: 'ai-dash-head' }, h('h3', {}, 'Brand presets'), button('New preset', { variant: 'primary', small: true, onclick: () => openEditor(null) })),
    editorSlot,
    presetsBox,
    h('h3', {}, 'Batches'),
    batchesBox,
    h(
      'div',
      { class: 'ai-dash-head' },
      h('h3', {}, 'Recent AI images'),
      h(
        'div',
        { class: 'cluster' },
        h('a', { class: 'btn btn-secondary btn-sm', href: '/tools/og-image-generator' }, 'Make a cover'),
        h('a', { class: 'btn btn-secondary btn-sm', href: '/tools/ai-qr-code-art' }, 'Make a QR code'),
      ),
    ),
    imagesBox,
  );

  /* ---------------------------------------------------------------- presets */

  let presets = [];

  function presetRow(preset) {
    const swatches = h('span', { class: 'ai-dash-swatches' }, preset.palette.map((hex) => h('span', { class: 'ai-dash-swatch', title: hex, 'data-hex': hex })));
    for (const swatch of swatches.children) swatch.style.background = swatch.dataset.hex;
    return [
      preset.name,
      `${preset.size === 'header' ? 'Newsletter header' : 'Cover'}, ${preset.width} × ${preset.height}`,
      label(preset.style),
      preset.motif === 'auto' ? 'Auto' : label(preset.motif),
      preset.palette.length > 0 ? swatches : h('span', { class: 'muted' }, 'None'),
      h(
        'span',
        { class: 'cluster' },
        button('Edit', { small: true, onclick: () => openEditor(preset) }),
        button('Delete', {
          small: true,
          variant: 'danger',
          onclick: async () => {
            const sure = await confirmDialog({ title: `Delete the preset “${preset.name}”?`, body: 'Its logo is deleted with it unless another preset uses it. Covers already made are kept.', confirmLabel: 'Delete preset' });
            if (!sure) return;
            const answer = await request(`${API.presets}/${encodeURIComponent(preset.id)}`, { method: 'DELETE' });
            if (!answer.ok) return toast(problemOf(answer).message, 'error');
            toast('Preset deleted.');
            loadPresets();
          },
        }),
      ),
    ];
  }

  async function loadPresets() {
    const { list, problem } = await load(API.presets, 'presets');
    if (!alive) return;
    if (problem) return presetsBox.replaceChildren(problemBox(problem));
    presets = list;
    presetsBox.replaceChildren(
      list.length === 0
        ? h('p', { class: 'muted' }, 'No presets yet. A preset keeps a style, colours, a motif, the text layout, a size and a logo for covers made in bulk.')
        : dataTable([{ label: 'Name' }, { label: 'Size' }, { label: 'Style' }, { label: 'Motif' }, { label: 'Colours' }, { label: '' }], list.map(presetRow)),
    );
  }

  function select(name, options, selected) {
    return h('select', { class: 'select', name }, options.map(([value, text]) => h('option', { value, selected: value === selected }, text)));
  }

  function openEditor(preset) {
    const error = errorSlot();
    const paletteSlot = h('div', { class: 'ai-palette-list' });
    const logoInput = h('input', { class: 'input', type: 'file', name: 'logo', accept: 'image/png,image/jpeg' });
    const rights = h('input', { type: 'checkbox', name: 'rights', value: 'yes' });
    const removeLogo = preset?.logo_id ? h('input', { type: 'checkbox', name: 'remove_logo', value: 'yes' }) : null;
    const sizes = (ai.sizes ?? []).map((size) => [size.id, `${size.id === 'header' ? 'Newsletter header' : 'Cover'}, ${size.width} × ${size.height}`]);
    const form = h(
      'form',
      { class: 'card ai-dash-editor', novalidate: true },
      h('h3', { tabindex: '-1' }, preset ? `Edit “${preset.name}”` : 'New preset'),
      h(
        'div',
        { class: 'ai-dash-fields' },
        field('Name', h('input', { class: 'input', name: 'name', required: true, autocomplete: 'off', value: preset?.name ?? '' })),
        field('Size', select('size', sizes, preset?.size ?? 'cover')),
        field('Style', select('style', (ai.styles ?? []).map((id) => [id, label(id)]), preset?.style ?? ai.styles?.[0])),
        field('Motif', select('motif', (ai.motifs ?? []).map((id) => [id, id === 'auto' ? 'Auto, from each title' : label(id)]), preset?.motif ?? 'auto')),
        h(
          'fieldset',
          { class: 'field ai-layout' },
          h('legend', { class: 'label' }, 'Empty area for the text'),
          h('label', {}, h('input', { type: 'radio', name: 'layout', value: 'left', checked: (preset?.layout ?? 'left') === 'left' }), ' Left half'),
          h('label', {}, h('input', { type: 'radio', name: 'layout', value: 'center', checked: preset?.layout === 'center' }), ' Centre'),
        ),
        h('fieldset', { class: 'field ai-palette' }, h('legend', { class: 'label' }, `Colours (up to ${ai.max_palette_colours ?? 3})`), paletteSlot),
        field('Logo', logoInput, preset?.logo_id ? 'This preset has a logo. Choose a file to replace it.' : 'Optional. PNG or JPEG, drawn on top by our renderer, never sent to the model that draws the picture.'),
        removeLogo ? h('label', { class: 'check' }, removeLogo, ' Remove the logo') : null,
        h('label', { class: 'check ai-dash-wide' }, rights, ' The logo is mine, or I may use it.'),
      ),
      error,
      h(
        'div',
        { class: 'cluster' },
        button(preset ? 'Save the preset' : 'Create the preset', { variant: 'primary', type: 'submit' }),
        button('Cancel', { onclick: () => editorSlot.replaceChildren() }),
      ),
    );
    const palette = paletteControl(paletteSlot, ai.max_palette_colours ?? 3, preset?.palette ?? []);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      error.hidden = true;
      const save = form.querySelector('button[type="submit"]');
      save.disabled = true;
      save.setAttribute('aria-busy', 'true');
      try {
        const values = Object.fromEntries(new FormData(form));
        values.palette = palette.values();
        if (String(values.name ?? '').trim() === '') throw { message: 'Give the preset a name.' };
        let logoId;
        const file = logoInput.files?.[0];
        if (file) {
          if (!rights.checked) throw { message: 'Confirm that the logo is yours, or remove the file.' };
          let fitted;
          try {
            fitted = await fitImage(file, { maxSide: ai.uploads.logo.max_side, maxBytes: ai.uploads.logo.max_bytes });
          } catch (failure) {
            throw { message: failure.message };
          }
          const uploaded = await uploadImage(fitted, 'logo');
          if (uploaded.problem) throw uploaded.problem;
          logoId = uploaded.upload.id;
        } else if (removeLogo?.checked) {
          logoId = null;
        }
        const body = presetRequest({ ...values, logo_id: logoId }, ai.max_palette_colours ?? 3);
        if (preset && logoId === undefined) delete body.logo_id;
        const answer = preset
          ? await request(`${API.presets}/${encodeURIComponent(preset.id)}`, { method: 'PATCH', json: body })
          : await request(API.presets, { method: 'POST', json: body });
        if (!answer.ok) throw problemOf(answer);
        editorSlot.replaceChildren();
        toast(preset ? 'Preset saved.' : 'Preset created.');
        loadPresets();
      } catch (problem) {
        error.textContent = problem?.title ? `${problem.title} ${problem.message ?? ''}` : (problem?.message ?? 'The preset could not be saved.');
        error.hidden = false;
      } finally {
        save.disabled = false;
        save.removeAttribute('aria-busy');
      }
    });
    editorSlot.replaceChildren(form);
    form.querySelector('h3').focus();
  }

  /* ---------------------------------------------------------------- batches */

  async function batchAction(batch, action, control) {
    control.disabled = true;
    control.setAttribute('aria-busy', 'true');
    const answer = await request(`${API.batches}/${encodeURIComponent(batch.id)}/${action}`, { method: 'POST' });
    control.disabled = false;
    control.removeAttribute('aria-busy');
    if (!answer.ok) return toast(problemOf(answer).message, 'error');
    toast(action === 'resume' ? 'The batch runs again.' : 'The covers not started yet are cancelled.');
    loadBatches();
  }

  function batchRow(batch) {
    const { total, done, failed } = batchCounts(batch);
    const ended = BATCH_ENDED.includes(batch.status);
    const paused = batchPaused(batch);
    return [
      when(batch.created_at),
      batchPosts(batch),
      h(
        'span',
        { class: 'ai-dash-progress' },
        h('progress', { class: 'meter', max: String(Math.max(1, total)), value: String(done + failed), 'aria-label': `${done + failed} of ${total} covers settled` }),
        h('span', {}, batchStatusText(batch)),
      ),
      h(
        'span',
        { class: 'cluster' },
        (ended || paused) && done > 0 ? h('a', { class: 'btn btn-secondary btn-sm', href: `${API.batches}/${encodeURIComponent(batch.id)}/zip` }, 'Download the ZIP') : null,
        paused ? button('Resume', { small: true, variant: 'primary', onclick: (event) => batchAction(batch, 'resume', event.currentTarget) }) : null,
        !ended ? button('Cancel', { small: true, onclick: (event) => batchAction(batch, 'cancel', event.currentTarget) }) : null,
        ended && done === 0 ? h('span', { class: 'muted' }, 'No covers') : null,
      ),
    ];
  }

  async function loadBatches() {
    clearTimeout(timer);
    const { list, problem } = await load(API.batches, 'batches');
    if (!alive) return;
    if (problem) return batchesBox.replaceChildren(problemBox(problem));
    const batches = list.map(batchOf);
    // The actions in an action cell, as in the other tabs' tables: on a narrow screen they take the row's whole width,
    // not the column beside the labels, where "Download the ZIP" stuck out at 320 px (D1-PAGE-3).
    batchesBox.replaceChildren(
      batches.length === 0
        ? h('p', { class: 'muted' }, 'No batches yet. Start one on the ', h('a', { href: '/tools/bulk-blog-covers' }, 'bulk blog covers'), ' page or with POST /v1/ai/batches.')
        : dataTable([{ label: 'Started' }, { label: 'Posts' }, { label: 'Progress' }, { label: '', class: 'cell-action' }], batches.map(batchRow)),
    );
    if (batches.some((batch) => batch.status === 'queued' || batch.status === 'running')) timer = setTimeout(loadBatches, POLL_MS);
  }

  /* ---------------------------------------------------------------- images */

  const loadImages = () => loadImagesInto(imagesBox, { alive: () => alive });

  await Promise.all([loadPresets(), loadBatches(), loadImages()]);
  return {
    node,
    focus: 'h2',
    destroy() {
      alive = false;
      clearTimeout(timer);
    },
  };
}
