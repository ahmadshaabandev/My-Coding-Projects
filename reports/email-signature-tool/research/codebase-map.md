# Link To Card codebase map for a new free tool: "Email signature generator" (size meter + optimizer)

Written 2026-12-15. Repository: `/home/user/My-Coding-Projects/linktocard` (git root is its parent,
`/home/user/My-Coding-Projects`; branch `claude/link-to-card-mvp-a5yy3s`, HEAD `3d04b4c`, working tree clean before and
after this research). Nothing in the repository was edited. Everything measured was run in a scratch copy
(`.../scratchpad/sig/work`, node_modules hard-linked) or against a throw-away local server.

How to read the evidence labels:
- **[code]** = I read it in the repository file named (path:line).
- **[measured]** = I ran it and read the result (commands and raw output are in this folder).
- **[inferred]** = my conclusion from the code; not run.
- Nothing here comes from the web.

Raw files next to this one: `csp-chromium.json` (Chromium under the site's CSP), `timings.txt`, `out-node.txt`,
`out-workers.txt`, `out-typecheck.txt`, `out-build.txt`. Scripts: `../scripts/csp/run.mjs`, `../scripts/csp/page.js`,
`../scripts/time-suites.sh`.

---

## 0. The short version (what should change what gets built)

1. A tool is: one page file in `site/pages/tools/`, one entry in `site/tools.catalog.ts`, one pictogram in
   `site/tool-icons.ts`, page script(s) in `site/public/assets/js/`, optionally a stylesheet, and a site feature name in
   `FEATURES` (`scripts/build-site.ts:317`) that is added to `deploy:staging` first and to `deploy:production` only on
   the owner's approval. Tiles, chips, counts, the sitemap and the home page's ItemList JSON-LD are generated.
2. About 10 Node test files pin exact lists (features, deploy scripts, tool ids, pages, files, legal dates). Adding a
   feature fails them until each pin is changed on purpose. The exact diff the last staging-only feature needed is commit
   `d77d680` (office on staging only) and the diff that later moved it to production is `4446539`.
3. The Content-Security-Policy decides the tool's design. **Measured in Chromium 157**: a JS-created
   `<iframe srcdoc>` works (with or without `sandbox`), inherits the page's policy, so in the preview **remote images
   never load** (only `'self'`, `data:` and `blob:`), inline styles work, scripts never run; `fetch()` to any other
   host, **and `fetch()` of `data:` and `blob:` URLs**, is blocked; **WebAssembly is blocked**; `blob:`/`data:` frames
   are blocked; `canvas.toBlob` makes PNG, JPEG and WebP (not AVIF); `navigator.clipboard.write` with `text/html` works.
4. So "optimize an existing signature" can do everything on pasted HTML and on image files the visitor gives the page,
   but it **cannot download or even display the remote images a pasted signature points to** without a new server
   route. The repo has the parts for one (`src/inspect/image.ts probeImage`, `src/inspect/fetch.ts guardedFetch`,
   `tool_usage` counters) but none takes a visitor-supplied image URL today. That route is a decision, and it ends the
   "nothing leaves your browser" claim for that step.
5. Hosted images for signatures have no ready home: everything in R2 expires except paid AI images
   (`ai_assets.expires_at NULL`), whose table has a `CHECK (kind IN ...)` that a new kind cannot join without a
   migration. A no-migration design exists (R2 only, listed by prefix); a D1-backed one needs `0010_*.sql`, which may
   not be applied without the owner's approval.
6. Page scripts are plain ES modules served as written, scanned by a Safari 15 test: no lookbehind, no `.at(`, no
   `structuredClone(`, no `Object.hasOwn(`, and **no `CompressionStream`** (so no gzip estimate in a page script).
7. The catalogue name limit is 22 characters: "Email signature generator" has 25 and fails
   `tests/node/home-tools.test.ts:165`. The word "office" in the tool's keywords would break the search pin at
   `home-tools.test.ts:735`.

---

## 1. How a tool page is added

### 1.1 Build pipeline [code]

- `npm run build:site` = `npm run build:browser && tsx scripts/build-site.ts` (`package.json`). No framework, no
  bundler for page scripts. Output: `site/dist/` (git-ignored, served by Workers Static Assets,
  `wrangler.toml:27-32`, `html_handling = "auto-trailing-slash"`, so `site/dist/tools/x.html` answers `/tools/x`).
- Sources: `site/pages/**/*.html` (pages), `site/content/**/*.md` (Markdown pages), `site/partials/*.html`,
  `site/layouts/{base,page,doc,legal}.html`, `site/public/**` (copied), `site/site.config.json`.
- Pages are flat files: `site/pages/tools/email-signature.html` becomes `/tools/email-signature`. A `*/index.html`
  is refused (`scripts/build-site.ts:1411-1413`).
- Worker paths must not be used for a page: `/v1/ /api/ /auth/ /webhooks/ /i/ /playground/ /v/ /healthz`
  (`src/config.ts:375`, mirrored in `wrangler.toml:32`).

### 1.2 Front matter (parsed by `parseFrontMatter`, `scripts/build-site.ts:1319-1332`; used in `loadPage`, `:1408-1460`)

A `---` block of `key: value` lines (no YAML nesting; a value may be quoted; `#` lines are comments). Keys:

| key | meaning | where |
| --- | --- | --- |
| `title` | required. `<title>`, og:title. " - Link To Card" is appended unless the title contains the site name | `:1430`, `:1547` |
| `description` | required. meta description and og:description | `:1431` |
| `scripts` | comma list of names; each becomes `<script type="module" src="/assets/js/<name>.js"></script>` at the end of `<body>`, after `site.js` | `:1453`, `:1557`, `site/layouts/base.html:34-35` |
| `styles` | comma list; each becomes `<link rel="stylesheet" href="/assets/css/<name>.css">` at the START OF THE PAGE BODY (not `<head>`) | `:1454`, `:1537` |
| `feature` | `x` (built only when feature x is on) or `no-x` | `:1416`, `:1422` |
| `noindex` | `true`, or a switch name such as `no-ai-index` | `:1437` |
| `image` | social image, must match `/assets/img/<name>.png` and exist in `site/public`; default `/assets/img/og.png` | `:1438-1439`, `:1489` |
| `layout` | `site` (default for pages: the page writes its own `<main>`), `page`, `doc`, `legal` | `:1425` |
| `nav`, `order` | docs navigation only | `:1449`, `:1434` |
| `unlaunched` | docs pages of an API that may be off | `:1417-1423` |
| `updated`, `updated.<feature>` | legal pages only; any other layout stops the build | `:1391-1402` |

Real examples of the whole front matter:

```
---
title: Merge PDF files free, in your browser, without uploading them
description: Combine PDF files into one for free. This page merges them in your browser, so your files stay on your device. Drag them into order and download. No sign-up, no watermark.
scripts: merge-pdf
feature: localpdf
---
```
(`site/pages/tools/merge-pdf.html:1-6`)

```
---
title: Chart maker - make a bar, line or pie chart image, free
description: Free chart and graph maker with no sign-up. ...
scripts: chart-maker
styles: chart-maker
feature: charts
---
```
(`site/pages/tools/chart-maker.html:1-7`)

Every page's title and description must be unique across the site (tests: `tests/node/site-features.test.ts:247`,
`tests/node/preview-pages-draft.test.ts:1043`).

### 1.3 Tokens, partials, feature blocks

- `[[name]]` prints a token, HTML-escaped; `[[> partial]]` includes `site/partials/<partial>.html` or a generated
  partial; `\[[name]]` prints the brackets. An unknown token or partial **stops the build**
  (`scripts/build-site.ts:836-862`). TRAP: any literal `[[` in a page (for example in sample text) is read as a token.
- Tokens are built in `buildTokens` (`:759-820`); each feature has its own module merged at `:801`
  (`scripts/v3-site-tokens.ts`, `previews-site-tokens.ts`, `email-site-tokens.ts`, `charts-site-tokens.ts`,
  `ai-site-tokens.ts`, plus `pdfTokens`, `localPdfTokens`, `officeTokens` in build-site.ts). A token name defined twice
  stops the build (`:803`). Print all: `npm run build:site -- --tokens`.
- The rule (CLAUDE.md, README "Maintenance notes"): every number about a plan, price, quota or limit comes from
  `src/billing/plans.ts` or `src/config.ts` through a token. Pattern for an in-browser tool: a const in
  `src/config.ts` (`LOCAL_PDF`, `src/config.ts:684-697`), tokens `localPdf.*` and unformatted `localPdf.raw.*`
  (`scripts/build-site.ts:653-665`), and the page hands the raw numbers to the script as data attributes:
  `data-max-files="[[localPdf.raw.maxFiles]]" data-max-bytes="[[localPdf.raw.maxTotalBytes]]"`
  (`site/pages/tools/merge-pdf.html:16`), read by `readLimits(form.dataset)` (`site/public/assets/js/local-files.js:47-58`).
  Page scripts never import `src/config.ts` (they are served as they are).
- Feature blocks: `<!-- feature:x --> ... <!-- /feature:x -->` kept when x is on, `<!-- feature:no-x -->` when off.
  They work in pages, Markdown, partials, layouts, and inside a sentence. They do not nest; a typo stops the build
  (`applyFeatureBlocks`, `:501-533`). In `openapi.yaml` the same as `# feature:x` lines; in page scripts as whole
  `// feature:x` ... `// /feature:x` lines, positive blocks only (`:518`).
- A block for a build setting that is off without its feature (the `ai-free-previews` case) needs a partial; not
  relevant unless the signature tool gets a setting of its own.

### 1.4 Page skeleton every tool page uses [code]

The base layout (`site/layouts/base.html`) supplies `<head>`, the header and footer partials, `session.js` (classic
script in `<head>`), `site.js` (module), then the page's own scripts. A tool page writes its own `<main>`:

```html
<main class="tool">

<section class="section page-top tool-top">
<div class="container">
<div class="section-head">
<p class="eyebrow">Free tool</p>
<h1>Merge PDF files.</h1>
<p>One or two sentences. <strong>Your files stay on your device:</strong> ...</p>
</div>
<form class="card card-pop local-form" id="local-form" ... novalidate>
  ... controls ...
  <div class="alert alert-danger" id="local-error" role="alert" tabindex="-1" hidden></div>
  <div class="alert alert-ok local-result" id="local-result" hidden> ... </div>
  <noscript><p class="alert alert-warn">This page needs JavaScript: ...</p></noscript>
</form>
<p class="visually-hidden" id="local-status" role="status" aria-live="polite"></p>
</div>
</section>

<section class="section">
<div class="container tool-about">
<div class="section-head">
<p class="eyebrow">About the tool</p>
<h2>What it does, and what it does not.</h2>
</div>
<div class="tool-columns">
<div class="prose"><h3>What it does</h3><ul><li>...</li></ul></div>
<div class="prose"><h3>What it does not do</h3><ul><li>...</li></ul></div>
</div>
<div class="tool-columns">
<div class="prose"><h3>Your files stay on your device</h3><p>...</p></div>
</div>
</div>
</section>

<section class="section section-alt" id="faq">
<div class="container faq-grid">
<div class="section-head"><p class="eyebrow">FAQ</p><h2>Questions about ...</h2><p>...</p></div>
<div class="faq">
<details class="faq-item"><summary>Are my files uploaded?</summary><div><p>No. ...</p></div></details>
</div>
</div>
</section>

<section class="section cta-band">
<div class="container cta">
<div><h2>...</h2><p>...</p></div>
<div class="cluster"><a class="btn btn-primary" href="/login">Start free</a><a class="btn btn-secondary" href="/docs">Read the docs</a></div>
</div>
</section>

</main>
```
(`site/pages/tools/merge-pdf.html`, the whole file; `image-to-pdf.html` is the same shape.) Every in-browser and
server tool page has the "What it does / What it does not do" pair; it is the house way of keeping claims true.

Hard rules for the page's HTML source, each checked by a test for the pages it builds
(`tests/node/site.test.ts:150-158`, `site-features.test.ts:233-245`, `charts-site.test.ts:226`):
- no `<script>` without `src` (only the home page has one JSON-LD block), no `on*=` attribute, **no `style=` attribute**;
- nothing loaded from another origin in `<script|img|link|iframe|source src|href>`;
- `site-features.test.ts:238` also refuses `<style` and `<iframe` in the pages of the PDF build. A signature page
  behind its own feature is not in that build, but the safe pattern is the same: **create the preview iframe from the
  script**, do not write `<iframe>` or sample `style="..."` markup into the page file. The regex
  `/<[a-z][^>]*\sstyle\s*=/` also fires on a literal `<table style=` inside a `placeholder="..."` or a `<pre>` that is
  not entity-escaped. Write samples as `&lt;table style=...` or build them in the script.

### 1.5 Examples studied

| page | kind | script(s) | stylesheet | feature | notes |
| --- | --- | --- | --- | --- | --- |
| `merge-pdf.html` | in the browser, nothing uploaded | `merge-pdf.js` -> `local-files.js` -> `vendor/pdf-local.js` (dynamic import) | none (site.css section 12) | `localpdf` | limits via data attributes |
| `image-to-pdf.html` | in the browser | `image-to-pdf.js` (canvas for WebP/GIF) | none | `localpdf` | `<select>`/`<input>` options in `.local-options` |
| `chart-maker.html` (+3) | free, server draws (`POST /api/tools/chart`) | `chart-maker.js` | `chart-maker.css` via `styles:` | `charts` | body is the partial `site/partials/chart-maker.html`, shared by 4 pages; two-column form with sticky preview |
| `og-checker.html` | free, server fetches a URL (`GET /api/tools/og-check`) | `og-checker.js` | none (site.css section 10) | none (every build) | Turnstile after 5 checks/hour; remote images shown through `/api/tools/og-check/{id}/image` |
| `invoice-generator.html` | free, server prints a PDF (`POST /api/tools/pdf`) | `pdf-tools.js` | none (site.css section 11) | `pdf` | big form: `.pdf-group` fieldsets, `.pdf-grid`, "Fill in an example" / "Clear the form" buttons |
| `roblox-clothing-maker.html` | account + credits (`POST /api/ai/clothing`) | `ai-clothing.js` -> `ai-tools.js`, `ai-game.js` | `ai-tools.css` | `ai` | `noindex: no-ai-index`; submit button printed `disabled` until the script is ready |
| `roblox-shirt-template.html` | free static page, no script | none | `ai-tools.css` | `ai` | two tiles point at it |
| `word-to-pdf.html` (+2) | account + 1 credit (`POST /api/office/convert`) | `office-pdf.js` | `office-pdf.css` | `office` | the newest feature; the model for "new feature + pages + tests" |

### 1.6 Page script conventions [code]

- Location `site/public/assets/js/<name>.js`; ES modules (`type="module"`), relative imports (`./local-files.js`),
  no build step, no npm imports. Published byte for byte (except `// feature:x` blocks). Links get `?v=<sha256 prefix>`
  (`versionAssetLinks`, `scripts/build-site.ts:1619-1636`); `/assets/js/*` and `/assets/css/*` are
  `max-age=0, must-revalidate` (`site/public/_headers`), so an imported module is never stale.
- Pure helpers are `export`ed and the DOM wiring runs only in a browser, so tests/node can `import()` the file:
  `if (typeof document !== 'undefined') setupFileTool(MERGE_TOOL);` (`merge-pdf.js:30`, `image-to-pdf.js:88`,
  `tool-finder.js:93`).
- DOM building: `el(tag, attrs, ...children)` in `local-files.js:126-138`; text only through `textContent` or text
  nodes; "nothing is parsed as HTML" is stated and tested for the existing tools. The signature tool is the first
  that must parse user HTML; do it in an inert document (`DOMParser`) or a string parser, never `innerHTML` on the live
  page.
- Shared helpers a new tool can import: `site/public/assets/js/api.js` (`errorMessage`, `fallbackMessage`, `postJson`:
  same-origin JSON POST), `local-files.js` (`formatSize` "512 bytes / 48 KB / 1.2 MB" with 1024 steps, `plural`,
  `planAdd`, `refusal`, `errorMessage`, `el`, drop-zone wiring `setupFileTool`).
- Copy buttons already exist site-wide: `site.js:4-29`. Any element with `data-copy` copies the text of the `<code>`
  beside it; `data-copy-target="#selector"` copies that element's `textContent`. It writes **plain text only**
  (`navigator.clipboard.writeText`), shows "Copied" for 1.6 s, and falls back to selecting the text and "Press Ctrl+C".
  Copying a signature as rich text (`text/html`) needs new code in the tool's own script.
- Header state: `session.js` asks `GET /auth/session` on every page; a tool page gets "Dashboard / Sign out" for free.
- Signed-in calls from a tool page: see `office-pdf.js` and `ai-tools.js` (they `fetch` same-origin with the session
  cookie; 401 means "Sign in").
- Every page script is scanned by `tests/node/page-scripts-safari15.test.ts` (it walks `site/public/assets/js`, vendor
  excluded, `:35-41`): the file must come out of esbuild unchanged for targets `safari15` and `ios15`, and must not
  contain any of these (regex on the code, no guard accepted except for `showModal`), `:49-68`:
  `.at(`, `.showModal(` (guard allowed), `crypto.randomUUID(`, `BroadcastChannel`, `.requestSubmit(`,
  `AbortSignal.timeout(`, `.with(`, `CompressionStream` / `DecompressionStream`, `URL.canParse(`, `AbortSignal.any(`,
  `structuredClone(`, `Object.hasOwn(`, `.findLast(` / `.findLastIndex(`, `.toSorted(` / `.toReversed(` /
  `.toSpliced(`, `.isWellFormed(` / `.toWellFormed(`, `Array.fromAsync(`, `Object.groupBy(` / `Map.groupBy(`,
  `Promise.withResolvers(`. Syntax that fails: regex lookbehind, class static blocks, the regex `v` flag.
  A vendor bundle is not scanned.

### 1.7 Vendor libraries [code + measured]

`site/public/assets/js/vendor/` holds exactly one file, and it is a build output, git-ignored (`.gitignore:6`):

| file | size | made by | contents and licences |
| --- | --- | --- | --- |
| `vendor/pdf-local.js` | 444,797 bytes on disk in the repo; my build in the scratch copy printed "434 KB" [measured] | `scripts/build-browser-bundles.mts` (`BROWSER_BUNDLES`, `:36-42`) from `site/src-browser/pdf-local.ts`, esbuild 0.28.2, minified ESM, target es2020 | pdf-lib 1.17.1 MIT, @pdf-lib/standard-fonts 1.0.0 MIT, @pdf-lib/upng 1.0.1 MIT, pako 1.0.11 (MIT AND Zlib), tslib 1.14.1 0BSD; each licence text is in the file's leading `/*! ... */` banner (`licenseBanner`, `:123-133`) |

There is no other third-party browser code: no DOMPurify, no HTML parser, no image codec, no clipboard library.
Adding one means a second entry in `BROWSER_BUNDLES` (entry under `site/src-browser/`, output under `vendor/`), a
`FEATURE_PUBLIC_FILES` line for it (`scripts/build-site.ts:364-411`), and a test like `tests/node/client-pdf.test.ts:81-150`
(licences in the banner, "no way to send data anywhere, and no eval", size cap, same bytes on every build). Every
package in a bundle must ship a licence file or the bundler throws (`:115`).

Two candidates already in `node_modules` (exact versions are dependencies today), bundled the same way in the scratch
copy [measured, `work/_measure/build.mjs`]:
- an HTML parser + serializer (`htmlparser2` 12.0.0 MIT, `domhandler` 6.0.1 BSD-2-Clause, `domutils` 4.0.2
  BSD-2-Clause, `dom-serializer` 3.1.1 MIT, `entities` 8.1.0 BSD-2-Clause, `domelementtype` 3.0.0 BSD-2-Clause):
  **62,239 bytes minified, 25,671 gzipped** for `parseDocument` + `getOuterHTML`. It is the parser the server's PDF
  sanitiser uses (`src/pdf/template.ts:38-40`), and unlike `DOMParser` it also runs in the Node tests.
- a pure-JavaScript PNG encoder with palette reduction (`@pdf-lib/upng` 1.0.1 MIT, with its own pako):
  **71,590 bytes minified, 24,158 gzipped**. `UPNG.encode([rgba], w, h, 256|64|16)` returned palette PNGs (colour
  type 3) in Node [measured, `work/_measure/upng-try.mjs`]. It needs no WebAssembly, which the CSP forbids (section 4).

The Worker's own codecs (`@jsquash/jpeg`, `@jsquash/webp`, `@resvg/resvg-wasm`) are WebAssembly: usable in the Worker,
**not in a page** under today's CSP.

### 1.8 CSS: what exists, to reuse without restyling

Note: the phrase "Don't restyle anything" is not in the repository [code: grep of README.md, GO-LIVE.md, docs/]. The
closest written rules are the owner's "no new icons" (README.md:1527) and the practice that a feature-only stylesheet
uses only the tokens of site.css (`chart-maker.css:1-9`, `office-pdf.css:1-4`). Treat the list below as the palette.

Files (`site/public/assets/css/`): `site.css` 1,884 lines (every page), `chart-maker.css` 120, `ai-tools.css` 51,
`og-platform.css` 41, `office-pdf.css` 7, `dashboard.css` 290, `dashboard-bulk.css` 92, `dashboard-ai.css` 30,
`noscript.css` 5. The index of site.css is its own header comment (`site.css:8-33`).

| need | classes / markup (site.css line) |
| --- | --- |
| page frame | `.container`, `.section`, `.section-alt`, `.page-top`, `.section-head`, `.section-foot`, `.eyebrow`, `.lead`, `.muted`, `.hint`, `.stack`, `.cluster`, `.visually-hidden`, `.link-arrow` (258-306) |
| buttons | `.btn`, `.btn-primary`, `.btn-secondary`, `.btn-ghost`, `.btn-danger`, `.btn-sm`, `.btn-block`; `[disabled]`, `[aria-disabled='true']`, `[aria-busy='true']` (spinner) (422-464) |
| fields | `<label class="field"><span class="label">Text</span><input class="input"></label>`; `.select`, `.textarea`, `.textarea-short` (1522), `.code-input` (mono, for HTML source), `.field-error`, `[aria-invalid='true']`; hint inside a field: `<span class="hint" id="x-hint">` with `aria-describedby` (466-503) |
| checkbox / radio | `<label class="check"><input type="checkbox"> Text</label>` (505-531) |
| segmented control | `<div class="segmented"><label><input type="radio" name="theme" value="light" checked><span>Light</span></label>...</div>` (533-556) |
| thumbnail picker | `.thumbs` / `.thumb` (radio group of small pictures; `aspect-ratio: 1200/630`) (558-579) |
| tabs | `<nav class="tabs"><a class="tab" aria-current="page">` or `<button class="tab" aria-selected="true">` (581-600); used by the dashboard (`dashboard.js:59-63`). No tool page uses tabs yet |
| cards | `.card`, `.card-pop` (tangerine shadow; every tool form uses `card card-pop`), `.card-quiet` (602-611) |
| tables | `.table-wrap` > `<table>`, `.table-caption` (611-634) |
| badges | `.badge`, `.badge-accent`, `.badge-ok`, `.badge-warn`, `.badge-danger` (636-652) |
| messages | `.alert` + `.alert-info` / `.alert-ok` / `.alert-warn` / `.alert-danger`; errors are `role="alert" tabindex="-1" hidden` and get focus (654-664) |
| **meter** | `<progress class="meter" value="40" max="100">`, `.meter-warn`, `.meter-danger` (666-682). The ready-made size meter |
| dialog | `<dialog class="modal">` with `.modal-header/.modal-body/.modal-footer` (684-705); `showModal` needs a guard (Safari < 15.4) |
| empty state | `.empty` (707-715) |
| toasts | one fixed `.toast-region` (`role="status"`) holding `.toast`, `.toast-ok`, `.toast-danger` (717-739). Defined; only the dashboard uses it |
| code + copy | `<div class="code-block" data-lang="html"><button class="copy-btn" type="button" data-copy>Copy</button><pre><code>...</code></pre></div>` (741-789); `site.js` does the copying |
| stepper | `<ol class="stepper"><li class="is-done">..</li><li aria-current="step">..</li></ol>` (791-832) |
| tool form (one input + button) | `.tool-form`, `.tool-row`, `.tool-verify`, `.tool-widget` (Turnstile) (1381-1387) |
| result blocks | `.tool-results`, `.tool-block`, `.tool-block-head`, `.tool-split` (2 columns: main + aside), `.verdict[data-tone=ok|warn|fail]` with `.verdict-title/.verdict-text/.verdict-meta` (1389-1405) |
| checklist | `<ul class="checklist"><li class="cl-item cl-pass|cl-warn|cl-fail">` with `.cl-icon/.cl-body/.cl-title/.cl-detail/.cl-fix` (1464-1478). Ready-made for "what makes this signature heavy" findings |
| facts list | `<dl class="facts">` (`dt` mono label, `dd` value), `.facts-card`, `.facts-img` (1480-1486) |
| preview mock-ups | `.previews`, `.pv`, `.pv-head`, `.pv-name`, `.pv-approx` ("Approximate preview" tag), `.pv-screen` (1407-1462) |
| copy below a tool | `.tool-about`, `.tool-columns` > `.prose` (1492-1499); FAQ: `.faq-grid`, `.faq`, `<details class="faq-item">`; CTA: `.cta-band`, `.cta` |
| long forms | `.pdf-form`, `.pdf-form-head`, `<fieldset class="pdf-group"><legend>`, `.pdf-grid`, `.pdf-grid-4`, `.field-wide`, `.pdf-code` (two code boxes side by side), `.pdf-actions`, `.pdf-result` (1510-1575) |
| file picker | `<div class="drop-zone" id="drop-zone"><input class="visually-hidden" id="file-input" type="file" accept="..." multiple><label class="drop-label" for="file-input"><span class="drop-title">Drop images here</span><span class="btn btn-secondary">Choose images</span><span class="hint">...</span></label></div>`; `.is-dragging`; list `<ol class="file-list">` of `.file-item` (`.file-position`, `.file-thumb` 48 px, `.file-meta` > `.file-name` + `.file-detail`, `.file-buttons`); `.local-options` (4-column option grid), `.local-actions`, `.local-summary`, `.local-result`, `.local-api` (1577-1643) |
| two-column tool with sticky preview | only in `chart-maker.css`: `.chart-form` (grid areas head/data/options | preview), `.chart-preview` (sticky), `.chart-frame`, `.chart-status`, `.chart-actions`, `.chart-json` (`<details>` with a `<pre>`). These classes belong to the charts feature's stylesheet, which a build without `charts` does not publish: a signature page cannot rely on them; it needs the same few layout rules in its own `styles:` file |

A new stylesheet is allowed and is the pattern (`styles: <name>`, listed in `FEATURE_PUBLIC_FILES`). The preview area
of a signature (white "email paper" box, the iframe's size) has no existing class; that small part is new layout, not a
restyle.

---

## 2. The catalogue, the pictogram, the home page, the hub, the sitemap, JSON-LD

### 2.1 `site/tools.catalog.ts` [code]

One entry in `TOOLS` (`:120-505`); its place in the array is its place in its column. Fields and the limits the test
enforces (`tests/node/home-tools.test.ts:157-175`):

| field | rule (test line) |
| --- | --- |
| `id` | unique, `/^[a-z][a-z0-9-]*$/` (160); printed as `data-tool` |
| `name` | **<= 22 characters** (165). "Email signature generator" = 25, too long. Fits: "Email signature maker" (21), "Email signatures" (16), "Signature generator" (19) |
| `short` | optional; must be shorter than `name` (169); **the phone name (`short ?? name`) <= 16 characters** (170). "Email signature" = 15 |
| `description` | **<= 28 characters**, no final `.` or `!`, **no digit** (167-168); "one line, no full stop ... what the tool does today, in every build that publishes it. No numbers about plans, prices or limits" (catalog header `:17-19`) |
| `href` | `/^\/(tools|docs)\/[a-z0-9-]+(#[a-z-]+)?$/` (171) |
| `category` | one of `images`, `pdf`, `ai`, `automation` (`TOOL_CATEGORIES`, `:85-90`; titles pinned at `home-tools.test.ts:1261`) |
| `label` | `free` (no cost, no account), `credits`, `both` (free page plus an API that uses credits). "It must be true" (`:24-30`) |
| `features` | every feature that must be on for the tile; each must be in `FEATURES` (172) |
| `freeNeeds` | optional build setting without which the tool is labelled `credits` |
| `keywords` | lower case, trimmed (173); searched by substring |
| `icon` | a key of `TOOL_ICONS` |
| `pages` | other `/tools/...` pages that are the same tool (no tile of their own) |

There are four columns and no "Email" column. The existing "Email images" tile (`id: 'email-images'`, icon `envelope`,
`:219-229`) is in `images`. Which column the signature tool joins is a decision; a fifth category would change
`TOOL_CATEGORIES`, `TOOL_CHIPS`, the pinned titles (`home-tools.test.ts:1261-1262`), the pinned column order
(`:549`, `:577`) and the grid CSS (`site.css:1741-1752` has `--tool-cols` up to 5 = Featured + 4).
The Images & previews column is already the longest (12 tiles) and already runs below the first screen at 1366 x 768,
which the owner accepted on 2026-12-01 for "the last three Images tiles" (README.md:349-352).

What the build does with an entry (`scripts/tools-site.ts`): a tile is printed only when every feature is on **and**
the page behind `href` is built as launched (`publishedTools`, `:35-39`); columns, chips and their counts follow
(`toolGridHtml :143-172`, `toolChipsHtml :178-189`); the search text is name + short + description + keywords + label
text + column title, lower-cased (`searchText :68-75`).

Search is substring matching (`site/public/assets/js/tool-finder.js:18-19`), and these exact result lists are pinned
(`home-tools.test.ts:729-750`): `'  JOIN   pdfs '`, `'merge pdf'`, `'twitter'`, `'zapier, make'`, `'office'`,
`'office pdf'`, `'docx'`, `'excel'`, `'xlsx'`, `'excel spreadsheet'`, `'pptx'`, `'powerpoint presentation'`,
`'slides'`, `'pants'`, `'roblox pants'`, `'pants template'`, `'roblox pants template'`, `'trousers'`. A signature
entry whose name, description or keywords contain any of those words changes a pinned list. **"office" (as in
"Office 365") and "twitter" are the likely accidents.**

### 2.2 The pictogram [code]

- Lives in `site/tool-icons.ts` (`TOOL_ICONS`, `:14-79`): each value is the inside of
  `<svg viewBox="0 0 24 24">`, drawn by `site.css:1793-1807` (`.tool-ico`) with a 2 px stroke in the text colour and
  no fill. Three classes only: `a` (accent stroke), `af` (accent fill, no stroke), `k` (filled with the tile surface,
  to cover what lies under).
- Rules: "our own drawings of neutral things ... No icon here is, or may imitate, the logo or mark of another company
  or app" (`:11-12`); "One pictogram per tool"; the two named exceptions are the three office tiles sharing `convert`
  and the two Roblox template tiles sharing `shirt-template` (`site/tools.catalog.ts:41-45`).
- Tests that pin it (`tests/node/home-tools.test.ts:177-193`): every icon matches
  `/^(<(rect|path|circle)\b[^>]*\/>)+$/`; contains none of `href`, `url(`, `<image`, `<text`, `<use`, `style=`; every
  class is one of `a`, `af`, `k`; and for every icon in use, its users are exactly `[the one tool]` unless the icon is
  in the `SHARED` map (`:186`).
- `envelope` is taken by `email-images`. So **the signature tool needs one new pictogram**. Adding it = one new key
  in `TOOL_ICONS` (rect/path/circle only, e.g. an envelope or a card with a pen stroke), named in the catalogue entry.
  No test list of icon names exists, so nothing else changes. The owner said "no new icons" on 2026-12-12 about the
  office and Roblox tiles; a new tool is a different case, but it is worth one line in the proposal.

### 2.3 Home page, hub, footer, pricing [code]

- Home page (`site/pages/index.html`): nothing to edit; `[[> tool-chips]]`, `[[> tool-grid]]`, `[[> tool-itemlist]]`
  are generated. Its title, description and h1 are pinned and say nothing about email
  (`home-tools.test.ts:668-708`, `:455-460`).
- Tool hub `/tools` (`site/pages/tools.html`, `feature: previews`): a hand-written list. A free tool is added as a
  block:
  ```html
  <!-- feature:signature -->
  <div class="tool-block">
  <div class="tool-block-head"><h2>Email</h2></div>
  <dl class="rules">
  <div>
  <dt><a href="/tools/email-signature">Email signature generator</a></dt>
  <dd>...</dd>
  </div>
  </dl>
  </div>
  <!-- /feature:signature -->
  ```
  Tests on the hub: (a) `tests/node/preview-pages-draft.test.ts:1077-1110` reads every file in `site/pages/tools/` and
  demands its link on the hub of a build with only `previews, toolkit, localpdf, pdf`; pages of other features are
  taken out of that check by name (charts, the AI pages, the office pages, `:1085-1101`), so **a new feature's page
  must be added to that exclusion** and its hub link tested in the tool's own test file. (b) The hub is one of that
  file's "drafts": every `<p>`, `<li>`, `<dd>`, `<td>` on it that names one of
  `X|Twitter|LinkedIn|Slack|Discord|WhatsApp|Facebook|Meta|Apple|iMessage|Telegram` (`:93`) must carry `data-own`,
  and must contain **no digit** (`:341-355`). "Apple Mail" trips it; "Gmail" and "Outlook" are not in the list.
  (c) `home-tools.test.ts:348-359`: everything the hub lists must have a tile whose label says it has a free page.
- Footer (`site/partials/footer.html:93-116`): tool links per feature. Optional. Any footer change alters every page
  and the published `assets/partials/footer.html`; `production-site.test.ts` compares pages "without footer" and pins
  the footer's tool links.
- Pricing (`site/pages/pricing.html:67-69`): one line per family of free tools, for example
  `The free Merge PDF and Image to PDF tools run in your browser: no account, the files are not uploaded, and nothing is counted.`
  inside `feature:localpdf`. Optional.

### 2.4 Sitemap, robots, JSON-LD [code]

- `sitemap.xml` is made from built, indexed pages (`renderSitemap`, `scripts/build-site.ts:1563-1566`). A page with a
  feature that is off is not built, so not listed. `noindex: true` keeps a page out and adds the robots meta tag.
- `robots.txt` (`site/public/robots.txt`) disallows `/dashboard /login /api/ /auth/ /playground/` only.
- JSON-LD exists in one place: the home page's schema.org `ItemList` of the printed tiles
  (`toolItemListHtml`, `scripts/tools-site.ts:209-229`), a `<script type="application/ld+json">` data block, which
  the CSP does not treat as script. A new tool appears in it automatically. No tool page has JSON-LD of its own
  (grep), and `tests/node/site.test.ts:153` pins "exactly one such block on index.html, zero elsewhere" for the plain
  build. A `FAQPage` or `SoftwareApplication` block on the tool page would be new ground and must stay true ("only
  true claims").

---

## 3. Feature switches

### 3.1 What exists [code]

- `export const FEATURES = ['pdf', 'batch', 'toolkit', 'linkcards', 'email', 'previews', 'integrations', 'localpdf', 'apidocs', 'charts', 'ai', 'whop', 'office'] as const;`
  (`scripts/build-site.ts:317`). Note `email` is taken: it is "personalized email images", not signatures.
- `SITE_FEATURES` is a comma list; an unknown name stops the build (`siteFeatures`, `:419-443`). Dependencies are
  coded there (`batch`/`toolkit` need `pdf`; `localpdf` needs `toolkit` or `apidocs`).
- `FEATURE_PUBLIC_FILES` (`:364-411`): files of `site/public` copied only with their feature. Anything not listed is
  copied into **every** build, production included.
- The plain build (`npm run build:site`, `npm run dev`, `npm test`, `npm run smoke`, `npm run check:golive`) has every
  feature off.
- Deploy scripts (`package.json`):
  - `deploy:staging`: `SITE_FEATURES=pdf,batch,toolkit,linkcards,email,previews,integrations,localpdf,apidocs,charts,ai,whop,office SITE_PDF=on SITE_AI_FREE_PREVIEWS=on npm run build:site && wrangler deploy --env staging`
  - `deploy:production`: `npm run check:golive && SITE_FEATURES=previews,localpdf,apidocs,whop,linkcards,charts,integrations,pdf,batch,toolkit,email,ai,office SITE_PDF=on SITE_AI_INDEX=on SITE_WEB_RISK=off SITE_AI_FREE_PREVIEWS=off npm run build:site && wrangler deploy --env production`
- Worker switches (`FEATURE_FLAGS`, `src/config.ts:667-675`: `BATCH_ENABLED`, `PDF_TOOLKIT_ENABLED`,
  `LINK_CARDS_ENABLED`, `EMAIL_FIELDS_ENABLED`, `CHARTS_ENABLED`, `AI_ENABLED`, `OFFICE_ENABLED`) exist only for
  features with server routes. `previews`, `localpdf`, `integrations`, `apidocs` have none. A purely in-browser
  signature tool needs **no Worker switch, no wrangler.toml change, no secret, no migration**.

### 3.2 Adding a feature named `signature` (free, in-browser), staging only

Files to change, with what each needs:

1. `scripts/build-site.ts`
   - `:317` add `'signature'` **at the end** of `FEATURES` (the staging script must equal `FEATURES.join(',')`, see 3).
   - `:18-19` (header comment list) and `:293-316` (doc comment) describe each feature; add a paragraph.
   - `:364-411` `FEATURE_PUBLIC_FILES`: the page script(s), stylesheet, any vendor bundle, any image.
   - `:801` add the new tokens module to the list, if the page prints numbers.
   - `siteFeatures` only if a dependency is wanted (for example the hub exists only with `previews`).
2. `package.json`: append `,signature` to `SITE_FEATURES` of `deploy:staging` only.
3. Tests that pin the lists (each must be edited on purpose; lines are today's):
   - `tests/node/site-features.test.ts:125` exact `FEATURES` array; `:498` `deploy:staging` must be exactly
     `` `SITE_FEATURES=${FEATURES.join(',')} SITE_PDF=on SITE_AI_FREE_PREVIEWS=on npm run build:site && wrangler deploy --env staging` ``;
     `:520-522` the exact `deploy:production` string (unchanged while staging-only).
   - `tests/node/helpers/production-switches.ts:42-44`: `STAGING_ONLY_SITE_FEATURES = ['signature']`,
     `STAGING_ONLY_TOOLS = ['<tool id>']`, `STAGING_ONLY_PAGES = ['tools/<page>.html']`. `stagingAsProduction()`
     (`:47-50`) then removes the feature wherever a test compares staging with production
     (`ai-site.test.ts:44`, `charts-site.test.ts:43`, `production-site.test.ts:442-444`).
   - `tests/node/home-tools.test.ts`: `:304` staging has every feature (holds by itself once the script is updated);
     `:484` exact production feature list (unchanged); `:518` `expect(STAGING_ONLY_TOOLS).toEqual([])`; `:519`
     `ids(production)` equals `ids(staging)`; `:584-585` "no tool whose feature is off in production"; `:1293-1303` the
     list of tool pages that are new since the fixture `tests/node/fixtures/tool-pages-before-hub.json` (add
     `site.features.signature ? [...] : []`); the search pins `:729-750`.
   - `tests/node/production-site.test.ts`: `:467` `expect(STAGING_ONLY_SITE_FEATURES).toEqual([])`; `:468`
     `FEATURES.filter(not in production)` equals `[]`; `:469-472` what earlier builds lacked (`['office']`,
     `['ai','office']`, ...: each gains `'signature'`); `:479` staging keeps every feature; `:766-793` staging equals
     production page for page (through `stagingShared`; `:769-771` pin `STAGING_ONLY_PAGES` empty and
     `staging.files` equal to `stagingShared.files`).
   - `tests/node/whop-site.test.ts:69` `const STAGING_ONLY: readonly Feature[] = [];` and `:427-430`.
   - `tests/node/preview-pages-draft.test.ts:1085-1101` the hub exclusion list (section 2.3).
   - `tests/node/legal-pages.test.ts:542`, `:852-872` exact lists of `updated.<feature>` front-matter lines, and
     `:775-900` the "Last updated" dates per build, **only if** Terms or Privacy get a `feature:signature` block with a
     date; `tests/node/whop-site.test.ts:366-380` the same dates.
   - `tests/node/production-docs-claims.test.ts`, `v3-site.test.ts`: read them when a docs page or legal text changes.
   The exact pattern for all of this is the diff of commit `d77d680` (run from the git root:
   `git show d77d680 -- linktocard/tests/node linktocard/package.json`).
4. Docs that keep tables of features: `README.md` "Build-time settings for the site" (`:744-769`, the `SITE_FEATURES`
   paragraph), "Status, stated plainly" (top), "Changelog" (`:1509`), "Layout" (`:5121`), "Licences and attribution"
   (`:5086`, if a bundle is added); `GO-LIVE.md` a new section after 21 (section 21 is the model: state line, what it
   adds, how staging gets it, how production would get it, the way back).
5. `scripts/check-deploy.mjs`: nothing is required. Its public page list (`:135-136`) is fixed and does not include
   tool pages. The office precedent added an option (`--office on|off`, `:33-54`, `:113-132`) that checks the three
   pages answer 200 or 404; the same for `--signature on|off` is optional, and then `tests/node/check-deploy.test.ts`
   (usage string pinned at `:251`) changes with it.
6. `npm run check:golive` (`checkGoLive`, `scripts/build-site.ts:1893-1930`): renders the **plain** build and checks
   placeholders, the billing provider against the `whop` feature, wrangler.toml reads and the Turnstile key. A new
   free feature does not touch it. One thing to know: `isDeployBuild` (`:1804-1814`) treats a build as a deploy build
   only when its feature set equals one of the two deploy scripts exactly.
7. `scripts/smoke.mjs`: builds the plain site and starts `wrangler dev`; it reads pages
   `'/', '/tools/share-card-builder', '/pricing', '/terms', '/privacy', '/refund', '/contact', '/login', '/dashboard'`
   (`:40`). A page behind a feature is not in that build; nothing to change for an in-browser tool. A new server route
   would get a check there, as the others have.
8. `openapi.yaml`: untouched unless a `/v1` route is added.

### 3.3 Staging but not production

That is exactly the state office files to PDF were in from 2026-12-10 to 2026-12-12: the feature in `deploy:staging`
only, the three `STAGING_ONLY_*` constants filled, production's pins unchanged. Staging is
`https://linktocard-staging.names-on-base.workers.dev` (`wrangler.toml:181`). The practice recorded in GO-LIVE.md
section 21 is to also check staging "built with `deploy:production`'s `SITE_*` variables plus the new feature", so the
wording production would get is what is reviewed. Production gets the feature by adding it to `deploy:production`,
emptying `STAGING_ONLY_*`, moving the pins, and only on the owner's words (GO-LIVE.md 11c, `:832-850`).

To see the page locally: `SITE_FEATURES=signature npm run build:site && npx wrangler dev` (add `previews` to see the
hub entry). `npm run dev` alone builds without it.

---

## 4. The Content-Security-Policy and what it means for this tool

The header, for every static page (`site/public/_headers`):

```
Content-Security-Policy: default-src 'self'; script-src 'self' https://cdn.paddle.com https://challenges.cloudflare.com https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline' https://*.paddle.com; img-src 'self' data: blob: https://*.paddle.com; font-src 'self'; connect-src 'self' https://*.paddle.com https://cloudflareinsights.com; frame-src https://*.paddle.com https://challenges.cloudflare.com; form-action 'self' mailto:; base-uri 'self'; object-src 'none'; frame-ancestors 'none'
```
plus `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`.
The whole line is pinned by `tests/node/whop-site.test.ts:811`; `legal-pages.test.ts:726-747` pins that script-src has
no `'unsafe-inline'` and that analytics added "no other new source"; `site-features.test.ts:244` pins the `frame-src`
value. **Loosening the policy is an owner decision and would fail these tests on purpose. Nothing below proposes it.**

What the specification says, and what Chromium did. I served a test page with exactly this header from a local
server and drove headless Chromium 157.0.8103.78 [measured; `csp-chromium.json`]:

| question | spec reading | measured |
| --- | --- | --- |
| Does `<iframe srcdoc>` load although `frame-src` lists only Paddle and Turnstile? | `frame-src` checks the URL a frame navigates to; a `srcdoc` document is not fetched, and it inherits the embedder's policy | **Yes, it loads**, with `sandbox="allow-same-origin"`, `sandbox=""`, `sandbox="allow-scripts allow-same-origin"` and with no sandbox. `X-Frame-Options: DENY` and `frame-ancestors 'none'` do not stop it |
| Which images load inside the srcdoc preview? | inherited `img-src 'self' data: blob:` | `data:` yes; same-origin `/img.png` yes (base URL of `about:srcdoc` is the page's URL); `blob:` yes with `allow-same-origin`, **no with `sandbox=""`** ("Not allowed to load local resource": the opaque origin cannot read the page's blob); `https://example.com/x.png` and `http://...` **blocked**, with a console error naming img-src |
| Inline styles inside the preview? | `style-src 'unsafe-inline'` | `style="..."` attributes and a `<style>` block both applied (computed colours read back) |
| Can a script inside the preview run? | sandbox without `allow-scripts` forbids; the inherited `script-src 'self'` forbids inline script anyway | never ran: blocked by the sandbox in A and B, and by the inherited CSP in C (`allow-scripts`) and D (no sandbox) |
| Can the page measure the preview? | same-origin access needs `allow-same-origin` | with `sandbox="allow-same-origin"` the page read `contentDocument`, computed styles, `scrollHeight` (117) and each image's `naturalWidth`; with `sandbox=""` `contentDocument` is null |
| `<iframe src="blob:...">` or `src="data:text/html,..."`? | not in `frame-src` | both blocked (`frame-src` violation) |
| WebAssembly? | needs `'wasm-unsafe-eval'` or `'unsafe-eval'` in script-src; neither is present | **blocked**: `CompileError ... violates the following Content Security policy directive because 'unsafe-eval' is not an allowed source`, violation `script-src` / `wasm-eval` |
| `fetch()` to another host? | `connect-src 'self'` (+ Paddle, Cloudflare Insights) | blocked (`connect-src` violation) |
| `fetch('data:...')`, `fetch('blob:...')`? | data: and blob: are not in connect-src | **both blocked** ("Refused to connect"). The usual `fetch(dataUrl).then(r => r.blob())` trick does not work here. Decode base64 with `atob`, read files with `Blob.arrayBuffer()` (worked) |
| a remote `<img>` in the page itself? | img-src | blocked |
| re-encoding images | canvas is not a CSP matter | `canvas.toBlob`: PNG, JPEG and WebP encoded; AVIF fell back to PNG. `createImageBitmap`, `OffscreenCanvas`, `CompressionStream` exist in Chromium. Not measured: Safari and Firefox (Safari is known to lack WebP encoding from canvas [inferred, not checked here]); always read `blob.type` back |
| rich-text copy | not a CSP matter; needs a secure context and a user gesture | `navigator.clipboard.write([new ClipboardItem({'text/html': ..., 'text/plain': ...})])` succeeded with the clipboard permission granted; reading it back returned the same table with a `<tbody>` added and the inline styles kept. `document.execCommand('copy')` called by the page on a selection inside the sandboxed frame returned `false` in this headless run (no user gesture): not a result to rely on either way |

Consequences for the design [inferred from the above]:
- The live preview can be a script-created `<iframe sandbox="allow-same-origin" srcdoc="...">`: isolated styles (the
  site's CSS cannot leak into the signature, the signature's cannot leak out), no script execution, measurable height.
- **In the preview and in the size meter, images must be bytes the page already holds**: files the visitor picked or
  dropped (shown as `blob:` or `data:` URLs), or files of this site. A signature pasted with
  `<img src="https://cdn.example.com/logo.png">` will show a broken image and its byte size cannot be read in the
  browser. The page can still count the HTML's own bytes, list each remote image URL, and ask for the file.
- No WebAssembly codec (MozJPEG, OxiPNG, libimagequant, AVIF) in the page. Available without any policy change:
  canvas resize and re-encode to JPEG/WebP/PNG, and pure-JS PNG palette reduction (UPNG, section 1.7).
- The only way to read a remote image is a same-origin server route (section 5.1). The Open Graph checker does this
  for the one image a checked page names: "so the page can show remote images while the site CSP keeps img-src 'self'"
  (`src/routes/tools.ts:8-10`).
- Web Analytics: Cloudflare injects its script into every HTML page (`_headers` comment; privacy policy section 2
  "Website statistics"). The in-browser pages therefore say "your files are not uploaded", never "this page makes no
  request".

---

## 5. Server pieces that could be reused

### 5.1 Safe outbound fetch [code]

Two guarded fetchers share one set of address rules:

- `src/render/proxy.ts` (template images for cards): `fetchRemoteImage(url, options)` (`:669-690`).
  http/https only, default port only, no credentials in the URL, blocked host names and IP literals
  (`checkUrl :244-268`, `isBlockedHostname :236-242`, `BLOCKED_IPV4 :112-127` plus IPv6 rules), every host resolved
  over DNS-over-HTTPS at `https://cloudflare-dns.com/dns-query` with a 1.5 s timeout and failing closed
  (`resolveHostViaDoh :326-341`, `assertResolvesPublic :343-363`), redirects followed by hand with the same checks on
  every hop (`fetchFollowingRedirects :548-579`), limits from `LIMITS` (`src/config.ts:53-107`):
  `maxImageBytes` 2 MB, `maxImagePixels` 4,000,000, `imageFetchTimeoutMs` 4000, `imageMaxRedirects` 3. Accepts PNG,
  JPEG, GIF, WebP by content-type **and** by sniffed bytes; returns a `data:` URI with `bytes`, `width`, `height`;
  WebP is converted to PNG. User-Agent `LinkToCard-ImageFetcher/1.0 (+https://linktocard.com/docs)`.
- `src/inspect/fetch.ts` (the Open Graph checker): `guardedFetch(start, { method, accept, httpsOnly, maxRedirects, signal }, deps)`
  (`:160-196`), `withBudget(ms, work, onTimeout)` (`:202-221`), `readBody(response, { maxBytes, ... })` (`:257`),
  `vetUrl` (`:97`) which also refuses the Worker's own API paths (`:117-...`), and `defaultFetchDeps(own)` which reads
  our own pages from static assets instead of the network (`:58-86`). User-Agent `LinkToCardBot/1.0 (+https://linktocard.com/bot)`.
- `src/inspect/image.ts`: `probeImage(url, options)` (`:130-194`) does HEAD then GET under one time budget and returns
  `{ url, status, content_type, bytes, width, height, aspect_ratio, response_ms }` without throwing. Limits from
  `INSPECT` (`src/config.ts:137-180`): `imageTimeoutMs` 5000, `imageMaxBytes` 8 MB, `maxRedirects` 3. **This is the
  ready-made "how heavy is this remote image" function.**
- `src/routes/tools.ts` (free, public, no session): `GET /api/tools/og-check?url=` and
  `GET /api/tools/og-check/{id}/image|favicon`. The two image routes "never take a URL": they fetch only what an
  unexpired check recorded (`:93-100`), stream at most `INSPECT.proxyMaxBytes` 5 MB within 5 s, allow only raster types
  (`PROXY_TYPES :37-46`, no SVG), and answer with `cache-control: public, max-age=600`,
  `content-security-policy: default-src 'none'`, `cross-origin-resource-policy: same-origin` (`:81-90`).
- Limits of the free checker (`src/inspect/limits.ts`): counters are rows of the D1 table `tool_usage`
  (`bumpCounter :22-31`, atomic upsert; bucket text + expiry), 20 uncached checks per client per clock hour
  (`publicChecksPerHour`), Turnstile from the 6th (`turnstileAfterChecks` 5, only when `TURNSTILE_SECRET_KEY` is set),
  120 proxied image fetches per client per hour (`enforceProxyLimit :103-114`). A client is an IPv4 address or an
  IPv6 /64 (`clientIp`, `src/lib/rate-limit.ts:107-111`).
- Known gap, written in both files: DNS rebinding (the name is resolved again by `fetch`).
- `src/routes/og.ts` is the signed card URL route (`/v1/og/...`), not a fetcher; `src/lib/images.ts` is the card
  render service (cache key, R2 lookup, quota, render, charge, store). Neither fetches a visitor URL itself; they call
  `createImageFetcher` (`src/lib/images.ts:287-...`, `src/render/proxy.ts:693`).

What does not exist: a public route that takes an arbitrary image URL and returns its size or bytes. A "measure my
existing signature's remote images" step would be a new route under `/api/tools/` built from `probeImage` +
`bumpCounter` (no migration: `tool_usage` exists since `0005_og_checks.sql`), with `requireSameOrigin`, a per-client
hourly cap, optional Turnstile, and a place in `RATE_LIMITS`/docs only if it uses a Cloudflare limiter. It is a
decision because (a) it turns "everything stays in your browser" into "the image addresses in your signature are
sent to our server, which requests them", which the page, the Terms' checker paragraph and the privacy policy must
say, and (b) it is an open fetch endpoint that needs the abuse rule the checker has (Terms section 4, "use the Open
Graph checker to probe, scan or map systems...").

### 5.2 The HTML sanitiser in `src/pdf` [code]

`src/pdf/template.ts` (902 lines; header `:1-37`), with `src/pdf/css.ts` (424 lines) for CSS. It parses with
`htmlparser2` and works on the tree, "never on the HTML source". What it removes:
- with their content: `<script>`, `<noscript>`, `<template>`, `<iframe>`, `<frame>`, `<frameset>`, `<object>`,
  `<embed>`, `<applet>`, `<param>`, `<base>`, `<meta>`, `<link>`, `<portal>`, `<fencedframe>`, `<xmp>`, `<noembed>`,
  `<noframes>`, `<plaintext>`, `<source>`, `<track>`, `<video>`, `<audio>`, also inside `<svg>`; SVG animation
  elements;
- every `on*` attribute; every URL-bearing attribute except `<img src>` and link targets (`srcset`, `poster`,
  `background`, `action`, `formaction`, `ping`, ...); `src` anywhere but `<img>`;
- link targets other than `http(s):`, `mailto:`, `tel:` and `#id` (so `javascript:` never survives);
- `<img src>` must be http(s) or a `data:image` URI; an empty one is dropped;
- CSS: `@import` and external `@font-face` refused, `url()` inlined (`src/pdf/css.ts`).
It is Worker code tied to `LIMITS`, `PDF`, `ApiError` and the PDF template language (`{{key}}` sections), so it is a
rule book to copy rather than a module to import into a page. Note what a signature needs differently: the
`background` and `bgcolor` attributes, `<font>`, `<center>` and VML/conditional comments are normal in email HTML and
the PDF sanitiser drops `background`.

### 5.3 R2 storage and public serving [code]

One bucket (`BUCKET`; `linktocard-dev` / `-staging` / `-production`). Key prefixes and who cleans them
(`src/lib/cleanup.ts:127-128`, `accountPrefixes`): `r/{userId}/` rendered cards and PDFs, `f/{userId}/` fonts,
`ai/u/{userId}/` an account's AI files, `ai/free/` free previews.

| what | key | row | expiry | served at | cache headers |
| --- | --- | --- | --- | --- | --- |
| rendered card | `r/{userId}/{cacheKey}.{png|jpg|webp}` (`renderR2Key`, `src/lib/images.ts:321`) | ledger row in `renders` | `customMetadata.expiresAt` = plan's cache days (Free 7, Starter 30, Pro 90; `src/billing/plans.ts:61,75,89`); read as absent once past (`readStoredImage :343-371`) | `GET /i/{userId}/{cacheKey}.{ext}` (`src/routes/images.ts:65-85`); the 256-bit key is the capability; 403 when the owner is suspended | `public, max-age=min(86400, time left)`, ETag, `cross-origin-resource-policy: cross-origin` (`src/lib/http.ts:140-164`, `HTTP_CACHE.imageMaxAgeSeconds` 86,400) |
| AI image (cover, QR, clothing) | `ai/u/{account}/{id}.{ext}` (`src/ai/storage.ts:1-6`) | `ai_assets` (migration 0009) | **`expires_at NULL` for paid covers and QR codes: "kept until the owner deletes it or the account goes"**; uploads, backgrounds and free previews expire | `GET /i/ai/{id}.{png|jpg|svg}` and `/i/ai/{id}-display.jpg` (`src/routes/images.ts:31-40`, `findServedAsset`, `src/ai/storage.ts:504-528`); served "whatever AI_ENABLED says" | `public, max-age=86400` at most (`assetHeaders :480-495`); SVG gets its own CSP header |
| uploads (logo, reference) | `ai/u/...` | `ai_assets` kind `logo`/`reference` | `AI.uploadTtlMs`, or kept while a brand preset uses them | **never served** ("Uploads and backgrounds are private", `:57`) | - |
| fonts | `f/{userId}/{fontId}` | `fonts` | with the account | not served | - |

Uploads today (`POST /api/ai/uploads`, `src/routes/ai.ts:265-280`; `createUpload`, `src/ai/service.ts:1763-1805`):
multipart, `requireOwnOrigin` (Origin header must be the site's), signed in, PNG or JPEG only, logo <= 300 KB and
<= 1024 px a side (`AI.uploads`, `src/config.ts:1392-1401`), a required `rights_confirmed=true` field, refused with
402 unless the account is on a paid plan or holds usable top-up images (`assertMayUpload :460-471`), counted per
account per day, and **checked by a Workers AI model that refuses faces, people, documents and nudity**
(`checkUpload`, `src/ai/checks.ts:221-249`). The file name is never stored. A signature headshot is a face: this
upload path would refuse it, and Terms section 4b promises that an uploaded logo "shows no person, no face".

Deletion: an owner deletes one image with `DELETE /api/ai/assets/{id}` (`src/routes/ai.ts:334-343`); the daily
cleanup (03:17 UTC run of the hourly cron, `src/index.ts:169-180`, `src/lib/cleanup.ts`) deletes expired rows with
their objects; account deletion empties the three prefixes. Suspension takes stored files offline at the next request
not served from a cache; edge and browser copies live up to 24 hours (README "Known gaps", `:1381-1383`).

Signed URLs (`src/lib/signed-url.ts`, HMAC-SHA256 with a per-site secret) authorise **rendering** a card or PDF from
parameters. Stored files are not signed: the long random id is the capability.

Abuse reports: `POST /api/tools/ai/report` (`src/routes/ai.ts:188-193`, `reportAbuse`, `src/ai/service.ts:1811-1840`):
public, same-origin JSON `{ url_or_id, reason, email? }`, 10 per client per UTC day (`AI.abuse`, `src/config.ts:1442-1452`),
a row in `ai_abuse_log` kept 90 days, and an email to the support address. It belongs to the `ai` feature (the router
is behind `AI_ENABLED`). Certificates have their own "Report this certificate" link. Nothing generic exists.

What this means for hosted signature images [inferred]:
- A signature image must stay up for years (old emails keep pointing at it) and be cacheable by mail clients and
  image proxies. Today's longest `max-age` is one day and every non-AI object expires with the plan's cache days.
- Option 1, **no migration**: R2 only. Keys `sig/{userId}/{id}.{ext}` with `customMetadata` (bytes, width, height,
  created), list with `bucket.list({ prefix })` (the cleanup already lists by prefix, `src/lib/cleanup.ts:134-145`),
  delete by key, add the prefix to `accountPrefixes`, serve from a new branch of `src/routes/images.ts` after the same
  suspended-owner check. Quotas are counted from the listing. No row means no join for "which account owns the image
  in this abuse report" other than the user id in the key.
- Option 2, **needs migration `0010_*.sql`**: a `signature_images` table (id, user_id, r2_key, mime, bytes, width,
  height, created_at) for listing, per-account caps and reports. `ai_assets` cannot simply take a new kind: its
  `kind` column has `CHECK (kind IN ('logo','reference','background','preview','cover','qr','qr_svg'))`
  (`src/db/migrations/0009_ai.sql`), and SQLite cannot alter a CHECK without rebuilding the table.
- Either way new: the size and type rules, the per-plan or per-account cap (a number in `src/config.ts` or
  `plans.ts`, printed through tokens), whether it is free for every account or a paid-plan feature, the image check
  (faces must be allowed for headshots, unlike logos), an abuse path that works without the `ai` feature, Terms and
  Privacy text, a dashboard list, and deletion with the account.

### 5.4 Accounts and sessions [code]

Sign-in by emailed link, no password (`src/auth/magic-link.ts`, `src/routes/auth.ts`); session cookie `HttpOnly`,
`Secure`, `SameSite=Lax`, `AUTH.sessionTtlMs`. `GET /auth/session` answers `{ signed_in }` for the static header.
Middleware (`src/auth/middleware.ts`): `requireSession` (signed in and not suspended, sets `c.var.user`),
`requireSameOrigin` (non-GET: Origin must be the site's when present, and a body must be `application/json`),
`requireApiKey` for `/v1`. Multipart or binary uploads use an "own origin" rule instead
(`src/routes/ai.ts:258-263`, `src/routes/office.ts`). Routers are mounted in `src/index.ts:100-130`; a new
`/api/<thing>` router with a non-JSON body must be mounted **before** `dashboardRouter` (see the comment at `:125`).

### 5.5 Credits charged exactly once [code]

`src/lib/quota.ts` (header `:1-43`): D1 has no interactive transactions, so a charge is (1) claim a ledger row in
`renders` for the cache key as `pending`, (2) in one atomic batch take one image from the monthly allowance, else from
the oldest usable top-up, and label the row `plan` or `topup`, (3) release the row if nothing was left. Failure
direction: it can under-count, never over-count. Extras: `chargeRecord` (a `tool_usage` row that remembers "this
image was paid", for email images and charts), `holdCredits`/`releaseCreditHold` (a held credit while a slow request
runs), a one-use `request_ref` per paid tool-page request (`src/routes/ai.ts:207-222`). The simplest whole example of
"1 credit, charged once, only after success, nothing stored" is office files to PDF (`src/office/service.ts`,
`src/routes/office.ts`). A free in-browser v1 touches none of this.

### 5.6 Plans and limits [code]

- `src/billing/plans.ts`: `PLANS` Free $0 / 100 images / 7 cache days / watermark; Starter $9 / 2,000 / 30 days;
  Pro $29 / 10,000 / 90 days; `TOPUP` $8 / 1,000 images / valid 365 days (`:54-120`). Checked against the Paddle
  catalogue file by `tests/node/paddle-catalog.test.ts`; Whop plan ids are in wrangler.toml.
- `src/config.ts`: `LIMITS` (`:53`), `RATE_LIMITS` (`:114-129`), `INSPECT` (`:137`), `PDF` (`:187`), `AUTH`,
  `HTTP_CACHE`, `WORKER_PATHS` (`:375`), `BATCH`, `PDF_TOOLKIT`, `LINK_CARDS`, `EMAIL_FIELDS`, `CHARTS`, `OFFICE`
  (`:591`), `FEATURE_FLAGS` (`:667`), `LOCAL_PDF` (`:684`), `AI` (`:1068`).
- A new limiter in `RATE_LIMITS` must also be declared three times in `wrangler.toml` with namespace ids 10xx / 20xx /
  30xx in `RATE_LIMITS` order, and `tests/node/forbidden-deps.test.ts:100-118` pins both (it even pins that the last
  one is `RL_AI_LIST`). The existing free tools reuse limiters with a key prefix instead
  (`enforceRateLimit(c.env, 'RL_PLAYGROUND', \`chart:${clientIp(request)}\`)`, `src/routes/charts.ts:187`) or use
  `tool_usage` counters. Prefer those.

### 5.7 Dashboard and a "saved items" list [code]

`/dashboard` is one static page (`site/pages/dashboard.html`) and a hash-routed script (`dashboard.js`). Fixed tabs
are `TABS` in `site/public/assets/js/dashboard/helpers.js`; feature tabs are `FEATURE_TABS` (`helpers.js:28-31`):
`{ id, label, after, flag, readOnly? }`. A feature tab shows when `GET /api/config` has `config[flag].enabled === true`
(`helpers.js:33-54`), its module `./dashboard/<id>.js` is imported on first open (`dashboard.js:19-25`), and the page
marks a published module with `<template data-dashboard-tab="ai"></template>` inside a feature block
(`dashboard.html:8`). So a "Signatures" tab = a `FEATURE_TABS` entry, a `dashboard/signatures.js` module exporting
`mount(ctx, param, options)` that returns `{ node, focus?, isDirty?, destroy? }`, a `signature: { enabled }` field in
`GET /api/config` (`src/routes/dashboard.ts:75-113`), list/create/delete routes under `/api`, optional CSS, entries in
`FEATURE_PUBLIC_FILES`, and tests like `tests/node/dashboard-ai-images.test.ts`. DOM helpers: `dashboard/dom.js`
(`h`, `button`, `alertBox`, `confirmDialog`), API client `dashboard/client.js` (`api.get/post/put/delete`; a 401 sends
the visitor to `/login?next=/dashboard`). Saved signature *data* (the form fields) would need a table, so a
migration; saving them in the browser (`localStorage`) needs none, and the privacy policy's cookies section would then
need a sentence, since today it says the site stores nothing but the session cookie [inferred: read section 7 before
writing].

### 5.8 D1 schema and migrations [code]

Migrations are numbered SQL files in **`src/db/migrations/`** (not a top-level `migrations/` folder):
`0001_init.sql` ... `0009_ai.sql`; `wrangler.toml:96` `migrations_dir = "src/db/migrations"`. The test pool applies all
of them (`vitest.config.ts`, `readD1Migrations`). The rule (README `:5116-5119`): "Apply new ones with
`npx wrangler d1 migrations apply DB --env <env> --remote` before deploying the code that needs them, and not for
another deploy: it applies every pending file at once", and never without the owner's approval. Code that may run
before its migration answers 503 instead of failing (`isMissingTableError`, `src/db/client.ts`;
`tests/ai-migration-lag.test.ts`, `tests/pdf-migration-lag.test.ts`).

| design | migration? |
| --- | --- |
| v1: generator, size meter, optimizer on pasted HTML and local image files, all in the browser | no |
| a server route that measures or proxies remote images of a pasted signature (counters in `tool_usage`) | no |
| hosted images, R2 only, listed by prefix | no |
| hosted images with a table; saved signatures in the account; a generic abuse log | yes: `0010_*.sql`, owner's approval to apply |

---

## 6. Tests

### 6.1 Organisation and commands [code + measured]

- `npm test` = `npm run build:site && vitest run && vitest run -c vitest.node.config.ts` (`package.json`).
- Workers suite: `tests/*.test.ts` (today 119+ files), run inside workerd by `@cloudflare/vitest-plugin`
  (`vitest.config.ts`), local D1/R2/limiters, storage isolated per file, `testTimeout` 60 s. Server code only.
- Node suite: `tests/node/**/*.test.ts` (`vitest.node.config.ts`, timeout 120 s): the site build in many feature
  combinations (`renderSite({ env, now })` in memory, or `buildSite` into temp folders), docs, legal text, page
  scripts imported as modules, a fake DOM (`tests/node/helpers/fake-dom.ts`, `FakePage`), the dependency guard.
- `npm run typecheck` = `tsc --noEmit && tsc --noEmit -p tsconfig.node.json`. The Node project includes
  `scripts/**/*.ts`, `site/**/*.ts`, `tests/node/**/*.ts` with the DOM lib; page scripts (`.js`) are not type-checked.
- `npm run check:golive`, `npm run smoke` (real `wrangler dev` on port 8799, three runs), `npm run check:deploy -- <url>`.
- **There are no committed browser tests.** `tests/node/forbidden-deps.test.ts:16-23` forbids the words `playwright`,
  `puppeteer`, `chrome-aws-lambda`, `@sparticuz/chromium`, `stripe`, `lemon squeezy` in `package.json`, in the
  lockfile's installed and declared packages, and **in every text file under `src/`** (`:59-66`; the word
  "stripe" alone fails it, so no "striped" in server code). Chromium checks in earlier rounds were ad hoc scripts with
  the machine's own Playwright against fresh builds "served with their CSP, API mocked", at 320 px, 390 px, 1280 px
  and 1366 x 768, and are recorded in prose in the README changelog (for example README.md:2156, 2256, 4785, 4823).
  Page behaviour that must stay tested is tested in Node with `FakePage` (examples: `office-site.test.ts:260-393`,
  `preview-pages-draft.test.ts:832-948`, `home-tools.test.ts:773-900`).

Measured in the scratch copy on this machine (4 cores, 15 GB), 2026-12-15 [`timings.txt`]:

| command | result | time |
| --- | --- | --- |
| `npm run typecheck` | exit 0 | 3.9 s |
| `npm run build:site` (plain build, 27 pages) | exit 0 | 15.7 s |
| `npx vitest run -c vitest.node.config.ts` | 57 files, 1,594 tests passed | 93.8 s |
| `npx vitest run` (Workers suite) | see the end of this file | see the end of this file |

From the README, not measured here: whole `npm test` runs of early December took 7 min 38 s to 7 min 58 s
(README.md:2748, 2792, 2843); smoke was 115 checks. `npm run smoke` and `check:deploy` were not run.

### 6.2 Tests that enumerate things and will fail or need a deliberate edit

| test file | what it pins | when it bites |
| --- | --- | --- |
| `tests/node/site-features.test.ts` | `FEATURES` (`:125`), both deploy scripts as exact strings (`:498`, `:520`), CSP rules for built pages (`:233-245`), unique titles (`:247`) | new feature; any page |
| `tests/node/helpers/production-switches.ts` | production's Worker switches and site features, `STAGING_ONLY_*` | new feature |
| `tests/node/home-tools.test.ts` (1,305 lines) | catalogue field limits (`:157-175`), icon rules and one-per-tool (`:177-193`), staging lists every tool (`:303-311`), one tile per `/tools/` page (`:312-317`, `:427-433`), hub agrees with tiles (`:348-359`), production's exact feature list and exact ordered tool ids (`:484`, `:516-551`), search results (`:729-750`), the home page's title/description/h1, "new tool pages since the fixture" (`:1293-1303`), AI chip count "6" (`:1250`) | new catalogue entry, new page |
| `tests/node/production-site.test.ts` (1,205 lines) | production = old site + exactly the approved pages and files (`:494-527`); which old pages each feature changes; staging = production page for page (`:766-793`); sitemap additions (`:795-...`); no broken link (`:816`) | new feature; any text added to an old page (hub, footer, pricing, legal) inside the feature's blocks |
| `tests/node/whop-site.test.ts` | `STAGING_ONLY` (`:69`), legal dates on staging (`:366-380`), the whole CSP line (`:811`) | new feature, legal dates, CSP |
| `tests/node/legal-pages.test.ts` (1,258 lines) | Terms and Privacy of each production stage word for word; `updated.*` front-matter lists (`:542`, `:852-872`); "Last updated" per build; CSP directives (`:726-747`) | any legal text or date |
| `tests/node/preview-pages-draft.test.ts` | hub lists every tool page (`:1077-1110`); app-name sentences need `data-own`/`data-fact` and no digits (`:313-360`); hub's external links (`:1073-1074`: only the Discord page) | hub entry; a new file in `site/pages/tools/` |
| `tests/node/site.test.ts` | every page of the plain build: title, description, header, footer (`:118`), no inline script/handler/style (`:150`), no unresolved token, nothing from another origin (`:160`), links resolve (`:172`), sitemap/robots (`:385`), `_headers` (`:394`), tokens (`:634-695`) | footer change; a page without a feature |
| `tests/node/page-scripts-safari15.test.ts` | every page script's syntax and built-ins (section 1.6) | every new `.js` |
| `tests/node/client-pdf.test.ts`, `client-pdf-pages.test.ts` | the in-browser tools: bundle contents and licences (`:81-150`), "no way to send data anywhere" (`:108-113`, and for the page scripts `:569`: no `fetch(`, `XMLHttpRequest`, `sendBeacon`, `WebSocket`, `EventSource`, `.submit(`, `requestSubmit`, `navigator.`, `postMessage`), pages built only with the feature | the model to copy; a second bundle |
| `tests/node/forbidden-deps.test.ts` | forbidden words; wrangler.toml vs `RATE_LIMITS`, `WORKER_PATHS`, `FEATURE_FLAGS`, the cron | new dependency, limiter, path or switch |
| `tests/node/check-deploy.test.ts` | `check-deploy.mjs` behaviour and usage string (`:251`) | new check option |
| `tests/node/docs.test.ts`, `production-docs-claims.test.ts`, `v3-docs-draft.test.ts`, `v3-site.test.ts` | docs pages, their claims per build, legal blocks per feature | a docs page or a claim in docs |
| `tests/node/dashboard*.test.ts`, `header-session.test.ts` | dashboard shell and tabs, header state | a dashboard tab |
| `tests/node/office-site.test.ts` (468 lines), `charts-site.test.ts` (501) | one whole feature each: the switch in each deploy script, pages/files/tile/sitemap/text with and without the feature, the page script's pure parts, the page driven on the fake DOM, Terms and privacy text | **templates for `tests/node/signature-site.test.ts`** |

"Claims" are tested as text: a feature's test asserts the sentences the page prints and that nothing of the feature
appears without it ("without the feature: no trace", `office-site.test.ts:215`); `production-site.test.ts:1054-1130`
shows the style for claims that must not appear ("says nowhere that a free AI preview exists").

### 6.3 What a test file for this tool would hold (by the house pattern)

- the feature in each build: page, script(s), stylesheet, tile (id, column, label `free`, icon), hub entry, sitemap
  URL with `SITE_FEATURES=signature` (+`previews` for the hub); no trace without it; staging has it, production does not;
- the page: every element id the script looks up exists; limits printed from `src/config.ts` tokens and handed over in
  data attributes; no inline script, handler, style, `<iframe>` or external URL; unique title and description;
- the privacy claim as code: the page scripts contain no `fetch(`, `XMLHttpRequest`, `sendBeacon`, `WebSocket`,
  `EventSource`, `.submit(`, `postMessage`, and use `navigator.` only as `navigator.clipboard`;
- the pure functions, imported from the script as it is: byte counting (UTF-8 bytes, not characters), HTML and CSS
  minification steps, base64-image detection and its 4/3 overhead, the before/after numbers, the sanitiser's rules
  (script, handlers, `javascript:` links), output that survives a round trip;
- the page driven on `FakePage` for the main flows; and one recorded Chromium run for what the fake DOM cannot show
  (the srcdoc preview, copy as rich text, canvas re-encode, 320 px and 1366 px layout).

---

## 7. Legal and wording process

- Legal pages are Markdown with `layout: legal`: `site/content/terms.md` (297 lines), `site/content/privacy.md`
  (287 lines), `site/content/refund.md`. Each feature's text sits in its own `<!-- feature:x -->` block, "so a
  feature's legal text goes live only with that feature" (README.md:798-799).
- "Last updated" [code: `pageUpdated`, `scripts/build-site.ts:1391-1402`; README.md:706-736]: the page shows the
  latest of `legalUpdated` in `site/site.config.json` (2026-11-25 today), its own `updated: YYYY-MM-DD` (text every
  build prints; both pages have `2026-12-12`), and each `updated.<feature>: YYYY-MM-DD` whose feature is on in that
  build. So a `feature:signature` block gets a line `updated.signature: <day>` and only builds with the feature show
  that date. On the ship day the dates are moved to the day production gets the text. All of it is pinned
  (section 6.2).
- Where drafts were kept in earlier rounds [code: README changelog, git log]:
  1. In build v3, unapproved pages were files named `*.html.draft` that no build read
     (`tests/node/preview-pages-draft.test.ts:1-20`, `draftFile` `:63-67`). None exists now.
  2. Legal sentences were sent to the owner as **numbered drafts** ("draft 16", "draft 17b", ...) in the report
     message, applied only after the owner's words, then pinned word for word in `legal-pages.test.ts` and quoted in
     the README changelog (README.md:3572-3613 is a full example: decision quoted, where each draft went, which pins
     moved).
  3. Design and wording proposals were Markdown files in `docs/proposals/` with a status line, the draft "kept as it
     was sent", and the owner's answers recorded on top (`docs/proposals/2026-12-next-change-plan.md:1-30`: "The owner
     asked for 'sentences and a plan before code'").
  4. New visible sentences that reached staging before approval were marked "NOT APPROVED" in commit messages and in
     the README changelog (README.md:1593, 1665, 1688; commits `a9cb21a`, `0b97ffc`, `1cdc5f3`), behind a feature that
     only staging builds, and the note was changed to "approved by the owner on <date>" afterwards (commit `a2fa46c`).
  The owner's standing rule on wording: "Only true claims, even if six sentences get a little longer. Keep them as
  short as you can." (`docs/proposals/2026-12-next-change-plan.md:22-23`).
- Sentences that already cover parts of this tool:
  - In-browser tools that upload nothing. Terms section 2, **inside `feature:toolkit`**: "The website's free Merge
    PDF and Image to PDF tools work in your browser: the files you choose there are not sent to us."
    (`terms.md`, the toolkit paragraph of section 2). Privacy section 2, the "PDF toolkit files" row, also inside
    `feature:toolkit` (`privacy.md:47`): "The free Merge PDF and Image to PDF pages do not send your files to us at
    all: they work in your browser." Both name those two tools only. Nothing general covers "a tool that runs in
    your browser"; a signature tool needs its own sentence in its own block.
  - A logo the visitor points to (invoice generator): privacy `:148` "The images of a PDF document, such as the logo
    address you enter in the invoice or certificate generator, are downloaded in the same way before it is printed."
  - Uploaded images: Terms section 4b (`terms.md:156`) "When you upload a logo or a reference image, you promise that
    it is yours or that you have the right to use it in this way, and that it shows no person, no face, no document
    and no logo of a brand you do not own." Privacy `:59`, `:134` (uploads go to a second model that checks them),
    `:199` (kept `[[ai.uploadHours]]` hours unless saved in a preset). All inside `feature:ai`, all about the AI
    tools.
  - Hosted files: Terms section 5 "Your content stays yours ... a non-exclusive, worldwide licence to host, copy,
    process, render, cache and deliver your content, only for the purpose of providing the service to you"; "You are
    responsible for your content. You confirm that you have the rights needed to use every font, image, logo and
    piece of text" (`terms.md:165-175`). Privacy section 5 lists how long each kind of file is kept.
  - Abuse: Terms section 4 (fraud, phishing, impersonation "that pretend to come from a person, brand or organisation
    that has not agreed to it", counterfeit documents, spam, trademark and copyright, "use a real person's face, name
    or likeness without their consent"), suspension rules; section 4b for AI images and their report form; privacy
    `:60-61`, `:203-205` for report data. The acceptable-use list applies to every use of the service, so a signature
    that impersonates someone is already covered; a report path for a hosted signature image is not.
  - The fetcher: Terms section 2 (the Open Graph checker "fetches only the one page you ask it to check ... and the
    image the page names") and privacy `:159`. A route that fetches a signature's images is not described anywhere.
- Section 2 of the Terms still describes the service as "a hosted API that renders social-card (Open Graph) images",
  and each added tool family got its own "It also ..." paragraph in its feature block. A signature tool would follow
  that pattern.

---

## 8. What README.md and GO-LIVE.md already say that touches this tool

- **No email signature tool is mentioned anywhere** in README.md, GO-LIVE.md, GO-LIVE-*.md, docs/proposals or the
  site [code: grep for "email signature", "signature generator"]. The only "signature" hits are webhook and signed-URL
  signatures, and README.md:477: "Also not built in build v3, by the owner's decision: a screenshot API,
  **e-signatures**, PDF compression, Office conversion or OCR, dynamic QR codes, a public receipt generator and
  monitoring." That is signing documents, a different thing, but the word is close enough that the page and the tile
  must say "email signature" every time.
- "Email" already means two other things here: the site feature `email` and the tile "Email images"
  (`/docs/email-images`: personalized images in emails, charged once), and sign-in emails. A signature tool is the
  natural cross-link for "Email images" (a signed image URL in a signature), which would make its label `both`
  instead of `free` only if that is built and true.
- Hosted logos: the nearest things are the invoice generator's "Logo address" field (a public URL fetched by the
  server at print time) and the AI tools' logo uploads (private, never served, no faces). No hosted, long-lived,
  publicly served user image exists except paid AI outputs.
- Verification documents: Terms section 4 forbids "counterfeit or misleading documents ... identity documents, or
  certificates that claim to come from an issuer that did not issue them"; section 4b forbids AI images of "anything
  that resembles a verification document ... a badge". README.md:477-479 lists "a public receipt generator" as not
  built by the owner's decision. An email signature is not a verification document, but a signature block with
  "verified" badges, fake certification logos or another company's name is impersonation under section 4; the page's
  "what it does not do" list is the place to say the tool does not check who you are.
- True claims: the standing rule above; README "Where AI was used" says legal pages are drafts; the tool pages each
  carry "What it does not do". Any statement about another product (a mail app's limits, clipping thresholds, what a
  mail app strips) is a fact about a vendor. On the preview pages such a sentence must sit in an element marked
  `data-fact` right after `<!-- source: URL -->` naming a page read in the vendor's own documents, or be marked
  `data-own` and carry no number (`tests/node/preview-pages-draft.test.ts:313-360`). That test covers the preview
  pages and the hub, not a new page, but it is the house standard, and the size meter's thresholds ("clipped above X
  KB in <app>") are exactly such claims.
- No headless browser package and no payment processor other than Paddle and Whop (CLAUDE.md; README.md:607, 1074;
  `tests/node/forbidden-deps.test.ts`). Rendering a signature to an image with a browser is out; the Worker's own
  renderer (Satori + resvg, `src/render/`) draws only its template subset.
- All dependency versions are exact; "Upgrade one at a time" (README.md:5106). A new dependency also needs a line in
  README "Licences and attribution" (`:5086-5098`).
- Staging first, production only on the owner's explicit words, one feature at a time (GO-LIVE.md section 11,
  `:664-668`, 11c `:832-850`); every production deploy runs `check:golive` first and `check:deploy` after.
- Deploying from a cloud session: the Cloudflare token as the environment variable `CLOUDFLARE_API_TOKEN`
  (README.md:832-835). Not part of this research; nothing was deployed.

---

## (A) Minimal file list for v1: free, no account, in the browser, behind a new feature switch

New files:
1. `site/pages/tools/<slug>.html` (front matter: `title`, `description`, `scripts`, `styles`, `feature: signature`).
2. `site/public/assets/js/<slug>.js` (page wiring + exported pure functions). Possibly a second module for the pure
   size/optimizer logic so the page file stays small.
3. `site/public/assets/css/<slug>.css` (only the layout the page lacks: the two-column form with a sticky preview
   and the preview box; tokens of site.css only).
4. `tests/node/signature-site.test.ts`.
5. Only if a parser or PNG quantiser is bundled: `site/src-browser/<name>.ts` (the bundle lands in
   `site/public/assets/js/vendor/`, git-ignored).
6. Only if the page prints numbers: `scripts/signature-site-tokens.ts`.
7. A proposal file for the owner in `docs/proposals/` (sentences and plan before code).

Edited files:
1. `scripts/build-site.ts`: `FEATURES` (`:317`), the two comments (`:18-19`, `:293-316`), `FEATURE_PUBLIC_FILES`
   (`:364-411`), the tokens list (`:801`) if used.
2. `scripts/build-browser-bundles.mts`: `BROWSER_BUNDLES` (`:36-42`), only with a bundle.
3. `src/config.ts`: a `SIGNATURE` const for the page's limits (max pasted HTML bytes, max image file bytes and pixels,
   the meter's own thresholds), only if the page states limits. Type-only for the browser; like `LOCAL_PDF`.
4. `site/tools.catalog.ts`: one entry. `site/tool-icons.ts`: one pictogram.
5. `site/pages/tools.html`: the hub block inside `feature:signature`.
6. `package.json`: `deploy:staging` only.
7. Tests: `tests/node/site-features.test.ts`, `helpers/production-switches.ts`, `home-tools.test.ts`,
   `production-site.test.ts`, `whop-site.test.ts`, `preview-pages-draft.test.ts` (section 3.2), and
   `client-pdf.test.ts`-style checks for a new bundle.
8. `README.md` (status, build-time settings, changelog, layout, licences) and `GO-LIVE.md` (new section 22).
9. Optional, each with its pins: `site/partials/footer.html`, `site/pages/pricing.html`, `site/content/terms.md` and
   `site/content/privacy.md` (a `feature:signature` sentence that the tool runs in the browser, with
   `updated.signature`), `scripts/check-deploy.mjs` + `tests/node/check-deploy.test.ts`.

Not touched in v1: `src/` routes, `wrangler.toml`, migrations, `openapi.yaml`, `smoke.mjs`, the CSP.

## (B) Extra files if hosted images for signed-in accounts are added

- `src/config.ts` (limits, maybe a `SIGNATURE_ENABLED` flag in `FEATURE_FLAGS`), `src/types.ts` (Env),
  `wrangler.toml` (the flag in three sections; `forbidden-deps.test.ts:120-130` and
  `helpers/production-switches.ts:24-34` pin every flag per environment), `src/lib/features.ts` (`NAMES`).
- `src/signature/` (service: validate type/size/pixels from the bytes, store, list, delete) and
  `src/routes/signature.ts` (`POST` upload with the own-origin rule, `GET` list, `DELETE`), mounted in
  `src/index.ts` before `dashboardRouter`; a serving branch in `src/routes/images.ts` (for example
  `/i/sig/{userId}/{id}.{ext}`) with long-lived cache headers and the suspended-owner check; the new prefix in
  `accountPrefixes` (`src/lib/cleanup.ts:128`).
- Dashboard: `FEATURE_TABS` entry, `site/public/assets/js/dashboard/signatures.js`, the `<template data-dashboard-tab>`
  marker, `GET /api/config` field, CSS, `FEATURE_PUBLIC_FILES`.
- Tool page: the signed-in path (upload, pick a hosted image), with the page's privacy sentence changed for that
  step.
- Legal: Terms (what may be uploaded, that it is public to anyone with the link, how long it is kept, removal and
  suspension, an abuse report path) and Privacy (a section 2 row and a section 5 retention line), dated
  `updated.signature`, numbered drafts for the owner; pricing/limits/counting-rule text if it is plan-bound.
- Tests: Workers tests for the routes (upload rules, serving headers, suspended owner, deletion with the account,
  switch off answers 503), Node tests for the tab and the text, `scripts/smoke.mjs` and `check-deploy.mjs` checks.
- **Migration: not needed** for an R2-only design (list by prefix). **Needed** (`src/db/migrations/0010_*.sql`) for a
  table of images, saved signatures in the account or a generic abuse log; it must be applied to staging and to
  production separately, before the code that needs it, each time with the owner's approval, and the code must
  answer 503 while the table is missing.
- Also a decision, not a file: the image check. The existing upload check refuses faces; a signature headshot is a
  face.

## (C) Tests to add and tests to update

Add: `tests/node/signature-site.test.ts` (section 6.3). With a bundle: banner/licence/no-network/size tests. With a
server route: `tests/signature-*.test.ts` in the Workers suite (SSRF cases as in `tests/ssrf.test.ts`, limits,
same-origin rule, switch off).

Update (v1): `tests/node/site-features.test.ts:125,498`; `tests/node/helpers/production-switches.ts:42-44`;
`tests/node/home-tools.test.ts:518-519,584-585,1293-1303` (and `:729-750` only if a keyword collides);
`tests/node/production-site.test.ts:467-472,769-771`; `tests/node/whop-site.test.ts:69`;
`tests/node/preview-pages-draft.test.ts:1085-1101`. With legal text: `tests/node/legal-pages.test.ts:542,852-872` and
the staging dates there and in `whop-site.test.ts:366-380`. With a footer or pricing line: the footer and pricing pins
in `production-site.test.ts` and `site.test.ts`. With a `check:deploy` option: `tests/node/check-deploy.test.ts:251`.
When production gets it: the same files again, the other way (model: commit `4446539`).

## (D) Traps

1. **Name length.** "Email signature generator" (25) fails the 22-character limit; the phone name must be <= 16; the
   description <= 28 characters with no digit and no full stop. The page's `<h1>` and `<title>` are free of these
   limits; only the tile is bound.
2. **Search pins.** Keywords such as "office 365", "twitter", "slides", "excel", "merge" change pinned search
   results (`home-tools.test.ts:729-750`).
3. **Hub wording.** On `/tools`, a sentence naming Apple, LinkedIn, X, Facebook, Slack, WhatsApp, Discord, Telegram or
   Meta needs `data-own` and may not contain a digit; the hub's only allowed external link is Discord's.
4. **No third-party logos.** The icon file's rule, the preview pages' rule ("never use an app's logo or brand
   colours", `site.css:1374-1379`) and Terms section 4 all point the same way. Social icons are the centre of most
   signature tools; shipping other companies' marks as files of this site, or drawing them in the page, needs the
   owner's decision first.
5. **CSP facts that bite** (all measured): remote images never show; `fetch(dataUrl)` and `fetch(blobUrl)` fail; no
   WebAssembly; `blob:` images do not load in a `sandbox=""` frame (use `allow-same-origin` without `allow-scripts`);
   `blob:`/`data:` frames are blocked.
6. **Safari 15 scan.** `CompressionStream`, `.at(`, `structuredClone(`, `Object.hasOwn(`, `.findLast(`, `.toSorted(`,
   `.with(`, lookbehind regexes anywhere in a page script fail the suite, guard or no guard.
7. **Inline styles in the page source.** Sample signature markup with `style=` or a literal `<iframe` in the `.html`
   file can fail the inline-style and iframe checks; build such markup in the script.
8. **`[[` in content** is a token; **`feature:` in an HTML comment** is a marker; both stop the build when malformed.
9. **Files not listed in `FEATURE_PUBLIC_FILES` ship to production** in the next production deploy, feature or not,
   and `production-site.test.ts:494-527` fails because the file list is pinned.
10. **`deploy:staging` must equal `FEATURES.join(',')`**: append the new name at the end of both.
11. **The word "stripe"** (and "playwright", "puppeteer") may not appear in any text file under `src/` or in
    `package.json`.
12. **Feature name.** `email` is taken. `signature` is free, but "signature" already means HMAC signatures in the
    docs and tiles ("Signed URLs" has the keyword "signature", `site/tools.catalog.ts:490`), so a search for
    "signature" will also find the Signed URLs tile unless that is accepted.
13. **"Nothing leaves your browser" is a tested kind of claim here.** The moment a server route measures or proxies
    remote images, or an account stores images, the page's lead, FAQ, the pricing line, the hub line and the privacy
    text must say exactly what is sent, and the no-network source test must be scoped to the parts that stay local.
14. **Memory/"cloud storage" claims.** The owner's goal sentence ("reduce memory usage on cloud used by email
    signatures") is a claim about other companies' systems. By the house rule it can be printed as arithmetic the
    page itself does (bytes of this signature times the number of emails the visitor types in), not as a statement
    about what a mail provider stores or bills, unless a vendor document is cited.
15. **`localStorage`.** Remembering the form between visits is new for this site; the privacy policy's cookies
    section would need a matching sentence [inferred; read `privacy.md` section 7 before writing].
16. **Column fit.** Images & previews is already the longest column and already scrolls at 1366 x 768.
17. **Migrations folder** is `src/db/migrations/`; `wrangler d1 migrations apply` applies every pending file at once.
18. **Web Analytics** runs on every page; do not write "this page makes no network request".

---

## Appendix: Workers suite timing

See `timings.txt` in this folder for the final line; the figure is copied here when the run ends.
