# Picture links: hosting a logo on a free file service the visitor already uses

Date: 2026-12-18. Owner's request (verbatim): "And i understand that the tool doesn't host photos, but the user
should be able to add logo on it, find a way. I remember that some tools allow google drive links gor logos".
Reader: whoever builds round 6 of the signature generator (`site/pages/tools/email-signature-generator.html`).

## 0. Evidence grades and what could not be opened

| Label | Meaning |
|---|---|
| **read-at-source** | I opened the primary page or code myself (only learn.microsoft.com and GitHub code-search fragments were reachable). |
| **search-summary** | Only a web-search result summary of the page. Treat as a lead. |
| **forum-report** | A user or community post (forum, Q&A, issue), whatever site it is on. |
| **unknown** | No source found; my inference is marked "inferred". |

WebFetch refused every Google, Dropbox, vendor and blog host (`getaddrinfo ENOTFOUND`, outside the session's
allowed hosts): workspaceupdates.googleblog.com, justin.poehnelt.com, discuss.google.dev were tried; after those I
stopped trying more, as the error asks. So **every Google, Dropbox, Exclaimer, HubSpot and CodeTwo fact below is a
search-summary**. Nothing was requested from drive.google.com, lh3.googleusercontent.com, dropbox or onedrive
hosts. The questions only a request can settle are in section 8 as exact curl commands.

## 1. Short answer

1. **Yes, a page that runs only in the browser can accept a Google Drive or Dropbox share link** and turn it into a
   direct picture address by rewriting the text of the link. No fetch, no server, no CSP change: the preview keeps
   using the local picture the visitor already chooses for width and height (the current "It is on a website"
   option already works this way: `site/public/assets/js/signature.js` builds the picture from the local file's
   `dataUri`, width and height plus the typed `image_url`; read in the code).
2. **Google Drive:** the form most guides used, `drive.google.com/uc?export=view&id=ID`, broke in early 2024 (403 in
   `<img>`), see 2.2. The two forms people moved to are `https://lh3.googleusercontent.com/d/ID` (documented by
   Exclaimer's help centre for signatures) and `https://drive.google.com/thumbnail?id=ID&sz=wN` (Patronum, BetterCloud).
   **Neither is documented by Google**; Exclaimer's own article warns it "may become ineffective without warning".
   The file must be shared "Anyone with the link", and a Workspace admin can forbid that.
3. **Dropbox:** the documented way is the share link with `raw=1` (Dropbox help: renders the file instead of the
   preview page; causes an HTTP redirect). Keep `rlkey`. Works for old `/s/` and new `/scl/fi/` links.
4. **OneDrive / SharePoint:** no link form can be converted without a server fetch and an access token. Refuse with
   a clear message.
5. **Google Photos:** share links are album pages with no file id; cannot be converted. Refuse.
6. **Competitors:** the paid/known generators mostly **host uploads themselves** (WiseStamp, Newoldstamp) or ask for a
   URL and **warn against Drive** (HubSpot: "avoid Google Drive for logo hosting"). The ones that accept Drive links
   are signature-management vendors' help pages (Exclaimer: lh3; Patronum: thumbnail; CodeTwo's article: uc form) and
   small open-source generators (tawanda: uc form; Signature-Studio: lh3 with Dropbox `raw=1`).
7. Suggested build (next stage decides): accept Drive and Dropbox links in the "It is on a website" field, rewrite
   them, show which service was detected plus three warnings (share with anyone; open the result in a private
   window to check; deleting or unsharing the file breaks every email already sent). Tell the visitor to upload
   **the small picture this page made**, not the original logo.

## 2. Google Drive

### 2.1 Share-link forms the visitor may paste (all carry the file id)

| Form pasted | Where it comes from | Convert? |
|---|---|---|
| `https://drive.google.com/file/d/ID/view?usp=sharing` (also `?usp=drive_link`, `/edit`, `/preview`, `/file/u/0/d/ID/...`) | Share > Copy link | yes: id from path |
| `https://drive.google.com/open?id=ID` | older links | yes: `id` param |
| `https://drive.google.com/uc?id=ID&export=download` or `export=view`; `https://docs.google.com/uc?id=ID` | old guides, Gmail-era signatures | yes: `id` param |
| `https://drive.usercontent.google.com/download?id=ID&export=view` | where `uc` now redirects (search-summary; exact redirect untested) | yes: `id` param |
| `https://drive.google.com/thumbnail?id=ID&sz=w1000`, `https://lh3.googleusercontent.com/d/ID=w600` | already converted | yes: keep or normalise |
| any of the above with `resourcekey=KEY` | files hit by the 2021 link security update | keep the key (see below) |
| `https://drive.google.com/drive/folders/ID` | folder | refuse: "open the picture and copy its own link" |
| `https://docs.google.com/document|presentation|spreadsheets/d/ID/...` | a Doc, not a picture | refuse |

`resourcekey`: since 2021-09-13 some older Drive files need `resourcekey=` in the link or the old link breaks
(Google Workspace Updates 2021-06 "Drive file link updates", support.google.com/a/answer/10685032; search-summary).
labnol's Drive image tool appends the resource key to its lh3 output (search-summary). Whether lh3 and thumbnail
honour it: unknown, test T7.

### 2.2 Direct forms used to embed a Drive picture

| Direct form | Works without Google cookies in 2025-2026? | Documented by Google? | Evidence |
|---|---|---|---|
| `https://drive.google.com/uc?export=view&id=ID` | **No, reported 403 in `<img>` since Jan 2024** | No. A Google staffer said `/uc` embedding "was never officially supported" | Justin Poehnelt (Google Workspace DevRel), "Embed images from Google Drive in your website" (403 on `/uc`): search-summary. Google Cloud Community "[Action required] Drive download URLs for embeddable content to be updated by May 1st, 2024": "only the /uc endpoint is going away", AppSheet exempt until 2024-05-01: search-summary. AppSheet help 14453216: changes from 2024-01-02, "drive.google.com URLs, such as drive.google.com/file, are also not supported for displaying images": search-summary |
| `https://drive.usercontent.google.com/download?id=ID&export=view` | unknown (no source tests it) | No | test T4 |
| `https://lh3.googleusercontent.com/d/ID` (optional `=wN`, `=wN-hN`, `=sN`) | reported working 2024-2026 | No | Exclaimer help "How to host images using Google Drive" (Linked Image URL = `https://lh3.googleusercontent.com/d/` + id, with the warning quoted in 2.4): search-summary. labnol tool, MIT App Inventor forum, Google Groups post Feb 2026 recommend it: search-summary / forum-report. Open-source generators output it (section 7): read-at-source |
| `https://drive.google.com/thumbnail?id=ID&sz=w1000` | reported working 2024-2026; small default size without `sz` | No | Patronum help ("thumbnail?id=" with `sz=w50`), BetterCloud help (`sz=w2000`), Zapier community, Microsoft Fabric community (Power BI users), DEV comment "working as of July 2024": search-summary / forum-report. One commenter: not consistent with many images on one page: forum-report |
| `https://drive.google.com/file/d/ID/preview` in an `<iframe>` | works on websites | Yes (Drive "Embed item..." gives this iframe) | Google's Oct 2023 post points third-party sites to "Embed item…" (search-summary). **Useless for email**: mail apps do not run iframes (inferred, well known) |

What exactly changed in January 2024 (search-summary): Google's post "Upcoming changes to third-party cookie
requirements in Google Drive" (Workspace Updates, October 2023) said that from **2024-01-02** Drive serves downloads
for content embedded on third-party sites without third-party cookies, and that people relying on Drive download
URLs should move to the Docs publishing flow or Drive's "Embed item…" iframe. The post did not mention images or
`/uc`; the breakage of `/uc` in `<img>` tags was reported from January 2024 on (AppSheet incident 2024-01-11,
community threads) and confirmed as the `/uc` endpoint being retired. Some users saw `/uc` images keep working into
mid-February 2024 (forum-report), so the cut-over was gradual.

### 2.3 Other Drive facts

| Question | Answer | Evidence |
|---|---|---|
| Sharing setting | "Anyone with the link", Viewer. Gmail help: "To use a Google Drive image in your signature, the image sharing settings must be set to public." Work/school users may need the admin to allow sharing outside the domain | support.google.com/mail/answer/11468381: search-summary |
| Deleting the file | "If the image file or a Google Doc in Drive with the image is deleted, the image won't show in the signature." Same for unsharing (inferred) | same page: search-summary |
| "Too many views" quota | Drive's "too many users have viewed or downloaded this file recently" lock is per file, usually lifts within 24 h, threshold not published. Whether lh3/thumbnail requests count toward it: unknown | support.google.com/drive/answer/2423534 and forums: search-summary |
| Virus-scan interstitial | Drive's scanning limit is 100 MB (some threads say 25 MB); larger downloads get an HTML warning page. Irrelevant for a logo of a few KB | support.google.com/drive/answer/141702: search-summary |
| Size / format | Unknown whether lh3/thumbnail re-encode (PNG to JPEG or WebP, transparency kept?) and what size lh3 serves without a suffix. Outlook desktop does not show WebP (inferred) | tests T1-T3, T6 |
| Gmail image proxy, Outlook, Apple Mail | No source tests lh3 or thumbnail in mail. Gmail fetches remote images through its proxy (no user cookies); Apple Mail Privacy Protection preloads through a proxy (inferred, general knowledge); classic Outlook blocks remote pictures until "Download pictures" for every host. Front: "Images hosted in Google Drive will not work with Front signatures at this time", its proxy cannot fetch them. HubSpot: Drive "may not render correctly in all email clients". TechRepublic: Drive images, even public, fail in Gmail admin footers | community.front.com thread 353: forum-report; HubSpot FAQ: search-summary; TechRepublic: search-summary; tests T9, T10, T15, T18, T19 |
| Google's guidance on hosting images from Drive | None in favour. Drive web hosting (`googledrive.com/host/ID`) was turned off on **2016-08-31** (Workspace Updates 2015-08 and 2016-07; Firebase Hosting suggested). The Drive API's `thumbnailLink` is a short-lived URL. The only Google-documented use of Drive pictures in mail is Gmail's own signature editor: Insert image > Google Drive, file shared publicly | search-summary |
| Spam risk | Phishing samples in the public `rf-peixoto/phishing_pot` corpus use `lh3.googleusercontent.com/d/` pictures (GitHub code search hit). CodeTwo: cloud-storage links "often blocked by email apps or can trigger spam filters" | code search: read-at-source (match only); CodeTwo KB: search-summary; effect on filters: unknown |

### 2.4 Exact warning text competitors print about Drive

- Exclaimer (support.exclaimer.com article 4445816657309): "Google does not recommend using web-hosted images from
  Google Drive, and this solution may become ineffective without warning depending on changes to Google services",
  then recommends "your own site or a dedicated image hosting site". (search-summary)
- HubSpot generator FAQ (hubspot.com/email-signature-generator-faq): "avoid Google Drive for logo hosting, as Drive links
  may not render correctly in all email clients"; recommends HubSpot File Manager, Dropbox, "or any image host that
  provides a direct URL". (search-summary)
- CodeTwo article (mail-signatures.com/articles/direct-link-to-hosted-image/): says Google "has prevented hotlinking such
  files in any external domain" and Drive images "will not appear in the signature generator nor in web-based email
  clients", yet also shows the `uc?export=view&id=` conversion. (search-summary)
- Patronum: Google "doesn't document that URL for email, so recheck it periodically". (search-summary)

## 3. Google Photos share links

Not usable. A share link (`photos.app.goo.gl/...` or `photos.google.com/share/...`) opens an album page and carries
no file id, so it cannot be rewritten without fetching the page (inferred from the link shape; media2url guide says a
share link "should not be treated as a permanent direct image URL": search-summary). The picture's own address
(`lh3.googleusercontent.com/pw/...`, via "Copy image address") is reported both as lasting (rainsberger.ca guide)
and as expiring in a day or two (forum post): forum-report. Google Photos API base URLs "expire after 60 minutes"
(developers.google.com/photos, search-summary). One HubSpot community user fixed a broken Drive logo by using a
Google Photos image address (forum-report). If a visitor pastes a `/pw/` address it is an ordinary https address;
the page can accept it with a "may stop working" warning.

## 4. Dropbox

| Form | Serves the bytes inline? | Evidence |
|---|---|---|
| `https://www.dropbox.com/scl/fi/ID/name.png?rlkey=KEY&dl=0` (also `&st=...`, `&e=1`) | No: preview page | Dropbox help "How to force a shared link to download or render" (help.dropbox.com/share/force-download): search-summary |
| same with `raw=1` instead of `dl=0` | **Yes, documented**: "renders" the file, "should be available to anyone with no restrictions"; changing `dl` to `raw=1` "will cause an HTTP redirect"; parse the URL and modify parameters rather than append; shared links never render HTML | same page: search-summary |
| same with `dl=1` | Download (`Content-Disposition: attachment`, inferred). Browsers still draw an `<img>` served as attachment (inferred); mail proxies: unknown | help page: search-summary; test T13 |
| `https://www.dropbox.com/s/KEY/name.png?dl=0` (old links) | `raw=1` works the same | help page: search-summary |
| `https://dl.dropboxusercontent.com/scl/fi/ID/name.png?rlkey=KEY` (host swap) | Reported to work, sometimes only with the `st=` param from web-made links; Dropbox staff: "avoid modifying shared links beyond the documented parameters"; `rlkey` must be kept | dropboxforum threads 689070, 811397: forum-report |
| the redirect target `uc....dl.dropboxusercontent.com/cd/0/inline/...` | temporary; never store it (inferred from the path shape) | test T12 |

Limits: Basic accounts 20 GB/day of shared-link bandwidth and up to 100,000 downloads/day; over it, links are paused
24 h ("Link temporarily disabled") (help.dropbox.com/share/banned-links: search-summary). For a 5 KB logo the
download count is the binding limit (inferred).
Incident: in April 2024 `raw=1` and `dl=1` links stopped rendering for some users; a moderator said a fix was rolling
out (dropboxforum thread 768183: forum-report). Exclaimer's Dropbox article says Dropbox "no longer supports
web-hosted images the same way" (search-summary). A HubSpot community user fixed a logo by switching to a Dropbox
direct link (forum-report).

## 5. OneDrive and SharePoint

| Form | Convertible in the browser? | Evidence |
|---|---|---|
| `https://1drv.ms/i/s!...` (old) and `https://1drv.ms/i/c/CID/TOKEN` (2024 format) | **No**: short link, the file id is only in the redirect target | inferred from link shape; new format described as "longer ... no s!, no ?e=" in Microsoft Q&A 1857874 (2024-08-08): read-at-source |
| `https://api.onedrive.com/v1.0/shares/u!{base64url(link)}/root/content` | The string can be built offline, but it **fails**: 401 on new links (2024-08) | Q&A 1857874, no fix given: read-at-source. Graph "Access shared items": `Authorization: Bearer {token}. Required.`; "For OneDrive for Business and SharePoint, the Shares API always requires authentication and can't be used to access anonymously shared content without a user context." (updated 2025-07-23): read-at-source |
| OneDrive "Embed" link (`onedrive.live.com/embed?...`) | Only what the visitor pastes; "only available for files in OneDrive personal" | Graph createLink, type `embed` (updated 2026-08-04): read-at-source. Embed option "missing or broken for many users", links "download the image instead of displaying it", since May-June 2025 (Microsoft Community Team answer, Q&A 5434499, 2025-07-14): read-at-source (forum-report content). Embeds failing again since July-August 2026, Microsoft has not acknowledged (Q&A 5982727, 2026-08-22, independent advisor): read-at-source (forum-report content). CodeTwo's steps: Embed > Generate, strip everything after `?`, "doesn't work with OneDrive for Business or SharePoint": search-summary |
| SharePoint / OneDrive for Business `...sharepoint.com/:i:/...` + `?download=1` | No reliable form. On images `download=1` is ignored and the image is displayed; works only for signed-in tenant users per other reports; "Anyone" links "may be disabled by an administrator" | Q&A 1298878 (2023-06-05, comments to 2024-12): read-at-source. Graph createLink scope `anonymous`: read-at-source. Tech Community threads: forum-report |

## 6. Other free places people use for signature logos

| Option | Pros | Cons / terms | Evidence |
|---|---|---|---|
| Own website | Recommended by Exclaimer, HubSpot, Patronum, Microsoft Q&A answers; stable; no third-party terms | Needs a site | search-summary |
| Imgur | Free, direct `i.imgur.com` links | **Blocked in the UK since 2025-09-30** (embeds show "Content not viewable in your region"); terms reportedly forbid commercial/CDN use; direct links reportedly redirect browsers to the page since 2024-02-26 | ISPreview, BleepingComputer, The Register, TechCrunch: search-summary; terms and redirect: search-summary (terms page not opened) |
| GitHub (`raw.githubusercontent.com`) | Free, stable path | GitHub tightened unauthenticated limits on 2025-05-08, including "downloading files from raw.githubusercontent.com"; 429s reported; GitHub Pages is the fitting product | github.blog changelog 2025-05-08: search-summary; community discussions: forum-report |
| Postimages | Free, no account; "Copy image address" gives the direct link | Free accounts reportedly downscale hotlinked images to 1280 px; terms not read | postimages.org/faq: search-summary; downscale: search-summary (competitor page) |
| Cloudinary Free | Proper CDN, 25 credits/month (1 credit = 1 GB bandwidth), no card | Account and setup; too heavy for most visitors | cloudinary.com/documentation/billing_and_plans: search-summary |

## 7. Competitors: who accepts a Drive link, who hosts

| Tool | What it does with pictures | Evidence |
|---|---|---|
| HubSpot free generator | URL fields only (Images tab); FAQ says avoid Drive, use HubSpot File Manager, Dropbox or any direct-URL host | search-summary |
| CodeTwo free generator (mail-signatures.com) | URL; help article converts Drive to `uc?export=view&id=`, OneDrive via Embed, Dropbox via its embed `src`; same article says Drive is blocked | search-summary |
| Exclaimer (paid) | "Linked Image URL"; Drive article: `lh3.googleusercontent.com/d/ID` with the warning in 2.4; Dropbox article: share link | search-summary |
| Patronum (Google Workspace signatures, paid) | Recommends storing images in Drive and using `drive.google.com/thumbnail?id=ID&sz=w50` | search-summary |
| BetterCloud help | `drive.google.com/thumbnail?id=FILE_ID&sz=w2000`, "Anyone with the link - Viewer" | search-summary |
| CloudM help | Third-party tool for a direct Drive link; "could break if Google make changes" | search-summary |
| Signaturky | `lh3.googleusercontent.com/d/ID`; check in a private window | search-summary |
| Front | Drive pictures "will not work with Front signatures at this time"; use Dropbox or own host | forum-report (community.front.com) and help.front.com/t/k929q5: search-summary |
| fluidcrm generator | Warns "Google Drive or Dropbox share links usually won't show in email" | search-summary |
| WiseStamp | Hosts uploaded images on its servers and links them | support.wisestamp.com 15048757: search-summary |
| Newoldstamp / MySignature | Images "stored on our secure server" | support.newoldstamp.com 5948790: search-summary |
| tawanda "10 Free Templates" (open source) | Field "Image URL or Google Drive link"; rewrites to `drive.google.com/uc?export=view&id=ID` (the broken form) | read-in-code, research/free-generators.md 2.4 (2026-12-15) |
| Rafi-Shah/Signature-Studio (open source) | "Google Drive Resolver": `lh3.googleusercontent.com/d/{id}` with fallback to `uc?export=view`; Dropbox `?dl=0` to `?raw=1` | GitHub code-search fragments of `index.html`, `others.html`: read-at-source |
| labnol "Embed Google Drive Images" (converter) | Outputs `lh3.googleusercontent.com/d/ID` (+ `resourcekey`, size suffix) | search-summary |

The owner's memory is right: tools that accept Drive links exist, but they are help-centre recipes of paid vendors
and small open-source generators. The large free generators either host the upload or refuse/discourage Drive.

## 8. What only a request can settle (run when the hosts are allowed)

Placeholders: `ID` a Drive file shared "Anyone with the link" holding a transparent 600x200 PNG; `PRIV` a Drive file
left Restricted; `RK` a resource key; `DBX`/`RL` a Dropbox `/scl/fi/` id and rlkey; `GIMG` Gmail's proxy user agent
`Mozilla/5.0 (Windows NT 5.1; rv:11.0) Gecko Firefox/11.0 (via ggpht.com GoogleImageProxy)`. Run without cookies.
For every response record status, `Location`, `Content-Type`, `Content-Length`, `Content-Disposition`,
`Cache-Control`, `Cross-Origin-Resource-Policy`, `X-Content-Type-Options`; for saved files run `file` on them
(format, size, transparency).

```
# Google Drive
T1  curl -sS -o t1.bin -D - "https://lh3.googleusercontent.com/d/ID"                 # 200 image/png? original size?
T2  curl -sS -o t2.bin -D - "https://lh3.googleusercontent.com/d/ID=w300"            # size suffix honoured?
T3  curl -sS -o t3.bin -D - -H "Accept: image/avif,image/webp,image/apng,image/*,*/*;q=0.8" "https://lh3.googleusercontent.com/d/ID"   # WebP to browsers? alpha kept?
T4  curl -sS -o /dev/null -D - "https://drive.usercontent.google.com/download?id=ID&export=view"
T5  curl -sS -o /dev/null -D - "https://drive.google.com/uc?export=view&id=ID"; curl -sS -L -o /dev/null -w '%{url_effective} %{http_code} %{content_type}\n' "https://drive.google.com/uc?export=view&id=ID"
T6  curl -sS -L -o t6.bin -D - "https://drive.google.com/thumbnail?id=ID&sz=w600"; curl -sS -L -o t6b.bin -D - "https://drive.google.com/thumbnail?id=ID"
T7  curl -sS -o /dev/null -D - "https://lh3.googleusercontent.com/d/ID?resourcekey=RK"; curl -sS -L -o /dev/null -D - "https://drive.google.com/thumbnail?id=ID&resourcekey=RK&sz=w600"
T8  curl -sS -o /dev/null -D - "https://lh3.googleusercontent.com/d/PRIV"; curl -sS -L -o /dev/null -D - "https://drive.google.com/thumbnail?id=PRIV&sz=w600"   # what a failure looks like
T9  curl -sS -L -o /dev/null -D - -A "$GIMG" "https://lh3.googleusercontent.com/d/ID"; curl -sS -L -o /dev/null -D - -A "$GIMG" "https://drive.google.com/thumbnail?id=ID&sz=w600"
T10 for i in $(seq 1 300); do curl -s -o /dev/null -w '%{http_code} %{content_type}\n' "https://lh3.googleusercontent.com/d/ID"; done | sort | uniq -c   # throttling? repeat for thumbnail
# Dropbox
T11 curl -sS -o /dev/null -D - "https://www.dropbox.com/scl/fi/DBX/logo.png?rlkey=RL&raw=1"; curl -sS -L -o t11.bin -w '%{url_effective} %{http_code} %{content_type}\n' "https://www.dropbox.com/scl/fi/DBX/logo.png?rlkey=RL&raw=1"
T12 curl -sS -o /dev/null -w '%{http_code}\n' "RESOLVED_URL_FROM_T11"    # again 24 h later: does the redirect target expire?
T13 curl -sS -L -o /dev/null -D - "https://www.dropbox.com/scl/fi/DBX/logo.png?rlkey=RL&dl=1"   # Content-Disposition
T14 curl -sS -o /dev/null -D - "https://dl.dropboxusercontent.com/scl/fi/DBX/logo.png?rlkey=RL"
T15 curl -sS -L -o /dev/null -D - -A "$GIMG" "https://www.dropbox.com/scl/fi/DBX/logo.png?rlkey=RL&raw=1"
# OneDrive (expected to fail; confirms the refusal)
T16 curl -sS -L -o /dev/null -w '%{url_effective} %{http_code} %{content_type}\n' "https://1drv.ms/i/c/CID/TOKEN"
T17 ENC=$(printf %s "https://1drv.ms/i/c/CID/TOKEN" | base64 -w0 | tr '+/' '-_' | tr -d '='); curl -sS -o /dev/null -D - "https://api.onedrive.com/v1.0/shares/u!$ENC/root/content"
```

T18 browser: a page on `http://localhost:8080` with one `<img>` per candidate form, opened in Chromium with a fresh
profile and again signed in to the Google account that owns `PRIV`; record `naturalWidth` of each (0 = broken).
T19 mail: one signature per candidate form, sent from Gmail web to Gmail web/iOS/Android, Outlook.com, classic
Outlook (Windows), new Outlook, Apple Mail macOS/iOS (Mail Privacy Protection on), Thunderbird, Yahoo; note which
show the picture after allowing remote images, and re-check after 7 days.

Hosts to allow for those tests: drive.google.com, drive.usercontent.google.com, lh3.googleusercontent.com,
docs.google.com, www.dropbox.com, dl.dropboxusercontent.com, and the Dropbox redirect host
`uc<random>.dl.dropboxusercontent.com` (a wildcard, which the session tools cannot add: a Settings decision).
For a proper reading pass: support.google.com, workspaceupdates.googleblog.com, developers.google.com,
help.dropbox.com, www.dropboxforum.com, support.exclaimer.com, www.mail-signatures.com, www.hubspot.com,
help.patronum.io, community.front.com.

## 9. Notes for the next stage (proposals, not decisions)

- Rewrite in the browser only; keep the local picture for preview and size. No CSP change is needed for that. If the
  page ever loads the remote address to "check" it, img-src would need Google and Dropbox hosts, the visitor's
  browser would contact them, and a signed-in owner may see a private file load (their own cookies; Chrome kept
  third-party cookies, inferred), so the check would mislead. A private-window check by the visitor is the honest one.
- Drive output order: `lh3.googleusercontent.com/d/ID` first (signature vendor documents it, no redirect expected),
  `drive.google.com/thumbnail?id=ID&sz=wN` as the alternative; never `uc?export=view`. Decide after T1-T10.
- Dropbox output: `www.dropbox.com` host, `raw=1`, `dl` removed, every other parameter kept (documented route).
- OneDrive, SharePoint, Google Photos share links, Drive folders and Docs links: recognise and refuse with a sentence
  that says why and what to do instead.
- Warnings to show with a converted link: shared with anyone; not a Google/Dropbox-supported use and may stop working;
  deleting, moving to trash or unsharing breaks the picture in every email already sent; Workspace or company accounts
  may block public sharing; upload the small picture this page made.
