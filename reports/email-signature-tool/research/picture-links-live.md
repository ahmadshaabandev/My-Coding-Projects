# Picture links: live tests of the Drive and Dropbox address forms

Date: 2026-12-18, requests made 10:54 to 11:04 UTC from the cloud session (curl 8.5.0 and headless Chromium 157
through the session's egress proxy). Reader: the lead, before settling `driveAddress` in
`linktocard/site/public/assets/js/signature-core.js` (spec-round6.md 2.2, 2.7, 2.11 questions 1 and 9). Companion to
`picture-links.md` (its section 8 lists T1 to T19); this file holds what those tests showed **without the owner's own
file**. No code was changed. Every request was a GET with no cookies sent; nothing was logged in to; only the picture
files themselves were requested.

## 0. Short answer

1. **Keep `https://lh3.googleusercontent.com/d/ID` with no size suffix.** On four public Drive files it answered
   200 at once (no redirect), served the **original bytes** (same SHA-256 as Drive's own download), kept the format
   (PNG stays PNG, JPEG stays JPEG) and the transparency, set no cookie, and gave the same bytes to curl, the Gmail image
   proxy's User-Agent, Outlook desktop's User-Agent and Chromium (with a WebP-accepting `Accept` header: no WebP came
   back). It loaded in an `<img>` in a fresh Chromium profile on a cross-site page.
2. **Do not switch to `drive.google.com/thumbnail`.** It is only a 302 to the same lh3 address with a size suffix
   (`=s220` when there is no `sz`, so a 1300 px picture comes back 220 px), adds an uncached hop on drive.google.com,
   sets a Google `NID` cookie on `.google.com`, and its 302 `Vary`s on `Sec-Fetch-*` (the headers Drive uses to refuse
   embedding elsewhere).
3. **A size suffix (`=wN`, `=sN`) is not needed.** It never enlarges (a suffix at or above the picture's size returns
   the original bytes unchanged); below the size it **re-encodes**: PNG stays PNG and real transparency is kept, a
   fully opaque alpha channel is dropped (RGBA to RGB, no visible change), JPEG is re-encoded as baseline at another
   quality, and `=s` also drops the JPEG's ICC colour profile. Since the page tells the visitor to upload the small
   picture it made, the original bytes are what the signature should get.
4. **`?resourcekey=KEY` does not break lh3.** A made-up key on files that need none was ignored: identical bytes, with
   and without a suffix, in curl and in Chromium; `thumbnail` passes the key on to its lh3 `Location`. Whether lh3
   **honours** a real key for a file that needs one could not be tested (no such file was found).
5. **The old forms are dead in browsers, and why:** `drive.google.com/uc?export=view&id=ID` 303s to
   `drive.usercontent.google.com/download?id=ID&export=view`, which serves the image (200, `Cross-Origin-Resource-Policy:
   same-site`) **only when the request does not say it is a cross-site image**: with `Sec-Fetch-Dest: image`,
   `Sec-Fetch-Mode: no-cors`, `Sec-Fetch-Site: cross-site` (what a browser sends for an `<img>` on another site) both
   hosts answer **403 text/html**, and Chromium shows a broken picture (`net::ERR_BLOCKED_BY_ORB`). Opened in a tab, the
   same address answers 200, so a "private window" check would pass while every `<img>` fails. The converter never
   outputs these forms; this confirms that choice.
6. **Dropbox: keep `www.dropbox.com/...?...&raw=1` with `rlkey`.** `raw=1` answered 302 to a one-time
   `uc<random>.dl.dropboxusercontent.com/cd/0/inline/<token>/file` address (a new one on every request, `no-store`),
   which **this session's proxy refuses**, so the final bytes behind `raw=1` were not seen here. The share link as typed
   (`dl=0`) gave Dropbox's **HTML preview page** to Chromium's, the Gmail proxy's and Outlook's User-Agents; `dl=1` goes
   to a `/cd/0/get/` download address; without `rlkey` the link gives a "Log in to Dropbox" page; an old `/s/` link
   302s to its new `/scl/fi/` link (with `rlkey`) and then the same way. The host swap
   `https://dl.dropboxusercontent.com/scl/fi/ID/name?rlkey=KEY` served the original bytes directly (200, `inline`,
   `max-age=60`) to every User-Agent and in Chromium, but it is not a documented form.
7. **What a failure looks like:** a made-up Drive id gives lh3 **400 text/html** (thumbnail: 302, then the same 400);
   a deleted Dropbox file gives **200 text/html "File Deleted"** on www.dropbox.com for every form (404 on the swap host).
   Both show as a broken picture, never as an error the sender sees.

## 1. Test files (found with web search; public; ids are public)

| Key | Service and address as used | What it is (measured) | Where it was found (site only) |
|---|---|---|---|
| A | Drive `1C0eGcZ22GC-obKGVAA2K3HwjGsSdSGP9` | PNG 200x50, RGBA, alpha channel fully opaque, 3,469 B, Drive name `logo-black.png` | signaturky.com (signature help guide's example) |
| B | Drive `1SDbKsxMh7KNYpbWsSZrrZHt1nMJE-03t` | PNG 79x172, RGBA, **60.4 % transparent pixels, 669 partly transparent edge pixels**, 5,469 B, `23.png` | support.exclaimer.com (help article's sample share link) |
| C | Drive `1rGbQStiBK9Q16rCcn-lGMMcLo8u_3Y1l` | PNG 270x480, RGB, 29,727 B, `logged_out.png` | a how-to page in a web-search result (the search summary did not name the site) |
| D | Drive `10YD7sJI_HHDXmQM4h96alvyGIU53nGYZ` | JPEG 1300x1300, progressive, ICC profile, 61,024 B, `yes.jpeg` | daily-dev-tips.com (also syndicated on dev.to) |
| Z | Drive `1AbCdEfGhIjKlMnOpQrStUvWxYz0123456` | made-up id (the `ID` of `picture-links.json`): no such file | test fixture |
| L1 | Dropbox `https://www.dropbox.com/scl/fi/1wioght916m5cw9z100f1/ShareX_OMYOuWSZE4.png?rlkey=31afzyyz0m5a6mtsa8yu3wxc2&dl=0` | live; PNG 943x509 RGBA (opaque alpha), 29,246 B (via the host swap) | github.com (an issue) |
| L2 | Dropbox `https://www.dropbox.com/s/72qkqwv4wra3gfk/Screenshot%202016-11-30%2012.02.14.png?dl=0` (old `/s/` form) | live; PNG 768x383 RGB, 53,052 B (via the host swap) | github.com (an issue) |
| L3 | Dropbox `https://www.dropbox.com/scl/fi/tqf0i88vqjkqh9vcww6oj/Paulmann-50394-LED-E27-7W.png?rlkey=po5is2sao92a1zy90n7legmml&dl=0` | **deleted file** | github.com (an issue) |

The "best full-size copy" of each Drive file is `drive.usercontent.google.com/download?id=ID&export=download` (no
browser headers): `Content-Disposition: attachment; filename="..."`, the original bytes. Every lh3 answer below is
compared with it by SHA-256.

Converter check: `pictureLink` (the real export of `signature-core.js`, run in Node) turns share links for A to D into
`https://lh3.googleusercontent.com/d/<id>` (with `?resourcekey=0-MadeUpKeyForTest123` when the typed link carries
that key) and L1 to L3 into the `raw=1` forms tested below. So the tested addresses are exactly what the tool outputs.

## 2. Google Drive results

User-Agents: **curl** (curl/8.5.0, no `Accept`), **gimg** (`Mozilla/5.0 (Windows NT 5.1; rv:11.0) Gecko Firefox/11.0 (via
ggpht.com GoogleImageProxy)`), **outlook** (`Microsoft Office/16.0 (Windows NT 10.0; Microsoft Outlook 16.0.17126; Pro)`),
**chrome** (a Chrome 131 desktop UA with `Accept: image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8`).
141 Drive requests in all; every request on A to D answered 200 in the end; **no answer differed by User-Agent** (same
status, headers of note, SHA-256), for every form tried with all of them.

### 2.1 Status, redirect chain and headers per form (same for A, B, C, D)

| Form | Chain | Final `Content-Type` | `Cache-Control` | `Content-Disposition` | Other headers of note |
|---|---|---|---|---|---|
| `drive.google.com/uc?export=view&id=ID` | **303** → `drive.usercontent.google.com/download?id=ID&export=view` → 200 | the file's type | `private, max-age=0` | `inline` | **`Cross-Origin-Resource-Policy: same-site`**, `ACAO: *`, `nosniff`, server UploadServer |
| `uc?export=download&id=ID` | 303 → `...&export=download` → 200 | the file's type | `private, max-age=0` | `attachment; filename="..."` | CORP same-site |
| `drive.usercontent.google.com/download?id=ID&export=view` | 200 | the file's type | `private, max-age=0` | `inline` | CORP same-site |
| `lh3.googleusercontent.com/d/ID` | **200, no redirect** | the file's type | `private, max-age=86400, no-transform` | `inline;filename="<Drive name>"` | no CORP, `ACAO: *`, `Vary: Origin`, `ETag: "v1"`, `nosniff`, server fife, **no cookie** |
| `lh3/d/ID=w220`, `=s220`, `=w2000`, `=s0`, `=w<half>` | 200 | the file's type | same as lh3 | same as lh3 | same as lh3 |
| `lh3/d/ID?resourcekey=0-MadeUpKeyForTest123` (also with `=w220`) | 200 | the file's type | same | same | same |
| `drive.google.com/thumbnail?id=ID` | **302** → `lh3/d/ID=s220` → 200 | the file's type | 302: `no-cache, no-store, max-age=0, must-revalidate` | (lh3's) | 302 sets **`NID` cookie on `.google.com`** (6 months), `Vary: Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site` |
| `thumbnail?id=ID&sz=w220` / `&sz=w2000` / `&sz=w<half>` | 302 → `lh3/d/ID=w220` / `=w2000` / `=w<half>` → 200 | the file's type | as above | (lh3's) | as above |
| `thumbnail?id=ID&sz=w220&resourcekey=KEY` | 302 → `lh3/d/ID=w220?resourcekey=KEY` → 200 | the file's type | as above | (lh3's) | the key is passed on unchanged |

### 2.2 What comes back (PIL, `python3 -I`)

| File, original | lh3 (no suffix), `=s0`, `=w2000` | `=w220` | `=s220` (= `thumbnail` without `sz`) | `=w<half>` |
|---|---|---|---|---|
| A PNG 200x50 RGBA (opaque) | **original bytes** | original bytes (220 > 200: no upscaling) | original bytes | PNG 100x25 **RGB** (opaque alpha dropped; no visible change), 1,830 B |
| B PNG 79x172 RGBA, 60.4 % transparent | **original bytes** | original bytes | original bytes | PNG 39x85 **RGBA, 56.6 % transparent, 383 edge pixels partly transparent**: transparency kept |
| C PNG 270x480 RGB | **original bytes** | PNG 220x391 RGB, 27,179 B | PNG **124x220** RGB (longest side 220), 12,363 B | PNG 135x240 RGB |
| D JPEG 1300x1300, progressive, ICC | **original bytes** | JPEG 220x220, **baseline**, re-encoded (luma table average 8.1 against the original's 19.9), ICC kept, 7,753 B | JPEG 220x220, baseline, 4:4:4, **ICC profile dropped**, 11,054 B | JPEG 650x650, baseline, ICC kept, 30,751 B |

So: no size suffix = no re-encoding; a suffix never enlarges; a suffix below the picture's size re-encodes in the same
format and keeps real transparency. No WebP was ever served, also with Chromium's `Accept` header and in Chromium itself.

### 2.3 Browser `<img>` (T18, first half): fresh Chromium profile, page on `http://localhost` (cross-site to Google)

| Form | A | B | C | D | Z (no such file) |
|---|---|---|---|---|---|
| `uc?export=view&id=ID` | **broken** (0) | broken | broken | broken | broken |
| `drive.usercontent.google.com/download?id=ID&export=view` | **broken** | broken | broken | broken | broken |
| `lh3/d/ID` | 200x50 | 79x172 | 270x480 | 1300x1300 | broken |
| `lh3/d/ID=w220` | 200x50 | 79x172 | 220x391 | 220x220 | broken |
| `lh3/d/ID?resourcekey=<made-up>` | 200x50 | 79x172 | 270x480 | 1300x1300 | broken |
| `thumbnail?id=ID` | 200x50 | 79x172 | **124x220** | **220x220** | broken |
| `thumbnail?id=ID&sz=w1000` | 200x50 | 79x172 | 270x480 | 1000x1000 | broken |

(`naturalWidth`x`naturalHeight`; "broken" = 0x0.) Chromium's reason for every broken `uc` and `usercontent` picture:
`net::ERR_BLOCKED_BY_ORB`. The responses Chromium received from lh3 were `image/png` and `image/jpeg`.

Why `uc`/`usercontent` break, reproduced with curl on D:

| Request to `drive.usercontent.google.com/download?id=D&export=view` | Answer |
|---|---|
| Chrome UA + image `Accept` + `Sec-Fetch-Dest: image`, `Sec-Fetch-Mode: no-cors`, `Sec-Fetch-Site: cross-site` | **403 text/html** ("Error 403 (Forbidden)") |
| curl UA + the same three `Sec-Fetch-*` headers | **403 text/html** |
| Chrome UA + image `Accept`, no `Sec-Fetch-*` | 200 image/jpeg |
| the three headers with `Sec-Fetch-Site: same-site` | 200 image/jpeg |
| Chrome UA as a tab: `Sec-Fetch-Dest: document`, `Mode: navigate`, `Site: none` | **200 image/jpeg** (a "private window" check passes) |
| `drive.google.com/uc?export=view&id=D` with the cross-site image headers | **403** at the first hop |
| `lh3/d/D=w220` with the cross-site image headers | 200 image/jpeg |
| `thumbnail?id=D&sz=w220` with the cross-site image headers | 302 → lh3 → 200 image/jpeg |

So Drive refuses cross-site image loads on `uc` and `usercontent` by Fetch Metadata (the `Sec-Fetch-*` headers), and
the 200 answers that curl, the Gmail-proxy UA and the Outlook UA got there say nothing about a mail app that renders in a
browser engine. lh3 does not look at those headers.

### 2.4 Failures and repeats

| Test | Result |
|---|---|
| Z (made-up id) on lh3, lh3 `=w220` | **400 text/html** ("Error 400 (Bad Request)"), `ACAO: *`, no cache header |
| Z on `thumbnail?sz=w220` | 302 to lh3 (thumbnail does not check the file) → 400 |
| Z on `uc?export=view` / `usercontent` | 303 → 404 text/html / 404 text/html |
| A, 40 sequential GETs of `lh3/d/A` (0.2 s apart) | 40 x 200 image/png 3,469 B |
| A, 40 sequential GETs of `thumbnail?id=A&sz=w220` | 40 x (1 redirect, 200 image/png 3,469 B) |

## 3. Dropbox results

The final `uc<random>.dl.dropboxusercontent.com` host is **not allowed** in this session: every request to it was
refused by the proxy (`connect_rejected, HTTP 403`), as the task expected. That is recorded as a result, not worked
around; `dl.dropboxusercontent.com` itself (no prefix) is allowed and was used for the host-swap form only.

| Link and form | UA | Chain | Final (as far as reachable) |
|---|---|---|---|
| L1 `...&dl=0` (as typed) | curl | 302 → `uc....dl.dropboxusercontent.com/cd/0/inline/<token>/file#` | proxy refused |
| L1 `...&dl=0` | chrome, gimg, outlook | **200 text/html**, `no-cache, no-store` | the **preview page** ("Dropbox - ShareX_OMYOuWSZE4.png"), ~250 KB of HTML: not a picture |
| L1 `...&raw=1` (the tool's output) | curl, gimg, outlook, chrome (also with cross-site `Sec-Fetch-*`) | 302 (`text/html`, 256 B, `no-cache, no-store`, `x-robots-tag: noindex, nofollow, noimageindex`) → `uc....dl.dropboxusercontent.com/cd/0/inline/<token>/file#` | proxy refused; **a new uc host and token on every request** |
| L1 `...&dl=1` | curl | 302 → `uc.../cd/0/inline/<token>/file?dl=1#` | proxy refused |
| L1 `...&dl=1` | chrome | 302 → `uc.../cd/0/get/<token>/file?dl=1#` (the download path) | proxy refused |
| L1 `/scl/fi/ID/name?raw=1` **without `rlkey`** | curl | 200 text/html | **"Log in to Dropbox"** page |
| L1 host swap `dl.dropboxusercontent.com/scl/fi/ID/name?rlkey=KEY` | curl, gimg, outlook, chrome + cross-site `Sec-Fetch-*` | **200 image/png, no redirect** | `Content-Disposition: inline; filename=...`, `Cache-Control: max-age=60`, `nosniff`; original PNG 943x509 RGBA (same SHA-256 for every UA) |
| L1 host swap with `&raw=1` / `&dl=1` | curl | 200 image/png | `inline` / **`attachment`** |
| L2 `/s/...png?raw=1` (old form; also `dl=0`, `dl=1`) | curl, gimg, outlook, chrome | **302 → `www.dropbox.com/scl/fi/h0u7xh3i9gf3rwgolk9oa/Screenshot-2016-11-30-12.02.14.png?rlkey=ul9u7lun6olkq633304b7r3bx&raw=1`** → 302 → `uc.../cd/0/inline/...` | proxy refused |
| L2 host swap `dl.dropboxusercontent.com/s/72qkqwv4wra3gfk/Screenshot%202016-11-30%2012.02.14.png` | curl | 200 image/png | PNG 768x383 RGB, `inline`, `max-age=60` |
| L3 (deleted) `dl=0`, `raw=1`, `dl=1` | every UA | **200 text/html**, `no-cache, no-store` | "Dropbox - File Deleted" page |
| L3 host swap | curl | 404 text/html | "Dropbox - 404" |

Chromium `<img>` (same page as 2.3): L1 `raw=1` and L2 `raw=1` broken here **because the proxy refused the uc host**
(`net::ERR_TUNNEL_CONNECTION_FAILED`), so this says nothing about readers; L1 `dl=0` broken (`ERR_BLOCKED_BY_ORB`: the
preview page); L3 `raw=1` broken (`ERR_BLOCKED_BY_ORB`: the "File Deleted" page); **L1 host swap loaded, 943x509**.
Dropbox set its own cookies in the fresh profile (`t`, `gvc`, `__Host-js_csrf`, `__Host-logged-out-session`,
`uc_session` on `.dropboxusercontent.com`).

## 4. Decisions, with the evidence

| Question (spec-round6.md 2.7, 2.11) | Decision | Evidence |
|---|---|---|
| Which Drive form should the tool output? | **`https://lh3.googleusercontent.com/d/ID`, as now** (2.11 question 1: confirm, no change to `driveAddress`) | 2.1 to 2.3: 200 with no redirect, original bytes, no cookie, `ACAO: *`, no CORP, one-day cache, identical for all four UAs, loads cross-site in Chromium; the only form apart from thumbnail that a browser draws |
| lh3 with a size suffix? | **No suffix** | 2.2: a suffix is a no-op at or above the picture's size and re-encodes below it (JPEG quality changes, `=s` drops the ICC profile, opaque alpha dropped); the tool already makes the small picture, so the original bytes are the right ones. If the lead ever wants a cap against huge uploads, `=wN` is the safer letter (keeps ICC) and `pictureLink` already reads it back |
| thumbnail? | **No** | 2.1: a 302 to the same lh3 address plus an uncached hop and a `NID` cookie; default `=s220` shrinks (C to 124x220, D to 220x220); `Vary: Sec-Fetch-*` on the hop |
| Does lh3 re-encode? (2.11 question 9) | **Not without a suffix** | 2.2: SHA-256 equal to Drive's download for A to D; format and alpha as uploaded. So a Drive file is served exactly as uploaded: an SVG or WebP put in Drive would reach readers as SVG or WebP (not tested here: no such file); the W-B76 gap for Drive addresses stays as 2.11 question 9 says |
| Does `?resourcekey=` break lh3? (T7) | **No, for files that need no key**; keep it | 2.1, 2.3: a made-up key gave identical bytes on A to D with and without `=w220`, in curl and Chromium. **Not tested:** a file that needs a key (does lh3 honour the key, or ignore it and refuse the file?) |
| Never `uc?export=view` | **Confirmed** | 2.3: 403 to cross-site image requests on `uc` and on `drive.usercontent.google.com`; broken in Chromium; would pass a tab check |
| Dropbox output | **`www.dropbox.com`, `rlkey` kept, `dl` removed, `raw=1`, as now** | 3: `dl=0` is the HTML preview page for browser, Gmail-proxy and Outlook UAs; `dl=1` heads for the download path; no `rlkey` = login page; `raw=1` heads for `/cd/0/inline/`. The documented form; its final hop could not be fetched here |
| Old `/s/` links | **Convert as now** (`raw=1` on the `/s/` path) | 3: Dropbox 302s them to the new `/scl/fi/` link with its `rlkey`, then on as above |
| `dl.dropboxusercontent.com/...` typed by a visitor (O6, kept as "other") | **Keeping it is right** | 3: it served the picture directly, inline, to every UA and in Chromium. Not proposed as the output: undocumented, and Dropbox staff advise against changing links beyond the documented parameters (picture-links.md 4, forum-report) |
| Dropbox redirect target `uc....dl.dropboxusercontent.com/cd/0/...` typed by a visitor (2.11 question 5) | Evidence for refusing it | 3: a different host and token on every request, served `no-store`; a stored copy is one request's one-time address (expiry itself not tested: the host is refused here) |

Notes for the page (proposals only, no wording): the private-window check (W-B91, W-B92) is a fair test for lh3 and
`raw=1` addresses, because lh3 answers a tab and an `<img>` the same way; it would mislead only for the `uc` forms the
converter never outputs. A deleted or unshared file fails silently in readers' mail (400 or 200 HTML), never as a message
to the sender.

## 5. What could not be tested here

- **Mail clients (T19):** Gmail web and apps, Outlook classic, new Outlook, Outlook.com, Apple Mail macOS and iOS,
  Thunderbird, Yahoo. Only their User-Agent strings were imitated (Gmail proxy, Outlook desktop); their real request
  headers, rendering engines and caches were not.
- **The Gmail image proxy itself:** its real fetch (headers beyond the UA, IP ranges, how long it caches lh3's `private,
  max-age=86400`) was not observed. Its UA string got the same bytes as everyone else.
- **Apple Mail Privacy Protection** (its preloading proxy): not testable.
- **Files that need a resourcekey** (T7 proper): none was found; only "an unneeded key is ignored" is shown.
- **Restricted files and Workspace-restricted files** (T8 proper: "Restricted", "Anyone in <organisation> with the
  link", admin-blocked external sharing): only a made-up id was tested.
- **The owner signed in** (T18 second half: does a signed-in owner see a private file load, which would make the owner's
  own check mislead?): not testable without the owner's account.
- **The Dropbox redirect target** `uc<random>.dl.dropboxusercontent.com` (T11's final hop, T12's 24-hour re-check, the
  final `Content-Type` and `Content-Disposition` of `raw=1` and `dl=1`): the proxy refuses that host, and it is a
  wildcard the session tools cannot allow (picture-links.md 8).
- **Throttling at scale** (T10 asks for 300; 40 + 40 were run) and Drive's "too many views" lock.
- **Other picture types in Drive** (SVG, WebP, GIF, HEIC): none found; what lh3 does with them is unknown.
- **Safari/WebKit and Firefox `<img>` behaviour**; only Chromium was run.
- **Stability over time** (days, weeks), and OneDrive T16, T17 (hosts not allowed; the converter refuses OneDrive anyway).

## 6. Owner-only checks (need the owner's files, accounts or devices)

1. The owner's own logo in the owner's Drive, shared "Anyone with the link": paste the share link into the tool on staging, copy the
   signature, and open the `lh3` address in a private window (expected: the picture, as in 2.1).
2. The same file set to "Restricted" (or a second, unshared file): the `lh3` address in a private window and in the owner's
   signed-in browser (T8 and T18 second half: what a reader sees, and whether the owner's own view misleads).
3. If the owner has a file whose share link carries `resourcekey=` (an older file, or a Workspace file): the tool's output in a
   private window, then the same address with the key removed (T7: does lh3 honour the key?).
4. If the owner uses Google Workspace: a file shared only inside the organisation (expected to fail for outside readers).
5. T19: one signature with a Drive picture and one with a Dropbox `raw=1` picture, sent from Gmail to Gmail web, iOS and
   Android, Outlook classic, new Outlook, Outlook.com, Apple Mail (Mail Privacy Protection on), Thunderbird and Yahoo;
   note which show the picture after allowing remote images; re-check after 7 days.
6. After sending, unshare or delete the file and re-open the received emails (does the picture go in each app, or does
   the app's proxy keep a copy?), which decides W-B89 (2.11 question 12).

## 7. How to repeat (scratch scripts, not kept in the repository)

```
# Drive (ID from section 1; no cookies; follow redirects only on the allowed hosts)
curl -sS -D - -o f.bin "https://lh3.googleusercontent.com/d/ID"
curl -sS -D - -o f.bin "https://lh3.googleusercontent.com/d/ID=w220"            # also =s220, =w2000
curl -sS -L -D - -o f.bin "https://drive.google.com/thumbnail?id=ID&sz=w220"     # also no sz, sz=w2000
curl -sS -L -D - -o f.bin "https://drive.google.com/uc?export=view&id=ID"
curl -sS -D - -o f.bin "https://drive.usercontent.google.com/download?id=ID&export=view" \
  -H 'Sec-Fetch-Dest: image' -H 'Sec-Fetch-Mode: no-cors' -H 'Sec-Fetch-Site: cross-site'   # 403 text/html
curl -sS -D - -o f.bin "https://lh3.googleusercontent.com/d/ID?resourcekey=0-MadeUpKeyForTest123"
# each of the above again with -A "<Gmail proxy UA>" and -A "<Outlook UA>"
# Dropbox
curl -sS -D - -o /dev/null "https://www.dropbox.com/scl/fi/FI/name.png?rlkey=RL&raw=1"   # 302 to uc....dl.dropboxusercontent.com
curl -sS -D - -o f.bin -A "<Gmail proxy UA>" "https://www.dropbox.com/scl/fi/FI/name.png?rlkey=RL&dl=0"   # 200 text/html preview
curl -sS -D - -o f.bin "https://dl.dropboxusercontent.com/scl/fi/FI/name.png?rlkey=RL"   # 200 image, inline
python3 -I -c "from PIL import Image; im=Image.open('f.bin'); print(im.format, im.size, im.mode)"
```
