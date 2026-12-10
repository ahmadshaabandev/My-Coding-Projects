---
title: AI images
<!-- feature:ai-free-previews -->
description: "Covers, newsletter headers and QR codes on backgrounds drawn by an AI model: POST /v1/ai/covers, POST /v1/ai/qr, brand presets, batches, signed cover URLs, what counts as a credit, the free preview, limits, errors, content rules and what is kept."
<!-- /feature:ai-free-previews -->
<!-- feature:no-ai-free-previews -->
description: "Covers, newsletter headers and QR codes on backgrounds drawn by an AI model: POST /v1/ai/covers, POST /v1/ai/qr, brand presets, batches, signed cover URLs, what counts as a credit, limits, errors, content rules and what is kept."
<!-- /feature:no-ai-free-previews -->
layout: doc
order: 3.8
nav: AI images
feature: ai
noindex: no-ai-index
---

The AI image tools make an Open Graph cover for a page, a newsletter header, a QR code for a link, game icons and thumbnails, and Roblox shirt and pants templates. In each, an AI model draws only the background, or the pattern of a clothing template. Your text, your logo and the QR code are drawn by the same renderer that draws every [[site.name]] card.

There are six ways to use them:

<!-- feature:ai-free-previews -->
- the free pages, with a preview that needs no account: the [OG image generator](/tools/og-image-generator), [bulk blog covers](/tools/bulk-blog-covers) and [AI QR code art](/tools/ai-qr-code-art);
<!-- /feature:ai-free-previews -->
<!-- feature:no-ai-free-previews -->
- the pages, signed in: the [OG image generator](/tools/og-image-generator), [bulk blog covers](/tools/bulk-blog-covers) and [AI QR code art](/tools/ai-qr-code-art), where every image costs [[ai.creditsPerImageText]] like one made through the API;
<!-- /feature:no-ai-free-previews -->
- the [Roblox thumbnail maker](/tools/roblox-thumbnail-maker) and the [Fortnite thumbnail maker](/tools/fortnite-thumbnail-maker), signed in, for game icons and thumbnails (only on these pages);
- the [Roblox clothing maker](/tools/roblox-clothing-maker), signed in, for shirt and pants templates (only on this page);
- **`POST /v1/ai/covers`** and **`POST /v1/ai/qr`** with an API key, one image per request;
- **`POST /v1/ai/batches`**, a cover for every item of a feed, a CSV file or a list;
- a **signed cover URL** (`GET /v1/ai/cover/...`) that you put in a meta tag: the cover is made the first time it is opened.

## What the AI does, and what it does not

- **The model never sees your text.** The image prompt is written by our server from your choices only, in our own words: a style, up to [[ai.maxPaletteColors]] colours, a motif and a layout (for a game image, scenes from a fixed list of keywords found in the title instead of a style and a motif; for a clothing template, a fabric and patterns from fixed lists of keywords found in its theme, with no layout). Titles, descriptions, site names, links and file names are never part of it. With the motif `auto`, our server picks a motif from a fixed list of keywords found in the title; the title itself is not sent.
- **It draws only the background, or the pattern of a clothing template.** It is asked for a calm, empty area where the text goes (for a game icon or a game image without a title, for a picture that fills the whole image: an icon&rsquo;s text reads by a soft shadow behind it; for a clothing template, for an even, all-over print that our renderer cuts into the template&rsquo;s regions), and for no text, letters, numbers, logos, watermarks, people, faces, hands, bodies, documents, forms or screens.
- **Every background is checked before it is used.** A second AI model looks at it for readable text, documents or forms, human faces, people or bodies, brand logos and nudity. A background that fails is drawn once more with a new seed; if it fails again, the request answers 422 `unclean_output` and nothing is charged. Cloudflare Workers AI also refuses some pictures itself (422 `content_flagged`, not charged). These checks are good, not perfect.
- **The model:** Black Forest Labs&rsquo; FLUX.2 [klein] model, run by Cloudflare Workers AI. The check is a second model on Cloudflare Workers AI.
- **No free-text prompt.** There is no way to describe a picture in your own words, to ask for a person, a face swap, an avatar or a likeness, a brand&rsquo;s logo, or a document such as an ID card.

## Styles, motifs and colours

| Field | Values |
| --- | --- |
| `style` | [[ai.styles]] |
| `motif` | `auto` (the default), or one of [[ai.motifs]] |
| `layout` | `left` (the default: a calm left half for the text) or `center` (a calm centre) |
| `palette` | Up to [[ai.maxPaletteColors]] colours, each `#rrggbb`. They are sent to the model as colour words and hex codes. |

Reference images, which a model may follow for the look of a background, are experimental. In our trial they steered the style only weakly, and they are offered only while they are switched on for the service.

## Covers

<!-- feature:ai-free-previews -->
`POST /v1/ai/covers` with an API key makes one cover or newsletter header, stores it and answers with its URL and the meta tags to paste. The dashboard and the free page use `POST /api/ai/covers` with your session, with the same fields.
<!-- /feature:ai-free-previews -->
<!-- feature:no-ai-free-previews -->
`POST /v1/ai/covers` with an API key makes one cover or newsletter header, stores it and answers with its URL and the meta tags to paste. The dashboard and the [OG image generator](/tools/og-image-generator) page use `POST /api/ai/covers` with your session, with the same fields.
<!-- /feature:no-ai-free-previews -->

```bash
curl [[site.url]]/v1/ai/covers \
  -H "Authorization: Bearer $LTC_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"title": "How we cut our build time in half", "site_name": "example.com", "style": "paper-cut", "palette": ["#1d3557", "#f1faee"], "layout": "left"}'
```

| Field | Required | What it is |
| --- | --- | --- |
| `title` | Yes | The text set on the cover by our renderer. |
| `description` | | A shorter line under the title. |
| `site_name` | | Shown at the bottom of the cover. |
| `style` | Yes, unless `preset_id` gives it | One of the styles above. |
| `palette`, `motif`, `layout` | | As above. |
| `preset_id` | | A brand preset: its style, colours, motif rule, layout, size and logo are used, and the fields of the request override them. |
| `logo_id` | | A logo you uploaded while signed in to the website (you confirm that it is yours or that you may use it), drawn on top by our renderer. It is never sent to the model that draws the background; the checking model looks at it once, when it is uploaded. [[ai.uploadNeedsText]] An upload is kept for [[ai.uploadHours]] hours unless a brand preset keeps it. |
<!-- feature:ai-free-previews -->
| `background_id` | | The background of a free preview made in the last [[ai.previewHours]] hours, or one drawn for your account in the last [[ai.backgroundHours]] hours, so the cover shows exactly that background. Without it a new background is drawn. |
<!-- /feature:ai-free-previews -->
<!-- feature:no-ai-free-previews -->
| `background_id` | | A background drawn for your account in the last [[ai.backgroundHours]] hours, so the cover shows exactly that background. Without it a new background is drawn. |
<!-- /feature:no-ai-free-previews -->
| `size` | | `cover` ([[ai.coverWidth]] x [[ai.coverHeight]], the default) or `header` ([[ai.headerWidth]] x [[ai.headerHeight]], for newsletters). |

The answer has `id`, `url` (the PNG), `width`, `height`, `size`, `background_id` (the background it shows; you can send it again until [[ai.backgroundHours]] hours after that background was first drawn<!-- feature:ai-free-previews -->, or [[ai.previewHours]] hours after the free preview it came from<!-- /feature:ai-free-previews -->: a background that is reused keeps the expiry it was drawn with), `credits_used` (always [[ai.creditsPerImage]]), `meta_tags`, `created_at` and `usage`. `meta_tags` holds `og:image`, `og:image:width`, `og:image:height`, `og:image:alt`, `twitter:card` and `twitter:image`, ready to paste into the page&rsquo;s `<head>`.

A new background for the same text is a new request: it costs [[ai.creditsPerImageText]] again.

An answer can take up to [[ai.requestMaxText]]: a background that fails the check is drawn once more, and each drawing and each check may take up to [[ai.timeoutSeconds]] seconds. Let your HTTP client wait that long. A request does not stop when its client disconnects or times out: it goes on working on our side, and if the cover is made, it is stored and charged [[ai.creditsPerImageText]], although the answer never reached you. You find it in the AI images tab of your dashboard (an API key cannot list AI images). Sending the request again with an API key makes and charges another cover. If the request cannot finish in the [[ai.waitUntilGraceSeconds]] seconds Cloudflare gives it after its client has gone, nothing is charged, but its credit stays held until at most [[ai.creditHoldText]] after the request started (`credits_held`, see [Errors](#errors)).

<!-- feature:ai-free-previews -->
## The free preview

The free pages make a preview without an account, after a Cloudflare Turnstile check that the visitor is a person. Previews are a feature of the website, not of the API. While a site cannot ask for that check, because its Turnstile widget is not set up yet, it makes no free preview: the pages say so, and a free preview answers 503 `not_configured` with `details.reason` `turnstile_not_configured`. Full-size images made with credits, on the pages, in the dashboard or through the API, never need the check.

- A cover preview is [[ai.previewWidth]] x [[ai.previewHeight]], a QR preview [[ai.qrPreviewPx]] x [[ai.qrPreviewPx]], both PNG with a small corner mark.
- From one network (an IPv4 address, or an IPv6 /64 network): [[ai.freePreviewsPerPageText]] per page or per QR link a day, and at most [[ai.freePreviewsPerDay]] free previews a day.
- A preview and the full-size background behind it are kept for [[ai.previewHours]] hours. Making the full-size cover from it, with its `background_id`, reuses that exact background.
- When the day&rsquo;s spending limit for free previews is reached, they answer 503 `ai_busy` until 00:00 UTC.
- A preview that fails after the image model answered (an image it could not use, a check that failed or ran out of time, or an image refused by the check twice) still counts as one of the day&rsquo;s previews, and as that page&rsquo;s or that link&rsquo;s preview of the day, because the model&rsquo;s work was spent. The answer says so. Nothing is charged.

<!-- /feature:ai-free-previews -->
## Brand presets

A brand preset holds a name, a style, colours, a motif rule (`auto` or one motif), a layout, a size (`cover` or `header`), and optionally a logo and reference images. You make and change presets in the dashboard&rsquo;s AI images tab or on the [bulk blog covers](/tools/bulk-blog-covers) page, or with an API key:

- `GET /v1/ai/presets` lists them, with their ids; `POST /v1/ai/presets` saves one (`name` and `style`, then optionally `palette`, `motif`, `layout`, `size` and `logo_id`);
- `GET`, `PATCH` and `DELETE /v1/ai/presets/{id}` read, change and delete one. A change sends only the fields that change; `"logo_id": null` removes the logo.

A logo saved in a preset is kept until no preset of your account uses it. Changing or deleting a preset does not change the covers already made from it.

## Batches

`POST /v1/ai/batches` makes a cover for every item, one by one, in the background:

```json
{ "preset_id": "YOUR_PRESET_ID", "source": { "rss_url": "https://example.com/feed.xml" } }
```

`source` is one of:

- `{ "rss_url": "..." }`: an RSS or Atom feed, read once;
- `{ "csv": "..." }`: CSV text with the columns `title`, then optionally `description` and `url`;
- `{ "items": [ { "title": "...", "description": "...", "url": "..." } ] }`.

`site_name`, optional, is shown on every cover; for a feed, the feed&rsquo;s own title is used when you leave it out. The request answers 202 with the batch and its items.

- `GET /v1/ai/batches` lists your batches, newest first (`?limit=` for fewer), without their items.
- `GET /v1/ai/batches/{id}` answers one with every item: its `status` (`queued`, `running`, `paused_no_credits`, `done`, `partial`, `failed` or `cancelled`), `total`, `counts` of items per state, `credits_used`, `zip_url` once a cover is finished, and per item its state, its cover&rsquo;s URL or its error.
- `GET /v1/ai/batches/{id}/zip` downloads the finished covers in one ZIP file.
- `POST /v1/ai/batches/{id}/resume` runs a paused batch again; `POST /v1/ai/batches/{id}/cancel` cancels the items that have not started. The covers already made are kept, and a cover that was already charged is done, not cancelled. A cover that is being made when you cancel is finished: charged if it is made, and cancelled or failed, uncharged, if not. The batch then finishes: at once, or, when that try stopped on our side without an answer, once the try has timed out, [[ai.batchClaimTimeoutText]] after it started. In the rare case that no try of that cover is left by then, cancel the batch again after that time, through the API, or the daily clean-up ends it once the batch has had no activity for [[batch.staleAfterDays]] days.

The dashboard&rsquo;s AI images tab shows the same, and we email you when a batch has finished, unless you cancelled it. The feed is fetched by our server in the same way as the Open Graph checker fetches a page.

Each finished cover costs [[ai.creditsPerImageText]], taken when it is stored. When the credits run out, the batch pauses with the status `paused_no_credits` and a `paused` object that says why (`paused.reason` `quota_exceeded` or `ai_credits_required`); no cover is made or charged without a credit. Add credits, then resume it. A cover that fails is not charged, and a cover that was charged does not fail: if a try took its credit and then failed on our side, that cover ends done, charged once. The same holds when the batch is then paused, resumed or cancelled, or new AI images are paused (see [When new AI images are paused](#when-new-ai-images-are-paused)): a cover that was charged is never failed or cancelled, and once done it is counted in the batch&rsquo;s `credits_used` and included in its ZIP. A cover that failed or was cancelled was not charged.

When your account has the credits but they are held by its other AI image requests (`credits_held`, see [Errors](#errors)), the batch does not pause at once, and no cover fails for it. The cover waits without using one of its attempts: it is tried again after the answer&rsquo;s `Retry-After`, at least [[ai.batchRetrySeconds]] seconds later, and when those tries run out it is queued again for the time the hold ends at the latest. A cover that has waited this way for longer than about [[ai.bulkHeldWaitText]] pauses the batch instead: `paused_no_credits` with `paused.reason` `credits_held`, and nothing charged for the covers not made yet. Resume it then: a held credit is free again at the latest [[ai.creditHoldText]] after the request that holds it started.

A cover that an earlier try stored but could not charge (an error on our side) is charged by the next try, once, without being drawn again; the credit that try held stays held for that cover until then, at most [[ai.creditHoldText]] after that try started. Unless a try charges it first, our daily clean-up deletes it after it is [[ai.unpaidKeepDays]] days old (a batch left paused that long, for example), and it is never charged; a later try of that item then makes a new cover and charges it once. A cover that another try is still making, or has just failed to (`cover_in_progress`, see [Errors](#errors)), does not fail either: it waits in the same way, without using one of its attempts, and when those tries run out it is queued again. A cover that has waited this way for longer than about [[ai.bulkHeldWaitText]] pauses the batch: `paused_no_credits` with `paused.reason` `cover_in_progress`, and nothing charged for the covers not made yet. Resume it: that cover is then made, or charged once if it was made already.

## Signed cover URLs

A signed cover URL makes a cover from a preset the first time someone opens it, and serves the stored cover after that:

```text
[[site.url]]/v1/ai/cover/YOUR_SITE_ID.png?preset=YOUR_PRESET_ID&title=Hello+world&description=A+first+post&sig=...
```

It is signed with your site secret exactly like a card URL: see [the signed message](/docs/signed-urls#the-signed-message). The URL takes `preset`, `title`, `description` (optional) and `sig`, and nothing else. A signed cover is made and charged once; later views are served from storage and cost nothing. If you delete the cover, the next view makes a new one and charges it. Views that come while the cover is being made (link previews often fetch an image several times at once) make nothing while it is made: they wait for it, for as long as making it may take (up to [[ai.claimWaitSeconds]] seconds), and get the same cover at no charge. If the request that makes it ends without a cover, the waiting views do not make it themselves: a refused cover is answered with the same refusal (422, without a new try), an account that cannot pay gets 402, and any other view gets 503 `ai_busy` with `details.reason` `cover_in_progress` and a `Retry-After` header of [[ai.busyRetrySeconds]] seconds, all uncharged. A view that has waited as long as making the cover may take, and still finds it unfinished, gets the same 503 answer. The next view after that makes the cover, and it is charged once. A view that gives up before the cover is ready (a crawler that stops waiting) does not by itself stop it: the cover goes on being made for up to [[ai.waitUntilGraceSeconds]] seconds after that view has gone; if it is ready by then, it is stored and charged, and the next view is served it. If the request that makes it is stopped all the same, before it has stored the cover (while it draws or checks the background, for example), views get that 503 until at most [[ai.creditHoldText]] after that request started, and the credit it held stays held until then; the next view after that makes the cover, and it is charged once. If the request that made it was stopped after storing the cover but before charging it, the next view charges it and is served it; if it was stopped while charging it, or its charge failed on our side, views get that 503 for up to [[ai.creditHoldText]] after that request started, and the credit it held stays held until then; the next view then charges the cover once. A cover that is still not paid for is deleted by our daily clean-up after it is [[ai.unpaidKeepDays]] days old, and is never charged; the next view then makes a new cover, as for a first view, and it is charged once. A cover is served, from this URL and from its `/i/ai/` address, only once it is paid for: until then its `/i/ai/` address answers 404 and the AI images tab of your dashboard does not list it. A `HEAD` request never makes or charges a cover; for a cover that is stored but not paid for yet, it answers as for one not made yet (`x-ltc-cache: miss`).

## QR codes

`POST /v1/ai/qr` with an API key (or `POST /api/ai/qr` with your session) makes a QR code for one link on an AI background:

```json
{ "url": "https://example.com/menu", "style": "watercolor", "palette": ["#2a9d8f"] }
```

`motif` (optional, `auto` by default) chooses what is drawn around the plate.
<!-- feature:ai-free-previews -->
`background_id` (optional) names the background of a free QR preview, or a QR background drawn for your account in the last [[ai.backgroundHours]] hours (the `background_id` of an earlier QR code&rsquo;s answer): the code is then set on exactly that picture, which is not drawn again. It costs [[ai.creditsPerImageText]], like any QR code.
<!-- /feature:ai-free-previews -->
<!-- feature:no-ai-free-previews -->
`background_id` (optional) names a QR background drawn for your account in the last [[ai.backgroundHours]] hours (the `background_id` of an earlier QR code&rsquo;s answer): the code is then set on exactly that picture, which is not drawn again. It costs [[ai.creditsPerImageText]], like any QR code.
<!-- /feature:no-ai-free-previews -->
The answer has `id`, `png_url` (a [[ai.qrFullPx]] x [[ai.qrFullPx]] PNG), `svg_url` (the QR code and its plate alone, as SVG), `width`, `height`, `verified` (always `true`), `attempt` (which drawing passed the read-back check), `encoded_url` (the text the code holds), `background_id` (the picture the code is set on; you can send it again until [[ai.backgroundHours]] hours after that picture was first drawn<!-- feature:ai-free-previews -->, or [[ai.previewHours]] hours after the free QR preview it came from<!-- /feature:ai-free-previews -->: a picture that is reused keeps the expiry it was drawn with), `credits_used` (always [[ai.creditsPerImage]]), `created_at` and `usage`.

As for a cover, an answer can take up to [[ai.requestMaxText]], and a request does not stop when its client disconnects or times out: if the code is made, it is stored and charged [[ai.creditsPerImageText]], and you find it in the AI images tab of your dashboard. Sending the request again with an API key makes and charges another code.

- **The code is real and plain.** It is made by an ordinary QR library with error correction level [[ai.qrErrorCorrection]], and drawn on a solid light plate with a quiet border of [[ai.qrQuietZoneModules]] modules, its dark squares at a contrast of at least [[ai.qrMinContrast]]:1 against the plate, at least [[ai.qrMinWidthPercent]]% of the image width. The AI model draws only the picture around the plate, and never sees the link.
- **It is read back before you get it.** Our server draws the image and decodes it, at full size and at one third of the size; the decoded text must equal your link exactly. If it does not, the code is made larger, then plain black on white. A code that still does not read back is never returned or charged. No check covers every phone camera, printer and screen, so scan it with your own phones before you print. A longer link makes a code with more, smaller squares: a [[ai.maxUrlChars]]-character link needs [[ai.qrMaxUrlModules]] across. To keep every square at least [[ai.qrPrintModuleMm]] mm in print, print the PNG at least [[ai.qrPrintPngCm]] cm wide for a link of up to [[ai.qrPrintLongLinkChars]] characters as the code holds it (the `encoded_url` of the answer; spaces and accented or non-Latin letters make it longer than the link you sent), and at least [[ai.qrPrintPngLongCm]] cm for a longer one. For the SVG, print the whole file at least [[ai.qrPrintSvgCm]] cm and [[ai.qrPrintSvgLongCm]] cm wide.
- **It is static.** The link itself is in the code, with no redirect of ours in between.
- **Links that are refused** (422 `url_refused`, with `details.reason`): anything but http or https (`not_http`), more than [[ai.maxUrlChars]] characters, a user name or password in the address, an IP address as the host, a known link shortener (`shortener`), a domain that Cloudflare&rsquo;s security DNS resolver blocks as malware or phishing (`blocked_domain`), and our own blocklist. Refusals are recorded, so that we can look into abuse.

Anyone can report a QR code from the [tool page](/tools/ai-qr-code-art#report) or at [[site.supportEmail]].

## What counts

A credit here is one image of your allowance, the same unit as a card image.

- A full-size AI image costs [[ai.creditsPerImageText]]: a cover, a newsletter header, a QR code, a new background for the same text, each finished cover of a batch, and the first view of a signed cover URL. A game icon costs [[ai.iconCreditsText]] and a [[ai.thumbnailWidth]] × [[ai.thumbnailHeight]] game thumbnail [[ai.thumbnailCreditsText]], paid together from the monthly images or from one top-up. A Roblox shirt or pants template costs [[ai.creditsPerImageText]].
- [[ai.paidByText]]
<!-- feature:ai-free-previews -->
- Previews are free. A refused, flagged or failed request, one that answers 504 because the model took too long, and a QR code that does not read back are never charged.
<!-- /feature:ai-free-previews -->
<!-- feature:no-ai-free-previews -->
- A refused, flagged or failed request, one that answers 504 because the model took too long, and a QR code that does not read back are never charged.
<!-- /feature:no-ai-free-previews -->
- A request whose client disconnects or times out before the answer is not one of these: it goes on working, and if its image is made, it is charged and listed in the AI images tab of your dashboard. A request can take up to [[ai.requestMaxText]]; let your client wait that long rather than send it again.
- A request that answers with an error from our side after its image was counted is not one of these either: the image counts and is listed in the AI images tab of your dashboard.
- A cover or QR code is served from its `/i/ai/` address, and listed in the AI images tab of your dashboard, only once it is paid for. One whose charge did not complete (its request stopped, or failed on our side, after storing it) costs nothing: its address, and the SVG of a QR code, answer 404, and it is not listed. A signed cover is charged once by a later view (see [Signed cover URLs](#signed-cover-urls)), and a cover of a batch by the batch&rsquo;s next try at it; it is served from then on. One that is still not paid for is deleted by our daily clean-up after it is [[ai.unpaidKeepDays]] days old, with its files, and is never charged; a later view of that signed cover URL, or a later try of that batch item, then makes a new cover (a new picture, made under the same limits and checks as a first one) and charges it once.
- On the [[plan.free.name]] plan, a full-size AI image carries the corner mark, like every image made on that plan, except a clothing template, which carries no mark.

## Limits

| Limit | Value |
| --- | --- |
| Colours per image | [[ai.maxPaletteColors]] |
| Logo | PNG or JPEG, at most [[ai.maxLogoKb]] KB and [[ai.maxLogoPx]] x [[ai.maxLogoPx]] pixels |
| Reference images | Up to [[ai.maxReferences]], PNG or JPEG, at most [[ai.maxReferencePx]] x [[ai.maxReferencePx]] pixels and [[ai.maxReferenceKb]] KB each |
| AI images per account | [[ai.maxImagesPerAccountPerDay]] per UTC day, every background drawn counted, redrawn ones included |
| Logo uploads per account | [[ai.maxUploadsPerAccountPerDay]] per UTC day, refused ones included |
| QR code link | [[ai.maxUrlChars]] characters |
<!-- feature:ai-free-previews -->
| Free previews | [[ai.freePreviewsPerDay]] per network per UTC day, [[ai.freePreviewsPerPageText]] per page or QR link |
<!-- /feature:ai-free-previews -->
| One call to the model (a drawing or a check) | [[ai.timeoutSeconds]] seconds; a longer call ends the request with 504, not charged |
| One request, until its answer | Up to [[ai.requestMaxText]]: a background that fails the check is drawn once more, and each drawing is checked |

Our side also has a daily spending limit for AI images. When it is reached, new AI images answer 503 `ai_busy` until 00:00 UTC, and nothing is charged.

## Errors

Every error has the usual body, `{ "error": { "code", "message", "docs", "details" } }`.

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `invalid_request` | A field is missing or not allowed: an unknown style or motif, a colour that is not `#rrggbb`, too many colours. The message names the field. |
| 402 | `quota_exceeded` | No credits are left for this image. |
| 402 | `ai_credits_required` | Only the monthly images of the [[plan.free.name]] plan are left, and they do not pay for AI images. A top-up does. Also for a logo upload from such an account. |
<!-- feature:ai-free-previews -->
| 403 | `turnstile_failed` | The free page&rsquo;s check that you are a person did not pass. Website only. |
<!-- /feature:ai-free-previews -->
| 404 | `not_found` | A `background_id`, `logo_id`, `preset_id` or batch that is not on your account, or no longer kept. |
| 422 | `content_flagged` | Cloudflare Workers AI refused to make the picture. Not charged. |
| 422 | `unclean_output` | The background failed the check twice. Not charged; try another style or motif. |
| 422 | `upload_refused` | A logo or reference image is too large, not PNG or JPEG, or failed the check. |
| 422 | `url_refused` | The QR link is refused; `details.reason` says why. |
<!-- feature:ai-free-previews -->
| 429 | `rate_limited` | Too many requests, or the free previews of the day are used up. |
<!-- /feature:ai-free-previews -->
<!-- feature:no-ai-free-previews -->
| 429 | `rate_limited` | Too many requests. |
<!-- /feature:no-ai-free-previews -->
| 502 | `ai_unavailable` | The AI model answered with an error. Not charged; try again. |
| 503 | `ai_busy` | Not charged; try again after the `Retry-After` header (in seconds). Without `details.reason`: the daily spending limit for AI images is reached, until 00:00 UTC. `details.reason` `credits_held`: your account has the credits, but they are held by your other AI image requests (not a 402, as a held credit can come back). Usually those are images being made right now, and `Retry-After` is [[ai.busyRetrySeconds]] seconds. A request that stopped before it finished (its client went away and it could not finish in time, or it stored a cover whose charge then failed on our side, for example) holds its credit until at most [[ai.creditHoldText]] after it started; the message then names that time, and `Retry-After` lasts until it. `details.held_until` is when the first of the holds ends at the latest, and `details.retry_after_seconds` repeats `Retry-After`. `details.reason` `cover_in_progress`: another request is making the same cover (a signed cover URL or a batch), or has just failed to; `Retry-After` is [[ai.busyRetrySeconds]] seconds. |
<!-- feature:ai-free-previews -->
| 503 | `not_configured` | The AI image tools are not switched on, or are paused: see [When new AI images are paused](#when-new-ai-images-are-paused). On the website, a free preview also answers it while the site cannot ask for the check that you are a person (`details.reason` `turnstile_not_configured`, see [The free preview](#the-free-preview)). |
<!-- /feature:ai-free-previews -->
<!-- feature:no-ai-free-previews -->
| 503 | `not_configured` | The AI image tools are not switched on, or are paused: see [When new AI images are paused](#when-new-ai-images-are-paused). |
<!-- /feature:no-ai-free-previews -->
| 504 | `ai_timeout` | A call to the model (a drawing or a check) took longer than [[ai.timeoutSeconds]] seconds. Not charged. |

## When new AI images are paused

We can pause the AI image tools on our side. Then only new AI images stop; what was already made stays yours:

- Every image that is already online keeps its link under `/i/ai/` and stays online for as long as it is kept (see [What is kept](#what-is-kept)); a cover or QR code whose charge did not complete stays offline (see [What counts](#what-counts)).
- A signed cover URL whose cover was already made and paid for keeps showing that cover, to `GET` and `HEAD`, at no charge. Any other signed cover URL answers 503 `not_configured`: no cover is made or charged. After a change of plan, the cover keeps the mark it was made with until new AI images are back.
- These keep working, with an API key under `/v1/ai/` or with your session under `/api/ai/`: `GET /v1/ai/presets`, `GET` and `DELETE /v1/ai/presets/{id}`, `GET /v1/ai/batches`, `GET /v1/ai/batches/{id}`, `GET /v1/ai/batches/{id}/zip` and `POST /v1/ai/batches/{id}/cancel`; and, with your session, `GET /api/ai/assets` and `DELETE /api/ai/assets/{id}`. The form that reports a QR code keeps working too.
<!-- feature:ai-free-previews -->
- These answer 503 `not_configured`: everything that would make, check or upload an image (the free previews, covers, QR codes, logo uploads, new batches and `resume`), and creating or changing a preset (`POST` and `PATCH`). The covers of a running batch that were not made yet fail, uncharged, and a cover that a try already charged is done, charged once; a batch paused for credits stays paused.
<!-- /feature:ai-free-previews -->
<!-- feature:no-ai-free-previews -->
- These answer 503 `not_configured`: everything that would make, check or upload an image (covers, QR codes, logo uploads, new batches and `resume`), and creating or changing a preset (`POST` and `PATCH`). The covers of a running batch that were not made yet fail, uncharged, and a cover that a try already charged is done, charged once; a batch paused for credits stays paused.
<!-- /feature:no-ai-free-previews -->
- The dashboard&rsquo;s AI images tab says &ldquo;New AI images are paused.&rdquo; and shows your recent AI images, with Copy link and Delete, and your finished batches with their ZIP.

## Content rules

The [terms](/terms#4b-ai-images) apply to every AI image. In short, it may not be used for nudity or sexual content, real people&rsquo;s faces, face swaps, avatars or likenesses, logos of brands that are not yours, documents, IDs or anything that looks like a verification document, impersonation, misleading QR codes, or QR codes that lead to phishing or malware. Upload only logos and reference images that are yours or that you may use. We may refuse or remove an image and suspend an account that breaks these rules.

## What is kept

<!-- feature:ai-free-previews -->
- **Previews,** and the full-size background behind each: [[ai.previewHours]] hours, then deleted.
<!-- /feature:ai-free-previews -->
- **Backgrounds drawn for your account** (reusable with `background_id`): [[ai.backgroundHours]] hours, then deleted.
- **Full-size covers, headers, QR codes, game icons, game thumbnails and clothing templates:** until you delete them (in the dashboard&rsquo;s AI images tab) or your account is deleted. A cover named in meta tags must not disappear. One whose charge did not complete is not listed there (see [What counts](#what-counts)); unless a later view or try charges it, our daily clean-up deletes it once it is [[ai.unpaidKeepDays]] days old.
- **Logos and reference images:** [[ai.uploadHours]] hours, for the images you make with them, unless saved in a brand preset; then until you delete the preset or your account.
- **Batches:** a batch and its items (the titles, descriptions and links, and the address of its feed) are kept until your account is deleted.
- **Signed cover URLs:** the record that a signed cover was counted (no text from the cover) is kept for [[ai.signedCoverChargeDays]] days from that count, so the cover is not counted again.
- **Refused QR links and abuse reports:** [[ai.abuseRetentionDays]] days, so that we can look into abuse.

The [privacy policy](/privacy) says what is sent to Cloudflare Workers AI.
