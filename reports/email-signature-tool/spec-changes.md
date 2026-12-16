# Email signature tool: what changed between the draft spec and the final spec

Written 2026-12-16. Files: `spec.md` and `wording.md` in this folder (edited in place), `wording-key.md` (new).
The drafts as the critics saw them are kept in `final-parts/spec.draft.md` and `final-parts/wording.draft.md`.
"Checked" says how the critic's point was verified before it was applied. Section numbers are those of the final
spec.

## Rulings by the lead

| Ruling | What was done |
|---|---|
| R1 | All critic fixes applied unless listed under "Not accepted" (spec section 13). The three blockers are in: the `Object.hasOwn` guard with its tests (5.2, 8.3); no per-email "before" figure and no yearly figure for hidden Word or Outlook data (4.1, 5.6); a picture on a website uses meter mode `either` with both cases, except for mail apps in `SIGNATURE.keepsLinkedPictures`, today Thunderbird only (3.7, 4.1). |
| R2 | SHRINK is the clean-up (always on, with a visible list of what it removed and a pure loss record) plus `editor-css` (off, labelled untested in Outlook for Windows), `copy-residue`, `colours`, `whitespace`, `spans`, `classes`, `images`. `inline-styles`, `image-attrs`, `outlook-only`, `tracking-pixels`, `freeze-gif` moved to 10.1 with the critics' fixes recorded; their wording, tests and interfaces are gone from version 1. Findings cut from 34 to 16 (5.3). Social links: words, or names in boxes; the coloured squares are gone everywhere. Five layouts, one picture slot and three delivery choices kept. Added: two phone labels, one "Extra line", the host check for named networks, the control-character cleaning. |
| R3 | New build order (7.1): step 0 scaffold, then lanes 1 and 2a, then lanes 2b and 3, then a finishing step. Every interface is written out (7.2 to 7.5). No file is written by two lanes; every test file and fixture folder has one owner. The fake DOM helper is not edited: choice (b), `signature.js` stays inside its present surface and takes frames, canvas, files and clipboard through injected functions (7.5, 8.1). Read in code before deciding: `tests/node/helpers/fake-dom.ts` has no `classList`, no bubbling (`:329`), and `run()` refuses modules (`:607`). |
| R4 | Section 14: six work orders (scaffold, 1, 2a, 2b, 3, finish), each with files, sections to read, interfaces provided and consumed, tests and the exact commands that must pass. |
| R5 | `wording-key.md`: thirty sentences to approve first, under 700 words. |

## Critique 1: codebase and security

| # | Sev | Issue | Checked | What was done |
|---|---|---|---|---|
| 1 | blocker | `htmlparser2` calls `Object.hasOwn`; breaks SHRINK on Safari 15.0 to 15.3 | `node_modules/htmlparser2/dist/Parser.js:448`; experiment 10: the draft bundle throws without the method and works with a guard; one call in the bundle, nothing else newer than Safari 15.0 in either bundle | Guard is the first statement of `signature-html.ts` (5.2); test with the method deleted and a `LATER_METHODS` scan of both bundles (8.3, 8.4); sentence in 7.3 corrected; risk 11; manual check 15. |
| 2 | major | Five pinned assertions missing from the table | Read the critic's green diff against the test files at `3d04b4c` | 7.6 rewritten from the diff: adds `home-tools.test.ts:506`, `:594`, `:600`, `production-site.test.ts:911-925`, `:1128`; `SHARED` is at `:187`; the two files that need no edit are named. |
| 3 | major | Lanes not independent | `scripts/build-site.ts:1693-1695`, `client-pdf-pages.test.ts:79` | Step 0 scaffold with stubs that export every interface name (7.4); worktrees and merge order (7.1); the builder invariant moved to the finishing step's `signature-invariants.test.ts` (8.5). |
| 4 | major | Fragments break the spec's own rules | Counted in the prototype outputs | Fragments kept, rules reworded: A8 and the link rule (3.3, 8.2); L22, L24, L26 are not in version 1; the invariant is stated for `hosted` and `mailapp`, and exactly L4 for `inline` (8.5). |
| 5 | major | Look check passes while the look changed | Experiment 9: all nine cases now reported, four controls pass (`scripts/final/look2.mjs`) | 5.5 rewritten: effective background, decoration union, alignment and small caps per run; text positions; a `boxes` list; U+00A0 not folded; `whitespace` skips `white-space` and `mso-spacerun`; a failed or late snapshot means "not applied"; `overflow:hidden` on snapshot frames. Point 5 (inline-styles) is recorded in 10.1. |
| 6 | major | `image-attrs` can never apply | Critic's measurement | Step moved to 10.1 with all four fixes recorded. |
| 7 | major | Deep nesting and long runs | Experiment 11: pre-pass reads 5 MB of nested `<div>` in 163 to 286 ms; real inputs at most 45 levels, 1,668 elements | `maxDepth` 200, `maxElements` 50,000; `shape()` before parsing and an iterative check after; refusal W-S13; test 11 rewritten; `analyse` and `shrink` never throw, W-S14 (5.1, 5.2, 7.3, 8.3). |
| 8 | major | Lookups keyed by input names | Critic's prototype output | Rule in 5.2 (`Set`, `Map`, `Object.create(null)`); test case 8 extended. |
| 9 | major | `href` and `src` written as typed | Critic's probe | 5.2: backslash refused, `url.href` written, credentials refused for both attributes, patterns for `mailto:`, `tel:`, `cid:` and relative paths; expected outputs in test case 3. |
| 10 | major | BUILD preview not defined | `_headers`: `frame-src`, `img-src`; prototype `buildPreview` measured (experiment 6) | `buildPreview(data, options, previewSrc)` in 3.7 and 7.2 with its test; 5.2 lists every difference of the preview form. |
| 11 | major | Orientation and metadata of a kept original | `pdf-local.ts:20-23`, `:380-400` | 3.7 step 2, 5.4 steps 1, 3, 8: sizes from the decoded picture; a kept JPEG must have orientation 1 and is stripped; `stripPngMetadata`; tests and the recorded run. |
| 12 | major | Canvas and memory limits | Reasoned from 3.1 and 5.4 | `maxOutputPixels`, `maxOutputSidePx`, W-B80; canvases released; null blob and `decode()` fallbacks; preview placeholders for `data:` pictures that are not real or too large (5.2, 5.4). |
| 13 | major | Animated pictures; file type under an unchanged name | Reasoned | 5.4 step 7 (`animated-kept`), `sniffImage` detects animated PNG and WebP; `keepMime` for every picture that is not `data:` (5.5); W-S66, W-S67. |
| 14 | major | `head` dropped with everything inside | Critic's probe | `head` unwrapped; both inputs are fixtures (8.3 case 11); the `select` limit is in the README list (5.2). |
| 15 | major | Lane 2 too large; three vague interfaces | 7.1 of the draft | Split into 2a and 2b and cut by R2; `inspect()` leaves picture fields null and `analyse()` fills them; `atRules` by name; `savings` in `SigModel`; `weigh()` on Tokenizer offsets (5.3, 7.3). Tokenizer export checked in `node_modules/htmlparser2/dist/index.d.ts`. |
| 16 | major | Lane 3's page test and the fake DOM | `fake-dom.ts` read | Choice (b), see R3. |
| 17 | minor | `emailAddress`, `telHref`, `cleanText`, badge label | Reasoned | 3.9: critic's email pattern and `encodeURIComponent`; `telHref` refuses letters and "(0)" (limits now in config: `telMinDigits`, `telMaxDigits`); joiners and direction marks kept, lone surrogate replaced; badge label no longer exists. |
| 18 | minor | Style filter, preview frame, `data:` sources | Critic's probes | All five in 5.2. |
| 19 | minor | Scan lists and two build traps | `page-scripts-safari15.test.ts:49-68`, `client-pdf.test.ts:569-571`, `build-site.ts:470-505` | 7.1 rules rewritten; traps in 6 and 7.4. |
| 20 | minor | Limits outside `src/config.ts` | Spec text | New constants (7.4); `limits` passed to `sanitize`, `inspect`, `weigh`, `lint`; `maxlength`, `min`, `max` from tokens; the number test reworded (7.5, 8.5). The three `lint*` constants are not added because their rules moved to 10.1. |
| 21 | minor | Four small corrections | `site.css:451`; README and GO-LIVE pins | `#sig-copy-anchor` visually hidden; `.sig-actions`; "add only" rule for README and GO-LIVE (7.7); lockfile by `npm install --package-lock-only` (7.4). |

## Critique 2: product and claims

| # | Sev | Issue | Checked | What was done |
|---|---|---|---|---|
| 1 | blocker | "Before / after per email" from the raw Word file | `size-and-storage.md` 2.4 (i), (ii) | `measure` takes `hiddenBytes`; with it above 0 there is no per-email and no yearly figure (4.1); W-S62b, W-S64, W-F5; no "yearly saving" line at all (5.6); test in 8.2; manual check 8 measures a real message; proposal says it (7.7). |
| 2 | blocker | Linked picture treated as certainly not in the email | `client-rules.md` 3.3, 3.4, 3.6, 3.9, table 11 | Mode `either` for a picture on a website and for `http(s)` sources, except `keepsLinkedPictures` (3.7, 4.1); W-B62, W-M12, W-M12b, W-M17, W-S23; checks 3, 5, 9, 10 record link or attachment. |
| 3 | major | A form could send the fields | Experiment 8: a plain form sent `?name=...&email=...`, `method="dialog"` sent nothing, JavaScript on and off; `_headers` `form-action 'self'`; `chart-maker.js:518` | 6.1: `method="dialog"`, `type="button"` everywhere, submit guard, `autocomplete="off"`; page test and recorded run (8.5); risk 16. |
| 4 | major | Walk-through, Gmail | Spec text | Mail app first; numbered steps box W-A13; W-A11; W-P13; W-G2 step 4; W-G14; decision 18; 2.2 item 5 limited. |
| 5 | major | Walk-through, Outlook classic | `client-rules.md` 3.3 | Marker without line height (3.2, measured 108 x 12 px); W-G5 step 4; W-M13b; W-G6; no "twice the pixels" for `outlook-classic`; checks 6, 7. |
| 6 | major | "In my mail app" cannot be done in Thunderbird or on iPhone | `client-rules.md` 3.7, 3.9 | `deliveryChoices` (3.7, 7.2): Thunderbird offers the code form and not the mail-app form; W-B75, W-B79, W-G0b; W-M11; W-B61, W-B62b, W-B76, W-B67. |
| 7 | major | Clean-up deletes words and links without naming them | Spec text | `st1:` and `w:sdt` unwrapped; block names become `div`; `alt` or the marker written where a picture goes; `lostText`, `linksDropped`, `inserted` in the report and on the page (W-S36 to W-S38, W-S24, W-S25); the loss invariant test (5.2, 5.3, 8.3). |
| 8 | major | "Checked" claimed for the clean-up | Spec text | W-D2, W-S40, W-F10 reworded; decision 17; risk 5. |
| 9 | major | Picture rules change the look | `size-and-storage.md` 8a | 5.4 step 6 by picture kind (flat: PNG only; see-through photo: all colours); `chooseCandidates` is pure and tested. |
| 10 | major | `image-attrs` for linked pictures | Spec text | Moved to 10.1 with the fixes. |
| 11 | major | Outlook defaults too bold | `size-and-storage.md` 6.4 | `editor-css` off, `tab-stops` kept, language and theme-font properties only for Latin text; W-S41, W-S42; `outlook-only` moved to 10.1. |
| 12 | major | Meter lines too certain | Notes | W-M10, W-M26, W-M40, W-M6, W-M7b; "not measured" rows without a band (4.3). |
| 13 | major | Unmarked search-summary sentences | `mailnews.js:748` read for Thunderbird | W-M23, W-M25, W-D7, W-F4 marked for Gmail (new manual check 17); W-B38 now first-hand; second sentence of W-B27 dropped. |
| 14 | major | Fonts sentence overclaims | `client-rules.md` section 4 | W-B55 reworded (and made exact about Outlook). |
| 15 | major | "Stays in this tab", "gone when you close it" | 7.3 | W-D5, W-F1 reworded; helper files named. |
| 16 | major | "Better than all" overstated | Notes | Matrix cells and 2.2 corrected; "matches the best" paragraph; 2.3 has 14 items; Letsignit named. |
| 17 | major | Squares imitate a mark, read badly, weigh much | Screenshot; experiment 7 | Names in boxes (3.5), measured; W-B32, W-B33, W-B33b, W-F7. |
| 18 | major | Fields and input rules | Spec text | Labels, extra line, `withScheme` in every web box, `maxSocialLinks` 9, disclaimer 2,000, right-to-left sentence in W-D3. Cut: the 64-colour tick box in BUILD. Not cut: see "Not accepted". |
| 19 | major | Abuse and legal gaps | November plan lines 256-258 | `socialHostOk`, W-B29; W-D8; decision 15; W-X1; fixtures written by hand (8.3). |
| 20 | major | Guides against the notes | `client-rules.md` 3.1 to 3.9 | W-G11, W-G6, W-G5, W-G2, W-G13; manual check 13. |
| 21 | minor | Estimates q and P | Experiment 12 | Exact `qpBytes` (4.1); W-M13, W-M20 to W-M22 tagged. |
| 22 | minor | Factual slips | Critic's `checks.py` figures | W-D7, W-F3, W-L36, W-M42, W-S5. |
| 23 | minor | Size guide and limits wording | Spec 4.3, 4.4 | W-M30, W-M39, W-F2, W-M41; L1 and L2 are meter lines, not findings. |
| 24 | minor | BUILD sentences shown in SHRINK | Spec 5.6 | W-A7 and W-A7b, W-F11, W-B74, W-S43, W-L9, W-S11. |
| 25 | minor | Scale 2 for pictures inside emails | `client-rules.md` 3.6 | 1x for `mailapp` and the code form in BUILD; `shrink_scale` choice with W-S65 in SHRINK; shown size from the snapshot or integer attributes (5.5). |
| 26 | minor | Plain English | Wording file | W-P10 under the lead; "Button or link line"; "main colour"; "coded into letters and digits"; W-S16, W-M27; "part" for element. |
| 27 | minor | Default text colour | Notes section 6 | Decision 16; manual check 14. |
| 28 | minor | Save details as a file | n/a | First item of 10.1 (the critic's own fallback). |

## Not accepted, or applied differently

See spec section 13: the `bar` layout and the map link stay; the two direction marks are kept by `cleanText`; the
"before minus hidden bytes" figure is replaced by no figure at all; several interface details wait with the steps
they belong to.

## Other changes

- Experiments 6 to 12 added to section 12 (scripts and results in `scripts/final/`), re-run once with the same
  results apart from timings.
- `SIGNATURE` gained four mail-app lists (`mailAppPictureApps`, `inlinePictureApps`, `keepsLinkedPictures`,
  `verifiedGuides`) so that a manual check unlocks a behaviour by editing the config, not the code.
- New owner decisions 15 to 19 (11.2); manual check 17 added; risks rewritten (11.1).
- The wording file was rewritten: 286 ids; every id the spec names exists in it.
