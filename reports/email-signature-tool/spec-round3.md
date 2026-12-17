# Email signature tool, round 3: addendum to the build spec

Written 2026-12-17 for branch `signature-1216` (head `8a00dc1`), staging only. It adds to `spec.md` (version 1) and
`spec-round2.md` (round 2) and wins where they differ. Paths are relative to `linktocard/` unless they start with
`reports/`. "SIG2" is `/tmp/claude-0/-home-user-My-Coding-Projects/70f133a4-117f-556d-9972-d1c5365e2e92/scratchpad/sig-r2/`
(its `research/icons.md` holds every network's brand rules with evidence labels); "LIZ" is
`/tmp/claude-0/-home-user-My-Coding-Projects/70f133a4-117f-556d-9972-d1c5365e2e92/scratchpad/li-zip-1797513287/`, the
owner's LinkedIn files, extracted untouched. Every visitor-visible sentence named here is a draft in
`reports/email-signature-tool/wording.md`, "Added during the build", subsection "Round 3"; none is approved.

What the owner asked (2026-12-17): (1) LinkedIn as a logo from LinkedIn's official file, which the owner downloaded
after accepting LinkedIn's brand terms and attached, following LinkedIn's rules for size, spacing and colour; (2) keep
Instagram and add a logo size slider (for example 16-40 px, separate from the contact icon size); below a network's
minimum (Instagram 30 px) a clear note and, per network, its minimum or a word link, without blocking the signature,
counted in the size meter; (3) dark mode: for black logos offer the official white version or a light badge, only as
the brand rules allow, and warn when logos would disappear; (4) the phone preview must not cut off the last logo;
(5) Telegram: refuse usernames that end in "_" or have invalid characters (5-32 characters, letters, digits and _).

What this round reverses:
- spec-round2.md 1.3 and 6.1 (LinkedIn is a word): LinkedIn is a logo, drawn from LinkedIn's own files, while
  `SIGNATURE.linkedinLogo` is true (1.1).
- spec-round2.md 1.5 (three logo sizes, smallest 30): a slider from 16 to 40; 30, 36 and 42 stay served (1.2).
- spec-round2.md 1.6 (black logos kept as drawn, no choice): a warning and a choice per network (1.3).
- spec-round2.md 3.4 `telegramHref` ("starting with a letter"): dropped; the owner's rule only (1.5).
- Instagram's minimum: 29 (icons.md 2.3) becomes the owner's 30.

---

## 1. Decisions

### 1.1 LinkedIn logo (owner item 1, ruling R1)

**The files** (measured here with Pillow on LIZ; "opened"):

| File | sha256 | Pixels | Colour of every pixel with alpha > 0 | [in] box | Registered mark |
|---|---|---|---|---|---|
| `LI-In-Bug.png` | `3c0149f26168b5fe0f43e68664abe40341a6443b3cd435d18a73e12f64f8b600` | 635 x 540, 8-bit RGBA, not interlaced | `#2867b2` only | x 0-536, y 0-535 (537 x 536) | x 560-634, y 466-539 (75 x 74, bottom right) |
| `InBug-Black.png` | `b80ab65537aad1b5013da98fe82d1c36c1bb4ca896fe7829a880cc5f307693ca` | 840 x 779, same format | `#000000` only | x 0-779, y 0-778 | x 798-839, y 627-668 (42 x 42) |
| `InBug-White.png` | `ed22a5ab46c171e3449708ff34923de7298da00ac204c7f85444db05bf888791` | 840 x 779, same format | `#ffffff` only | as black | as black |

All three have 17 alpha levels (0, 16, 32 ... 240, 255). The letters "in" are transparent in all three files (the
square is opaque around them): on a dark background they show the background. That is how LinkedIn drew them; we do
not fill them. The blue is the file's `#2867b2`, not the `#0A66C2` of palette sites (icons.md 2.1 marked that value
unverified). `LI-China-In-Bug.png` is not used, copied or published, nor is the zip.

**Glyphs** (appended after `threads`, in this order; the ids are in every URL and never change):

| id | Source file | Colour served (its `brand`, the only one) | `versions` | `art` | `tile` |
|---|---|---|---|---|---|
| `linkedin` | `LI-In-Bug.png` | `2867b2` | `{ black: 'linkedinblack', white: 'linkedinwhite' }` | 635 x 540 | `forbidden` |
| `linkedinblack` | `InBug-Black.png` | `000000` | `{}` | 840 x 779 | `forbidden` |
| `linkedinwhite` | `InBug-White.png` | `ffffff` | `{}` | 840 x 779 | `forbidden` |

Each: kind `social`, network `linkedin`, `anyColour` false, `variants` `{}`, `plate` null, source set `linkedin`. URLs:
`/i/s1/linkedin-2867b2-{px}.png`, `/i/s1/linkedinblack-000000-{px}.png`, `/i/s1/linkedinwhite-ffffff-{px}.png`; any
other colour for these ids is refused (404, like any unknown image).

**Recipe from the file's own pixels** (generator, no new dependency):
1. Read `scripts/signature-icons/linkedin/{file}`; stop unless its sha256 equals `art.sha256`.
2. Decode with `node:zlib`: IHDR must be 8-bit RGBA (colour type 6), not interlaced; concatenate the IDAT chunks,
   inflate, undo the five row filters (4 bytes per pixel). Anything else stops the run. Decode each file once per
   process.
3. Stop unless the size equals `art` and every pixel with alpha > 0 has the RGB of `brand`.
4. Size: device height `Hd = 2 * px`; CSS width `w = Math.ceil((px * W) / H)` (integers, W x H = `art`); canvas
   `2w x Hd`. One scale factor `Hd / H` on both axes, so nothing is stretched: the artwork takes the left `Hd * W / H`
   device columns, the rest (under 2 device pixels) on the right is transparent.
5. Exact-area box filter in integers: in units of `1 / Hd` of a source pixel, source column x spans
   `[x*Hd, (x+1)*Hd)` and target column i spans `[i*H, (i+1)*H)`; their overlap `ox(i, x)` is an integer (rows the
   same, `oy`). Target alpha = `Math.round(sum(alpha(x, y) * ox(i, x) * oy(j, y)) / (H * H))` (every sum stays below
   2^53). Then the 16 coverage levels every glyph uses (`ALPHA_LEVELS`), white share 0.
6. The palette PNG and recipe as for every glyph, with IHDR `2w x Hd` (the recipe head already carries the IHDR, so
   `src/signature/icon-png.ts` is unchanged).

So the PNG our route serves is LinkedIn's own artwork, scaled down, in the file's own colour, with the registered mark:
nothing is recoloured, reshaped or redrawn. As for every icon, edge transparency is kept to 16 levels (within 9 of the
exact scaling, on 0-255).

CSS widths (`w`; files are 2x) at some of the served sizes: blue file 22:26, 24:29, 30:36, 36:43, 40:48, 42:50; black
and white files 22:24, 24:26, 30:33, 36:39, 40:44, 42:46.

**Colour** (the "Colour of icons and logos" choice of round 2; LinkedIn allows only its own blue, black and white
files, icons.md 2.1, official page via search):

| Choice | LinkedIn is drawn with | Named in W-I32 ("keep their own colours") |
|---|---|---|
| Brand colours | `linkedin` (blue) | no |
| Black | `linkedinblack` | no |
| White | `linkedinwhite` | no |
| Main colour, Grey, Your own | `linkedin` (blue) | yes |

The dark-background choice "white" (1.3) uses `linkedinwhite`.

**Minimum size.** 21 px tall on screen, measured on the [in] box (icons.md 2.1, official page via search). The blue
file's box is 536 of its 540 rows, so a 21 px logo has a 20.8 px box: `logoNetworkMinPx.linkedin = 22` (box 21.8 px
blue, 22 px black and white). Below 22 the visitor chooses its minimum or a word (1.2).

**Clear space.** icons.md 2.1 records "one [in] width/height" (third party, unverified): `logoNetworkClearRatio.linkedin
= 1`, so the empty space around the LinkedIn logo is at least its height on every side the signature controls: the
gaps next to it, the spacer rows above and below its row, and a lead or trail cell where the layout puts a picture, a
bar or a divider line next to its row (2.2). If LinkedIn's own page gives less, lowering that number changes HTML
only, no URL.

**Other LinkedIn rules honoured** (icons.md 2.1): only LinkedIn's files (the Font Awesome redraw is never used); no
container, tile or circle; it links only to linkedin.com (`socialHostOk`, round 2); it is the same height as the other
logos, so it is not the most prominent element; alt text "LinkedIn".

**The switch** (the "slot"). `SIGNATURE.linkedinLogo` in `src/config.ts`, `true` now. The generator writes it into
`ICON_DATA.logos.linkedinLogo`.
- `true`: `SOCIAL_NETWORKS` gives LinkedIn the logo `linkedin`, and the route serves the three glyphs.
- `false`: LinkedIn is round 2's word in the logo row, the route answers every `linkedin*` URL like an unknown image
  (`next()`), SHRINK does not count such an address as ours, and the recipes stay in `icon-data.ts` (an `s1` recipe
  is never removed). Turning it off after production emails use the logo breaks those logos (their alt text shows).
  The sentences that say LinkedIn is a logo (W-I24, W-D3 item 5, W-F7, W-I70 as changed in round 3) are only true while
  it is on: a Node test fails when `linkedinLogo` is false and the page still holds them.

**Files in the repository.** The three used files, byte for byte, in `scripts/signature-icons/linkedin/`, with
`NOTICE` (text in 3.6). Nothing under `scripts/` is published (the site build publishes `site/public` only). README
"Licences and attribution" gets a LinkedIn line, `SOURCES.md` a LinkedIn section, and the served licence file
`site/public/assets/signature-licences.txt` a section 3a (W-I71).

### 1.2 Logo size slider and network minimums (owner item 2, ruling R2)

**Slider**: one `<input type="range">`, 16 to 40 in steps of 1, default **36** (round 2's "Medium", so the default
output is unchanged), its value shown next to its label ("Logo size: 36 pixels"). It sets the height of every logo
and of our link icon. Contact icons keep following the text size (round 2, `contactIconPx`), so the two sizes are
separate. Bounds and default in `src/config.ts` (3.1).

**Sizes the route serves** (CSS px; files 2x; "existing URLs unchanged" means the round 2 sizes 30, 36, 42 stay):

| Glyphs | Sizes |
|---|---|
| contact glyphs (`office` ... `pin`) | 14, 16, 18 (unchanged) |
| `link`, `x`, `facebook`, `github`, `tiktok`, `whatsapp`, `telegram`, `pinterest`, `threads` | 16 to 40, and 42 (26 sizes) |
| `instagram` | 30 to 40, and 42 (12 sizes) |
| `linkedin`, `linkedinblack`, `linkedinwhite` | 22 to 40, and 42 (20 sizes) |

Rule: for glyphs that are not contact glyphs, the sorted union of `socialIconPx` (30, 36, 42) and `logoMinPx` ..
`logoMaxPx`, without the sizes below the glyph's network minimum. Our server never hands out a logo below its
network's minimum, even for a hand-made URL. 42 is no longer offered by the page and stays served for round 2
signatures. Recipes: 27 contact + 306 others = 333 (57 in round 2).

**Network minimums** (`logoNetworkMinPx`; evidence labels of icons.md):

| Network | Minimum (logo height) | Evidence |
|---|---|---|
| Instagram | 30 | the owner's figure; icons.md 2.3: "never smaller than 29 x 29 px" (official page, via search) |
| LinkedIn | 22 | 21 px on the [in] box (official page, via search), 22 for the whole file (1.1) |
| Facebook | 16 | "16 px wide" (official page "updated December 2024", via search); the slider never goes below it |
| X, GitHub, TikTok, WhatsApp, Telegram, Pinterest, Threads | none | not found (icons.md 2.4-2.12; TikTok's "5 px and 14 px" are for unclear lockups, unconfirmed) |
| our link icon | none | ours |

**Below a minimum.** For each network drawn as a logo whose minimum is above the slider value (only Instagram and
LinkedIn can be), one note names them with their minimums (W-I81, each name as W-I82), and each gets a choice
`logo_min_<id>`:
- `min` (default): drawn at its minimum size (2.3). It is taller than the others; its row is as tall as it, the other
  cells keep the slider's size and sit in the middle.
- `word`: round 2's word cell at the slider's height (2.3).

The rest of the signature follows the slider; nothing is refused and no error is shown.

**Clear space and gaps.** Each item's clear space `c = Math.ceil(px * ratio)`: ratio `logoClearRatio` 0.5 (round 2's
half-size gap, which covers Instagram's "half the glyph", Facebook's "width / 2" and Threads' "width / 4") or the
network's `logoNetworkClearRatio` (LinkedIn 1); a word cell uses the slider size and 0.5. The gap between two
neighbours is the larger of their two `c`. With an even size, no LinkedIn and nothing at a minimum, every gap is
`size / 2`: round 2's HTML at 30 and 36 is unchanged.

**Rows** as round 2 (at most 7 items, at most 343 px with what stands beside the column), counting the real widths
(LinkedIn is wider than tall), the real gaps and the lead and trail cells of 2.2.

**Size meter.** `signaturePictures` lists each logo with the glyph, colour and size actually written (a logo at its
minimum at that size, LinkedIn's file, a white version) and its exact bytes from `ICON_DATA`; the meter, the size
guide and W-I20 count them as in round 2.

### 1.3 Dark mode (owner item 3, ruling R3)

**The check.** `darkLogos(data, options)`: every network logo the row draws (logo style, not compact, after the
minimum choice of 1.2, before the dark choice below) whose drawn colour has a contrast below
`SIGNATURE.iconContrastMin` (3) with `#121212`, in field order, with its ratio. Measured (WCAG formula):

| Colour | on `#121212` | on white |
|---|---|---|
| `000000` (X, TikTok, Threads, LinkedIn black, Pinterest black) | 1.12 | 21.0 |
| `181717` (GitHub) | 1.05 | 17.89 |
| `2867b2` (LinkedIn blue) | 3.28 | 5.72 |
| `0866ff` (Facebook) | 3.89 | 4.82 |
| `e60023` (Pinterest) | 3.92 | 4.79 |
| `ff0069` (Instagram) | 4.87 | 3.85 |
| `26a5e4` (Telegram) | 6.77 | 2.77 |
| `25d366` (WhatsApp) | 9.45 | 1.98 |
| `ffffff` (any white) | 18.73 | 1.00 |

So X, GitHub, TikTok and Threads are listed in their brand colours; LinkedIn when Black is chosen (blue passes);
Pinterest when Black is chosen; Instagram in Black or any dark colour. Facebook, WhatsApp and Telegram are never
listed (their only colours pass). Our link icon and the contact icons are not part of this check: their colour is the
visitor's, and round 2's W-I34 already warns about it.

**What is offered, network by network** (icons.md labels; "white" is the network's own white version, drawn by our
route from the same artwork):

| Network | Listed when | White version | Evidence for white | Light tile (badge) | Evidence for the tile | Choices |
|---|---|---|---|---|---|---|
| X | always (brand black) | yes, variant `ffffff` (round 2) | "black or white only" (third party; 2.4) | not offered: no rule found | 2.4: container "not found" | keep, white, word |
| GitHub | always (`181717`) | yes, variant `ffffff` (round 2) | "black or white" (third-party summary of the brand guide; 2.9) | not offered: no rule found | 2.9: container "not found" | keep, white, word |
| TikTok | always (brand black) | yes, variant `ffffff` (round 2) | "colour, black, white" (third-party copy; 2.5) | not offered: no rule found | 2.5: no container rule found | keep, white, word |
| Threads | always (brand black) | **no**: colours not found; only Meta's black logo known | 2.12 (official page, via search: guidelines "coming soon") | not offered: no rule found | 3: unknown | keep, word |
| LinkedIn | Black chosen | yes, `linkedinwhite` (LinkedIn's white file) | the owner's download; "approved color variations" (official page, via search; 2.1) | not offered: **forbidden** | 2.1: "No circle, no extra container", shape changes forbidden (official, via search) | keep, white, word |
| Pinterest | Black chosen | **no**: the rules allow white "when color usage is limited", but no white artwork is in the catalogue and how its white badge looks is not established | 2.10 (official, via search) | not offered: **forbidden** | 2.10: "Do not outline our logo"; official circle only | keep, word |
| Instagram | Black or a dark colour chosen | yes: any solid colour is allowed ("We recommend showing the glyph in black or white") | 2.3 (official, via search) | not offered: no rule found for a logo on a light tile (the rules found describe a white glyph on a coloured tile) | 2.3 | keep, white, word |

**No badge is built in round 3**: for every network that can be listed, the container rules are unknown or forbid a
shape around the logo. The page says so in one or two sentences naming the networks (W-I94 forbidden: LinkedIn,
Pinterest; W-I95 no rule found: X, GitHub, TikTok, Threads, Instagram). If a network's rules are confirmed later, a
badge is a new glyph (2.5), an addition to `s1`.

**The choice** `logo_dark_<id>` per listed network: `keep` (default: as chosen, with the warning), `white` (only where
the table says yes), `word` (round 2's word cell). One warning names the listed networks (W-I90) and says that a
signature cannot swap its pictures when a reader's mail app turns dark, so the choice applies to every reader (Gmail
drops style blocks, so no `prefers-color-scheme` trick is used; nothing pretends otherwise). When any listed network
has `white`, a note (W-I93) says a white logo cannot be seen on a white background. A white logo chosen here is not
part of round 2's colour check (`iconColourCheck`), which is about the Look colour.

If a network has `word` in either choice (1.2 or this one), it is a word; otherwise its size comes from 1.2 and its
version from this choice.

### 1.4 Phone preview (owner item 4, ruling R4)

The preview frame never cuts the signature. Method (every preview frame the page mounts: BUILD's, SHRINK's two):
1. Mount the frame as today, as wide as the preview box's inner width `A` (`clientWidth` less its left and right
   padding).
2. On load, `need` = `signatureWidth(frame)` + the body's left and right margin (24): the frame width that shows the
   signature uncut. `signatureWidth` (new, `signature-look.js`) is the width from the body's left content edge to the
   right edge of its widest child, rounded up.
3. If `need <= A`: nothing changes (no note).
4. If `need > A`: the frame's width becomes `need` (CSSOM `frame.style.width`; text that wrapped in the narrow frame
   may unwrap, so its height is measured again), the frame is drawn at `scale = A / need` with
   `frame.style.transform = 'scale(' + scale + ')'` and `transform-origin: 0 0` (class rule), inside a wrapper
   `<div class="sig-preview-fit">` (always present; `overflow: hidden`) whose CSSOM width is `A` px and height is
   `Math.ceil(frameHeight * scale)` px. A note under that preview reads W-P14 with `percent = Math.floor(scale * 100)`
   + "%" ("Shown at 85% to fit this box. ...").
5. On a window resize (debounced by `PREVIEW_DELAY_MS`) the mounted frames are fitted again, without reloading.

The proportions are kept (one scale). Nothing of the signature is changed: the copied HTML is the same. CSP allows
CSSOM style changes; no `style` attribute is written. The meter's width (`state.widthPx`, `ss.widthPx`) becomes
`signatureWidth(frame)`: the signature's own width (`frameContentSize`'s width is the root's `scrollWidth`, which is
never less than the frame's width).

Check by the lead at a 375 px wide page (Playwright outside the repository): all 13 networks, Website and Other, logo
style, size 40, side layout, once without and once with an 80 px picture; the preview box has no horizontal scroll, the
right edge of the last logo is inside the box, and the note is shown.

### 1.5 Telegram (owner item 5, ruling R5)

A Telegram username is accepted when it has 5 to 32 characters, each an ASCII letter (A-Z, a-z), a digit or "_", and
does not end with "_". In the Telegram box:
- a value without "/", "." or ":" is read as a username, with or without a leading "@"; it passes and becomes
  `https://t.me/<name>`, or it is refused with `bad-telegram` (W-I61 changed) - so "alex-x", "aléx_x", "alex x",
  "@alex_" and "abcd" get the Telegram message, not a generic address error;
- an address (with or without `https://`) on `t.me` or `telegram.me` (or `www.` of them) whose path is one segment
  (a trailing "/" allowed) that does not start with "+" is a profile address: its segment must pass the same rule, or
  `bad-telegram`; other paths (invite links `/+...`, `/joinchat/...`, `/s/<name>`, posts `/<name>/<n>`) stay accepted
  as round 2 accepts them, and other hosts are `wrong-network` as before.
No other rule is added. Further rules seen but not confirmed (owner notes): "starts with a letter" (round 2, from
memory).

### 1.6 Size meter, plain text, look check (ruling R6)

Everything is counted as in round 2: the meter and the size guide count each different picture address once with its
exact bytes (new sizes and LinkedIn's files included); SHRINK recognises our new sizes and the LinkedIn glyphs by
`ICON_DATA` (`ourPicture`); the plain text keeps one "Name: address" line per social link, whether it is a logo or a
word; the look check sees the pictures as before (layer 1 `imageRefs`, layer 2 boxes).

---

## 2. Exact HTML

Notation as spec-round2.md 2 (`{base}`, `{stack}`, `{fs}`, `{lh}`, `{text}`, `{accent}`, `{muted}`, LINK, WRAP, TABLE,
SPACER). `{s}` is the slider size. One line, no white space between tags; style attributes without a final semicolon.

### 2.1 Items

Each entry of the logo row becomes an item: `{ kind: 'logo' | 'word', glyph, hex, px, w, c }`.
- Word: a network without a logo (YouTube, Snapchat, Discord; LinkedIn while the switch is off) or one turned into a
  word (1.2, 1.3): `px = {s}`, `w = Math.ceil(chars * {fs} * 0.65)` (round 2), `c = Math.ceil({s} * 0.5)`.
- Logo: glyph and hex from the colour choice (round 2 1.4; LinkedIn per 1.1), then the dark choice (1.3);
  `px = max({s}, minimum)` when the minimum choice is `min`; `w = ICON_DATA.glyphs[glyph].widths[px]`;
  `c = Math.ceil(px * ICON_DATA.glyphs[glyph].clearRatio)` (our link icon: `ICON_DATA.logos.clearRatio`).

### 2.2 The row

```
LOGOCELL(item) = <td width="{w}" height="{px}" valign="middle" style="width:{w}px;height:{px}px;padding:0;vertical-align:middle;font-size:1px;line-height:1px">WRAP(href, LOGOIMG(item))</td>
LOGOIMG(item)  = <img src="{base}/i/s1/{glyph}-{hex}-{px}.png" width="{w}" height="{px}" alt="{name}" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:{w}px;height:{px}px;font-family:{stack};font-size:12px;line-height:14px;color:{muted}">
WORDCELL(item) = <td height="{s}" valign="middle" style="height:{s}px;padding:0;vertical-align:middle;font-family:{stack};font-size:{fs}px;line-height:{lh}px;mso-line-height-rule:exactly;color:{text}">LINK(href, name, {accent}, none)</td>   (round 2, unchanged)
GAP(n)         = <td width="{n}" style="width:{n}px;min-width:{n}px;font-size:1px;line-height:1px">&nbsp;</td>   (round 2's GAPI)
between items a and b: GAP(max(a.c, b.c))
LEAD           = GAP(max(0, li.c - 12)) before the first item of a row when that item is LinkedIn's logo and the layout puts
                 something left of the column: side with a picture, bar, divider (each has 12 px of padding there)
TRAIL          = GAP(max(0, li.c - 16)) after the last item of a row when that item is LinkedIn's logo, in the bar layout
                 with a picture (16 px of padding before the picture)
SPACER above row 0: max(8, li.c when LinkedIn's logo is in row 0)
SPACER above row r > 0: max(Math.ceil({s} * 0.5), li.c when LinkedIn's logo is in row r - 1 or r)
after the last row: a SPACER row of max(0, li.c - 10) when LinkedIn's logo is in it and the signature has a
                 disclaimer (whose cell has 10 px of padding on top)
ROW            = TABLE SPACER(cells, height) <tr>[LEAD] CELL GAP CELL ... [TRAIL]</tr>[SPACER(cells, after)]</table>
                 cells = the number of <td> in the <tr> (the colspan of the spacers)
```
A row ends before the 8th item, or before its width (widths, gaps, LEAD, TRAIL) would exceed 343 px less what stands
beside the column (round 2 1.5). With only square logos, every `px = {s}` and `{s}` even, this is round 2's HTML.

### 2.3 Example: size 24, side layout, no picture, Brand colours, defaults, signature form

LinkedIn (blue, w 29, c 24), X (c 12), Instagram below its minimum with `min` (px 30, c 15). Gaps 24 and 15; the
spacer above is 24 (LinkedIn is in the row):
```
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt"><tr><td colspan="5" height="24" style="height:24px;font-size:1px;line-height:1px">&nbsp;</td></tr><tr><td width="29" height="24" valign="middle" style="width:29px;height:24px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://www.linkedin.com/in/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s1/linkedin-2867b2-24.png" width="29" height="24" alt="LinkedIn" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:29px;height:24px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="24" style="width:24px;min-width:24px;font-size:1px;line-height:1px">&nbsp;</td><td width="24" height="24" valign="middle" style="width:24px;height:24px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://x.com/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s1/x-000000-24.png" width="24" height="24" alt="X" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:24px;height:24px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td><td width="15" style="width:15px;min-width:15px;font-size:1px;line-height:1px">&nbsp;</td><td width="30" height="30" valign="middle" style="width:30px;height:30px;padding:0;vertical-align:middle;font-size:1px;line-height:1px"><a href="https://www.instagram.com/alex" target="_blank" rel="noopener" style="text-decoration:none"><img src="https://linktocard.com/i/s1/instagram-ff0069-30.png" width="30" height="30" alt="Instagram" border="0" style="display:block;border:0;outline:none;text-decoration:none;width:30px;height:30px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:14px;color:#767676"></a></td></tr></table>
```
The same with `logo_min_instagram = word`: Instagram's cell is a word and the gap before it is `max(12, 12) = 12`:
```
...<td width="12" style="width:12px;min-width:12px;font-size:1px;line-height:1px">&nbsp;</td><td height="24" valign="middle" style="height:24px;padding:0;vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;mso-line-height-rule:exactly;color:#666666"><a href="https://www.instagram.com/alex" target="_blank" rel="noopener" style="color:#2563eb;text-decoration:none"><span style="color:#2563eb;text-decoration:none">Instagram</span></a></td></tr></table>
```

### 2.4 Dark choices

- `white`: LOGOCELL with the white version: `x-ffffff-{px}`, `github-ffffff-{px}`, `tiktok-ffffff-{px}`,
  `instagram-ffffff-{px}` (square), `linkedinwhite-ffffff-{px}` with the black and white files' width (at 24:
  `width="26" height="24"`).
- `word`: WORDCELL.
- `keep`: LOGOCELL as chosen.

### 2.5 Badge (not built in round 3)

No network qualifies (1.3), so no badge glyph, recipe or HTML exists. Reserved form, should one be confirmed: a new
glyph `{network}tile` (for example `xtile`), drawn by the generator as the logo on an opaque white square with the
network's clear space as padding inside the PNG; written with LOGOCELL like any logo (no CSS background, no border, no
`border-radius`).

### 2.6 Preview form

As round 2: `{base}` is '' (root-relative `/i/s1/...`), every href "#", `tabindex="-1"`, no target or rel.

---

## 3. Interfaces

### 3.1 `src/config.ts` (order A)

Added to `SIGNATURE` after `iconContrastMin` (no existing value changes; the comment of `socialIconPx` becomes "round
2's three logo sizes: still served for signatures made with them, no longer offered (round 3 uses logoMinPx to
logoMaxPx)"):
```ts
  // round 3 (spec-round3.md 1.2): the logo size slider, in CSS px of a logo's height. Every whole size from logoMinPx
  // to logoMaxPx is drawn (2x) for every logo and our link icon, as well as socialIconPx's sizes.
  logoMinPx: 16, logoMaxPx: 40, logoDefaultPx: 36,
  // the smallest logo height a network's rules allow (spec-round3.md 1.2); a network without a known minimum has none
  logoNetworkMinPx: { instagram: 30, linkedin: 22, facebook: 16 },
  // clear space around a logo as a share of its height: half by default, one [in] for LinkedIn (spec-round3.md 1.1)
  logoClearRatio: 0.5, logoNetworkClearRatio: { linkedin: 1 },
  // LinkedIn's logo from LinkedIn's own files (owner, 2026-12-17); false: a word, and /i/s1/linkedin* answers 404
  linkedinLogo: true,
```

### 3.2 `src/signature/icon-catalog.ts` (order A)

```ts
export interface SignatureGlyph {
  id; kind; anyColour; brand; variants; plate;                                 // round 2, unchanged
  network: string | null;                                                     // the network id; null for contact and own
  versions: Readonly<{ black?: string; white?: string }>;                     // other glyphs that are this logo in black or white (LinkedIn)
  art: Readonly<{ width: number; height: number; sha256: string }> | null;    // a raster source's size and hash; null: an SVG, square
  tile: 'forbidden' | 'unknown' | null;                                       // what the rules say about a light tile (1.3); null for contact and own
  source: Readonly<{ set: 'material-symbols' | 'simple-icons' | 'own' | 'linkedin'; file: string; version: string; licence: string }>;
}
export function glyphSizes(glyph): readonly number[];      // 1.2's rule
export function glyphMinPx(glyph): number;                 // logoNetworkMinPx[network] ?? 0
export function glyphClearRatio(glyph): number;            // contact 0; else logoNetworkClearRatio[network] ?? logoClearRatio
export function glyphWidth(glyph, px): number;             // art ? Math.ceil((px * art.width) / art.height) : px
export function glyphServed(glyph, switches = { linkedinLogo: SIGNATURE.linkedinLogo }): boolean;   // false for network 'linkedin' while the switch is off
```
Round 2 glyphs get `network` (their id; null for contact glyphs and `link`), `versions` `{}`, `art` null and `tile`:
`facebook` and `pinterest` `forbidden` (official circle only, icons.md 2.2 and 2.10); `x`, `instagram`, `github`,
`tiktok`, `whatsapp`, `telegram`, `threads` `unknown`. LinkedIn source: set `linkedin`, file `linkedin/<file>`, version
`LinkedIn brand kit, given by the owner 2026-12-17`, licence `LinkedIn trademark; LinkedIn brand terms (accepted by the
owner); not covered by the repository's licence`.

### 3.3 Generator and generated modules (order A)

`scripts/build-signature-icons.ts`: `GlyphRaster` becomes `{ width, height, alpha, white }`; `rasterGlyph(id, px)`
draws SVG glyphs as before (square, `width = height = 2 * px`) and `art` glyphs by 1.1's steps; `indexGlyph` and
`recipeOf` use width and height. Committed recipes are kept as before (`--check` must report nothing for every round 2
recipe). `src/signature/icon-data.ts`: `ICON_RECIPES` and `ICON_BYTES` for every glyph and size of 1.2.

`site/public/assets/js/signature-icon-data.js`:
```js
export const ICON_DATA = Object.freeze({
  iconSet: 's1', flagSet: 'v1',
  logos: Object.freeze({ minPx: 16, maxPx: 40, defaultPx: 36, clearRatio: 0.5, linkedinLogo: true }),
  glyphs: Object.freeze({
    phone: Object.freeze({ kind: 'contact', network: null, anyColour: true, brand: null, variants: Object.freeze({}), versions: Object.freeze({}), tile: null, minPx: 0, clearRatio: 0, bytes: Object.freeze({ 14: 0, 16: 0, 18: 0 }), widths: Object.freeze({ 14: 14, 16: 16, 18: 18 }) }),
    ...
    linkedin: Object.freeze({ kind: 'social', network: 'linkedin', anyColour: false, brand: '2867b2', variants: Object.freeze({}), versions: Object.freeze({ black: 'linkedinblack', white: 'linkedinwhite' }), tile: 'forbidden', minPx: 22, clearRatio: 1, bytes: Object.freeze({ 22: 0, ... }), widths: Object.freeze({ 22: 26, ... }) }),
  }),
  flags: ..., callingCodes: ...,   // unchanged
});
```
(byte values are the real ones; `bytes` and `widths` have exactly the sizes the route serves.)

### 3.4 The route (order A)

`parseIconFile(file, switches?)`: as round 2, plus `glyphServed(glyph, switches)`; sizes from the new `glyphSizes`.
Response, headers, ETag, cache and silence unchanged.

### 3.5 Page modules (order B)

`signature-core.js`:
- `SOCIAL_NETWORKS`: LinkedIn's `logo` is `ICON_DATA.logos.linkedinLogo ? 'linkedin' : null`.
- Remove `LOGO_PX` and `options.iconSize` (field `social_icon_size`); keep `ICON_SIZES` (it still indexes the contact
  icon size by the text size).
- Options: `logoPx` (integer, `clampInt` to `ICON_DATA.logos.minPx`..`maxPx`, default `defaultPx`), `logoMin`
  (`{ [id]: 'min' | 'word' }`, anything else `min`), `logoDark` (`{ [id]: 'keep' | 'white' | 'word' }`, anything else
  `keep`; `white` without a white version counts as `keep`).
- `normalizeFields` reads `social_icon_px`, `logo_min_<id>` (networks whose logo glyph has `minPx > 0`), `logo_dark_<id>`
  (networks with a logo), and the Telegram rule of 1.5.
- New exports:
```js
export const LOGO_MIN_CHOICES = Object.freeze(['min', 'word']);
export const LOGO_DARK_CHOICES = Object.freeze(['keep', 'white', 'word']);
export function telegramName(text) -> boolean                                 // 1.5
export function resolveLogo(glyph, options) -> { glyph, hex: '#rrggbb', kept } // colour choice incl. LinkedIn's versions
export function whiteVersion(glyph) -> { glyph, hex: '#ffffff' } | null      // versions.white, variants.white, or anyColour
export function belowMinimum(data, options) -> Array<{ id, name, minPx }>    // 1.2, field order; [] unless the logo row is drawn
export function darkLogos(data, options) -> Array<{ id, name, hex, ratio, white: boolean, tile: 'forbidden' | 'unknown' }>   // 1.3
```
- `telegramHref(value)` uses `telegramName`; `resolveIconColour` stays (round 2 callers); `officialColourNetworks`
  uses `resolveLogo` and skips networks written as words.
- `signaturePictures` items gain `dark: true` for a logo drawn white by a dark choice; `iconColourCheck` skips them.
- The logo row per section 2.

`signature-look.js`: `signatureWidth(frame) -> number` and `fitScale(need, available) -> { scale, percent }` (scale 1
and percent 100 when `need <= available` or `available <= 0`; else `available / need` and `Math.floor(scale * 100)`).

`signature-messages.js`: every round 3 draft the script writes (section 4).

`signature.js`: the slider updates its `<output>` (W-I23 with W-N11/W-N12) and redraws; it shows `#sig-logo-min` with
the groups of `belowMinimum` and W-I81, `#sig-logo-dark` with the groups of `darkLogos`, W-I90, W-I93 (when a shown
group has `white` checked) and W-I94/W-I95 (from `tile`); `mountFrame` fits frames per 1.4; the meter's width per 1.4.

### 3.6 Page markup (order B) and the NOTICE (order A)

In `#sig-logo-options`, the three `social_icon_size` radios are replaced by (W-I23 changed, W-I80):
```html
<div class="field"><label class="label" for="sig-f-social_icon_px">Logo size: <output id="sig-logo-px" for="sig-f-social_icon_px">[[signature.raw.logoDefaultPx]] pixels</output></label><input id="sig-f-social_icon_px" name="social_icon_px" type="range" min="[[signature.raw.logoMinPx]]" max="[[signature.raw.logoMaxPx]]" step="1" value="[[signature.raw.logoDefaultPx]]" aria-describedby="sig-h-social_icon_px"><p class="hint" id="sig-h-social_icon_px">The height of each logo, from [[signature.raw.logoMinPx]] to [[signature.raw.logoMaxPx]] pixels. Contact icons follow the text size instead.</p></div>
<div class="stack" id="sig-logo-min" hidden>
<p class="hint" id="sig-logo-min-note"></p>
<fieldset class="field" id="sig-logo-min-instagram" hidden><legend class="label">Instagram at this size</legend><div class="segmented"><label><input type="radio" name="logo_min_instagram" value="min" checked><span>At its smallest size</span></label><label><input type="radio" name="logo_min_instagram" value="word"><span>As a word</span></label></div></fieldset>
<fieldset class="field" id="sig-logo-min-linkedin" hidden>... the same for LinkedIn ...</fieldset>
</div>
<div class="stack" id="sig-logo-dark" hidden>
<p class="hint" id="sig-logo-dark-note"></p>
<fieldset class="field" id="sig-logo-dark-linkedin" hidden><legend class="label">LinkedIn on a dark background</legend><div class="segmented"><label><input type="radio" name="logo_dark_linkedin" value="keep" checked><span>Keep it</span></label><label><input type="radio" name="logo_dark_linkedin" value="white"><span>Use the white logo</span></label><label><input type="radio" name="logo_dark_linkedin" value="word"><span>Show it as a word</span></label></div></fieldset>
... the same, in field order, for x, instagram, github, tiktok (with "white"), pinterest, threads (without "white") ...
<p class="hint" id="sig-logo-white-note" hidden>A white logo cannot be seen on a white background. Choose it only if most of your readers see your emails on a dark background.</p>
<p class="hint" id="sig-logo-tile-note" hidden></p>
</div>
```
The range input has no class (the site has no slider style; native control); `signature.css` gives it only layout
(`width: 100%`). The groups are static, for exactly the networks that can be below a minimum (`minPx > logos.minPx`)
and that can be listed by `darkLogos` (a possible colour below 3:1 on `#121212`: brand, a variant, a version, or
`anyColour`); a test derives both lists from `ICON_DATA`. Under each preview box: `<p class="hint"
id="sig-preview-fit-note" hidden></p>` (BUILD), `sig-shrink-before-fit-note`, `sig-shrink-after-fit-note` (SHRINK).
CSS (layout only): `.sig-preview-fit { overflow: hidden; }`, `.sig-preview-fit > .sig-preview-frame {
transform-origin: 0 0; }`, `#sig-f-social_icon_px { width: 100%; }`. New raw tokens (order B,
`scripts/signature-site-tokens.ts`): `signature.raw.logoMinPx`, `logoMaxPx`, `logoDefaultPx`.

`scripts/signature-icons/linkedin/NOTICE` (order A), exactly:
```
LinkedIn logo files

LI-In-Bug.png, InBug-Black.png and InBug-White.png are LinkedIn's trademark artwork, unmodified, from LinkedIn's
brand kit. The owner of this repository downloaded them after accepting LinkedIn's brand terms and provided them on
2026-12-17. They are used under those terms, only to draw the LinkedIn logo of the email signature tool
(scripts/build-signature-icons.ts). The licence of this repository does not cover them.
```

---

## 4. Wording (drafts in wording.md, "Round 3")

New: W-I80 to W-I84, W-I90 to W-I95, W-I71, W-P14. Changed: W-I23, W-I24, W-I61, W-I70, W-D3 (item 5), W-F7.
Unchanged and still true: W-I31, W-I32 (changed in round 2's review: LinkedIn is named there when Main colour, Grey
or Your own is chosen), W-I34, W-D8, W-I11.

---

## 5. Tests

Order A (Node `tests/node/signature-icons.test.ts`, Workers `tests/signature-icons-route.test.ts`):
1. Catalogue: 22 glyphs, round 2's 19 first and unchanged, then `linkedin`, `linkedinblack`, `linkedinwhite` with
   1.1's fields; every glyph has `network`, `versions`, `art`, `tile` as 3.2.
2. The three committed files' sha256 equal 1.1's (and `art.sha256`); each decodes to its `art` size with one colour
   equal to its `brand`; no `LI-China-In-Bug.png` and no `.zip` anywhere under `linktocard/`; `NOTICE` holds 3.6's text.
3. Sizes: `glyphSizes` as 1.2's table; every key of the round 2 pins file still parses with `parseIconFile` and renders
   its pinned bytes; the round 2 pins file itself is unchanged (its sha256 is
   `4192d68d8df4577becbc94922ad391ccebdfa23e83402e5c663648529b51c7cf`, as at `8a00dc1`).
4. New pins `tests/node/fixtures/signature/icons-s1-r3-sha256.json`: every glyph, size and pin colour (round 2's rule:
   `000000`, `ffffff`, `2563eb` where allowed, and the brand colour) that the round 2 file does not hold; no key in both
   files; together they are exactly that set. This pins every LinkedIn render and every new size.
5. Every PNG decodes to `2 * glyphWidth` x `2 * px`; every visible pixel is exactly the colour; LinkedIn's alpha is
   within 9 of an independent float area-average of the file; the columns right of the artwork are transparent; at 40
   px the registered mark's area (scaled from 1.1's box) has visible pixels.
6. `ICON_DATA`: `logos` equals the config; each glyph's new fields equal the catalogue's; `bytes` and `widths` have the
   served sizes; `--check` reports nothing.
7. Route: 200 and pinned bytes for a new size (`x-000000-24`, `link-0f766e-17` checked for 200 and length),
   `linkedin-2867b2-36`, `linkedinblack-000000-22`, `linkedinwhite-ffffff-40`, and `x-000000-42`; the not-found answer
   for `instagram-ff0069-29`, `linkedin-2867b2-21`, `linkedin-0a66c2-36`, `linkedin-000000-36`,
   `linkedinblack-2867b2-36`, `x-000000-41`, `x-000000-15`, `x-000000-43`; `parseIconFile(file, { linkedinLogo:
   false })` refuses the three LinkedIn glyphs.
8. The served licence file holds section 3a (W-I71); README has the LinkedIn line.

Order B (Node; Safari 15 test `tests/node/page-scripts-safari15.test.ts` must pass; no localStorage):
1. Core: `logoPx` clamp and default; LinkedIn's colour table (1.1) including `kept`; LinkedIn as a word when the switch
   is off (the network list built from an `ICON_DATA`-like object passed in); section 2.3's two HTML strings exactly;
   LEAD in bar and divider and with a picture in side, none in stacked; TRAIL in bar with a picture; the spacers above,
   between and after rows; rows counted with LinkedIn's width and clear space; round 2's fixtures unchanged at 30 and 36.
2. `belowMinimum` (Instagram below 30, LinkedIn below 22, none at 30; not in compact or words style); `darkLogos` per
   1.3's table (X, GitHub, TikTok, Threads in brand; LinkedIn only with Black; Pinterest only with Black; Instagram in
   Black and in `#333333`, not in Grey); `whiteVersion` for each network; dark choices' HTML (2.4); `word` wins.
3. `signaturePictures`: the min-size, LinkedIn and white-version addresses with their bytes; `iconColourCheck` ignores
   `dark` pictures; the meter counts the new sizes; SHRINK's `ourPicture` recognises `linkedin-2867b2-24` and a new
   size, and not a LinkedIn address when the switch is off.
4. Telegram: accepted `alex_example`, `@alex_example`, `t.me/alex_example`, `https://t.me/alex_example/`, `12345`, a
   32-character name; refused with `bad-telegram`: `alex_`, `@alex_`, `t.me/alex_`, `abcd`, a 33-character name,
   `alex-x`, `aléx_x`, `alex x`; still accepted as round 2: `https://t.me/+AbCdEf`, `https://t.me/s/alex_example`.
5. Look: `fitScale` (fits, 85%, rounding down, zero width); `signatureWidth` on a fake document.
6. Page: the new ids and fields; the slider's attributes are the tokens; the static groups equal the lists derived
   from `ICON_DATA`; the "white" option exactly where `whiteVersion` is not null; the LinkedIn-logo sentences are in the
   page only while `SIGNATURE.linkedinLogo` is true; every new message equals its wording.md draft.

---

## 6. Work orders

A runs first and commits; B starts from A's commit. Files are disjoint. Every shell starts with
`export TMPDIR=/tmp/claude-0/t/sig-r3-<order>` (mkdir -p); never set `NODE_USE_ENV_PROXY`. Each order commits its own
work on `signature-1216` with the two attribution lines; nothing is pushed or deployed; no rebase, reset --hard or
force. Targeted tests while working; the full suite runs once, at the end (the lead).

### 6.1 Order A: LinkedIn artwork, generator, recipes, catalogue, config, route

Files: `scripts/signature-icons/linkedin/{LI-In-Bug.png,InBug-Black.png,InBug-White.png,NOTICE}`,
`scripts/signature-icons/SOURCES.md`, `scripts/build-signature-icons.ts`, `src/signature/icon-catalog.ts`,
`src/signature/icon-data.ts` (generated), `src/signature/route.ts`, `site/public/assets/js/signature-icon-data.js`
(generated), `src/config.ts`, `site/public/assets/signature-licences.txt`,
`tests/node/fixtures/signature/icons-s1-r3-sha256.json` (new), `tests/node/signature-icons.test.ts`,
`tests/signature-icons-route.test.ts`, `README.md` (licences section), `GO-LIVE.md` (section 22: one row on the
LinkedIn switch and its files), and in `reports/email-signature-tool/wording.md` only the "In the code" cell of W-I71.

Steps: 1.1-1.2 and 3.1-3.4, 3.6 (NOTICE), tests A1-A8. Copy the three files from LIZ with `cp` and compare sha256 with
1.1. Run the generator, then `--check`. Measure the Worker bundle before and after with `npx wrangler deploy
--dry-run --outdir "$TMPDIR/dry"` (no deploy) and put both sizes in the commit message. B's tests may fail on A's
commit (round 2's three sizes are gone from `ICON_DATA`); B fixes them.

### 6.2 Order B: page modules, page, CSS, their tests

Files: `site/public/assets/js/signature-core.js`, `signature-look.js`, `signature.js`, `signature-messages.js`,
`signature-meter.js` (only if needed), `site/pages/tools/email-signature-generator.html`,
`site/public/assets/css/signature.css`, `scripts/signature-site-tokens.ts`, `tests/node/signature-core.test.ts`,
`signature-look.test.ts`, `signature-messages.test.ts`, `signature-page.test.ts`, `signature-site.test.ts`,
`signature-shrink.test.ts`, `signature-meter.test.ts`, `signature-invariants.test.ts`,
`signature-own-output.test.ts` (as needed), their fixtures under `tests/node/fixtures/signature/` (not the pins), and in
`wording.md` only the "In the code" cells of the round 3 rows.

Steps: 1.2-1.6, section 2, 3.5, 3.6 (markup), tests B1-B6.

### 6.3 After both orders (the lead)

`npm test` once, `npm run typecheck`, the off build (`SITE_FEATURES=previews npm run build:site`: no `signature` in
`site/dist` names or `_headers`); a review; Playwright outside the repository: 1.4's 375 px check and short screenshots
(logos at 16 and at 40 px, the Instagram note at 16; dark preview with X, GitHub, TikTok, Threads and LinkedIn in
Black and their choices, one set to white; the phone preview with its note).

---

## 7. Owner notes

### 7.1 Sources and licences
- LinkedIn: the owner's three files from LinkedIn's brand kit, LinkedIn's trademark, used under LinkedIn's brand terms
  that the owner accepted; not covered by the repository's licence (`NOTICE`, README, served licence file section 3a).
  Drawn unmodified except for scaling (and 16 transparency levels at the edges).
- Everything else as round 2 (Simple Icons CC0, Material Symbols Apache-2.0, flag-icons MIT, our link icon).

### 7.2 Unconfirmed
- LinkedIn's clear space ("one [in]", third party) and that its 21 px minimum applies to the [in] box (search summary).
  The blue file is `#2867b2`, not the `#0A66C2` of palette sites; we use the file.
- The white versions of X, GitHub and TikTok rest on third-party summaries (round 2); Threads' and Pinterest's white
  versions are not offered for want of evidence or artwork. No light tile is allowed by any rule found.
- Telegram: "starts with a letter" (round 2, from memory) is not applied.
- How mail apps' dark modes treat pictures is not established (round 2 1.6).

### 7.3 Risks
- Worker size: about 276 new recipes; order A reports the bundle size before and after.
- LinkedIn's clear space makes rows with LinkedIn wider and adds empty space above them.
- Turning `linkedinLogo` off after production use breaks LinkedIn logos in sent emails.
