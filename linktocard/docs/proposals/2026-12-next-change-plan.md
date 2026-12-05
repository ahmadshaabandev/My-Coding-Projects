# Plan for the next change: the owner's production test findings, and the bulk page's sentences

Status: approved by the owner on 2026-12-05 ("Plan accepted", with the answers below). Built on branch `next-change`
(2026-12-05), not deployed: it goes to staging first and to production only with Ahmad's explicit OK (GO-LIVE.md section
20). It goes with the server change approved in `2026-12-live-hold.md` ("Owner decisions of 2026-12-05"), whose first
item is a one-use request reference plus the live hold on the bulk batch start. The owner asked for "sentences and a plan
before code"; the draft below is kept as it was sent, and the answers take precedence over it where they differ.

## Owner's answers of 2026-12-05

Recorded from the owner's message of 2026-12-05 ("Plan accepted. Answers:").

- **Bulk design (Part 2, "Design these sentences assume").** 1: yes, a matching unfinished batch is returned. 2: a feed
  is matched by the address as sent. 3: yes, the page re-sends at 0, 3, 5, 7, 10 and 15 s. 4: refuse with the second
  server message (S2): "A reference reused with a different body should not silently pick a winner." 5: the batch id is
  derived from the account and the reference, with no time limit. 6: the page uses the cover window (5:10 to 6:10,
  rounded up). 7: no takeover when the bulk page opens. 8: a logo is recognised by its bytes and the existing upload
  reused, "so a re-picked file can't charge a second batch". 9: sentence 8 is used on takeover too.
- **Findings plan (Part 1).** 10: the buttons at 8 s and the cancel at 30 s, yes. 11: the image shows while it arrives
  (top-down). 12: "Load it again". 13: B approved: a JPEG display copy, our pages only, with the screen-scan test for the
  QR code. 14: after 3 s with no session answer the built links show (no empty slot up to 10 s). 15: keep the early
  session fetch. 16: do not hide the footer links. 17: print "(1 credit)" on both tool pages.
- **Sentences.** The bulk sentences are approved as drafted, including "looking" for an unreadable reply to the bulk
  start; item 10 (the preset save's 15 s limit) is left out. The QR version of sentence 8 is approved. Design line 19
  ("…until then at the latest.") is approved. Design line 20: choice (b), "Only true claims, even if six sentences get a
  little longer. Keep them as short as you can." Also in the change: 7.2, WORD-1, P6, credits_held (local time on the
  page), the live hold (one running request per tool) and the request reference.
- **The test box (Part 1, "Questions for the owner").** 1: "Loading the image…" was seen for more than 10 s; staying past
  20 s is not confirmed, so "Open the image never appeared" is unconfirmed. 2: likely yes, the QR tab was still open (not
  recorded). 3: not measured. 4: the 3.5 s header was on or before the cover step; the 20 s header on the QR page when it
  first opened. 5: the dashboard listed 2 new images (plus 2 from 2026-12-04); at least two linktocard.com tabs were open.
  6: the Chromium is driven by automation and its traffic went through another computer's home connection, so a proxy
  or a frozen HTTP/2 or HTTP/3 connection on that path is the likely cause; the protocol and a net-export were not
  captured.
- "Go ahead and write the code to staging. No production deploy until Ahmad approves."

## Part 1. The owner's paid test on production (ce64ab9d, 2026-12-05)

The money was right: one cover and one QR code, 1 credit each, top-up 998 to 996. The plan card's top-up row, the
"Top-up purchases" line and the AI images tab passed. Four problems were reported; the investigation (staging, which
runs the same code, plus signed-out GETs on production and local Chromium reproductions) found the following.

### Causes

1. **The preview frame stayed on "Loading the image…"** (both tools) and the new QR thumbnail stayed blank.
   - The server is not the cause (high confidence for the code, measured on staging only). The PNG is stored in R2
     before the paid answer; `GET /i/ai/{id}.png` is one D1 read and a streamed R2 body with `content-length`, with no
     edge cache, `cache.put`, tee or Range handling. On staging the first GET of a brand-new image took 367 ms
     (cover, 535 KB) and 460 ms (QR, 1.46 MB); the real page showed the image 373 ms and 464 ms after the answer.
   - The page turns any slow or stuck download into a silent wait (high confidence): `imageFrame`
     (`site/public/assets/js/ai-tools.js`) keeps the image hidden until its last byte, retries only on an `error`
     event (a stalled download never raises one), shows "The image is slow to load." with "Open the image" only at 20 s,
     and never cancels the download. The dashboard uses the full PNGs (QR 1.3-1.7 MB) as 240 px thumbnails.
   - Chromium shares one download of a URL between tabs (measured): while the tool page's QR download was stuck, the
     dashboard's QR thumbnail of the same URL waited on it, and "Open the image" in a new tab joined it too. That fits
     "cover thumbnail drawn, QR thumbnail beige" with a single stuck request.
   - Why the owner's download stalled is not established (low confidence). Candidates on the owner's side: an HTTP/1.1
     proxy on the box, or a frozen HTTP/2 or HTTP/3 (QUIC) connection; production advertises `h3`, and curl uses a
     fresh TCP connection each time.
2. **The signed-in header arrived late.** Every page is built showing "Sign in | Start free". `site.js` is a module
   script at the end of `<body>`: it asks `GET /auth/session` only after the HTML is parsed and `site.css` has loaded,
   with no time limit, so every signed-in visitor sees the signed-out header until the answer (0.2-0.8 s on a normal
   link, measured). The owner's 3.5 s and 20 s fit queuing behind stuck downloads (inferred): over HTTP/1.1, 6 busy
   connections per host made a new page wait 3-10 s in our reproduction.
3. **The browser stopped loading pages.** After a successful paid answer neither tool page leaves anything running
   (measured on staging for 300 s, and confirmed in the code). Two ways the site can still block a browser:
   - over HTTP/1.1, stuck image downloads hold Chromium's 6 connections per host (reproduced: navigations waited 60 s);
   - over HTTP/2 or HTTP/3, one frozen connection blocks every request to the host (reproduced locally over HTTP/2:
     90 s and 200 s), and no page code can fix that.
   Gaps on our side that can hold a connection: a stuck image is never cancelled; the paid POST is never aborted (only
   matters when its answer is lost); `/auth/session` has no time limit.
4. **Minor: "Make the QR code" before "(1 credit)".** That is the label printed in the HTML before the script runs
   (`site/pages/tools/ai-qr-code-art.html`, disabled). The script writes "Make the code (1 credit)" only after
   `GET /api/config` and `GET /api/me` answer; typing never changes it. The cover page prints "Make the cover".
5. **The dashboard header** ("Docs | Pricing | Sign out", no Dashboard link) is intended: on the dashboard the link would
   point to the page itself, and three items fit a 320 px phone.

### Hotfix: no

Money and data are not at risk (each image is charged once, after it is stored), and the cause on the owner's path is
not known. A hotfix that only shortened the 20 s timer would mostly show an "Open the image" link that joins the same
stuck download (measured).

### Plan

- **A. The image frame** (`ai-tools.js` `imageFrame`). Times from each show and from each "Load it again":
  - 0 s: "Loading the image…" (as today);
  - first `error`: one automatic retry after 1.5 s (as today); second `error`: at once, "The image did not load."
    with a "Load it again" button and "Open the image";
  - 8 s without the image: "The image is slow to load." with "Load it again" and "Open the image" (today 20 s, with no
    button). The download goes on: a 1.6 MB QR code takes 12 s at 1 Mbit/s;
  - 30 s without the image: the download is cancelled (`removeAttribute('src')`, verified to free the connection unless
    another tab shows the same URL), and the line becomes "The image did not load." with the button and the link;
  - "Load it again" and "Open the image" use a fresh query (`?retry=N`, `?open=N`; the image route reads only the
    path), so neither joins a stuck download;
  - choice: show the image while it arrives (drawn from the top, the line laid over it) instead of hiding it to the end.
- **B. A smaller display copy** (server; optional, needs the owner's OK as a new item). When a cover or QR code is made,
  also store a JPEG display copy (QR 1024 px, cover 1200 x 630) as an R2 object next to the PNG, recorded in the image's
  meta JSON, served at a new `/i/ai/` path under the same checks as its PNG, deleted with it, and returned as
  `preview_url`. No D1 change, no migration. The frame and the dashboard cards show it; downloads, "Open the image" and
  "Copy link" keep the full PNG. Targets: under 300 KB per copy; the QR copy must still scan from the screen (tested
  with `decodeQr`). Today the test account's dashboard loads 17.4 MB for 20 cards.
- **C. The header.** A tiny classic script, `session.js`, loads early in `<head>` (`async`, no imports, Safari 15
  safe), with a preload of `/auth/session`; it applies the answer and aborts after 10 s. While the answer is pending,
  "Sign in" and "Start free" are kept invisible (their space kept, so nothing moves) for at most 3 s, then shown as
  built; without JavaScript they show at once (`noscript.css`). `site.js` stops asking. No CSP change. In a reproduction
  the signed-out header was shown for 0 ms in 12 of 12 signed-in runs. It cannot make a stuck connection faster: in the
  owner's 20 s case the slot stays empty for 3 s and then shows the built (signed-out) links until the answer arrives.
- **D. No request left open.** The image cancel of A (and a 30 s limit per dashboard thumbnail if B is approved), the
  10 s abort of C, and the paid POST aborted at its deadline (the end of its window, when the server can no longer be
  running it). The bulk page's new start code follows the same rule.
- **E. The printed labels.** Print "Make the code (1 credit)" and "Make the cover (1 credit)" in the HTML, from the one
  number in `src/config.ts`, so the label does not change for a signed-in visitor; signed out it changes once, to "Sign
  in to make the code" / "…the cover". A test keeps the printed and scripted labels the same.
- **Tests**: Node fake-DOM tests for every time above, the fresh queries, the cancel, the session script (true, false,
  error, bad body, 10 s abort, back/forward cache, no JavaScript), the abort of the paid POST and the labels; Workers
  tests for B; Chromium checks against a local server that stalls image bodies and one that freezes a connection, each
  with HTTP/2 and with HTTP/1.1, including the dashboard open on the same image; a staging run with one real cover and
  one real QR code on the test account.

### New or changed visible text (part 1)

- New button: "Load it again" (not "Try again", which on a page whose main button costs a credit can read as "make it
  again").
- Reused, new timing or case: "The image is slow to load." (8 s, with the button and the link); "The image did not
  load." (also at the 30 s cancel); "Open the image"; "Loading the image…".
- Reused as printed labels: "Make the code (1 credit)", "Make the cover (1 credit)".
- A dashboard thumbnail that times out (with B) shows its card's existing kind name, "Cover" or "QR code".
- Header: none.

### Questions for the owner about the test box

1. Did you stay on the frame past 20 s? Today's code shows "Open the image" at 20 s whatever the network does.
2. Was the QR tool tab still open when the dashboard showed the blank QR thumbnail?
3. How long did the PNG download take?
4. When were the two header observations made, relative to the cover and QR steps?
5. How many AI images does your dashboard list, and how many linktocard.com tabs were open?
6. Is the box's Chromium driven by Playwright or a proxy, and what does DevTools show in the Protocol column for
   linktocard.com (h3, h2 or http/1.1)? A `chrome://net-export` capture would answer this and show a frozen connection.

## Part 2. The bulk page's sentences (draft, checked by two independent reviewers)

These are the bulk page sentences for the next change (a one-use request reference on the bulk batch start, plus live hold), and the QR version of sentence 8. They are drafts for your approval, and no code has been written. In the items below:
- {time} is the local time localTime(paidRequestEnd(at)), where at is when the page sent the last batch request of this tap.
- "1 credit" comes from ai.credits_per_image.
- When any state below ends, the button and the note go back to their normal text:
  - Button: "Make the covers" (reused: bulk-blog-covers.html:94)
  - Note: "Signed in as {email}. Each finished cover costs 1 credit, taken when it is stored." (reused: ai-bulk.js:150). The note comes back only once /api/me has answered. It stays empty until then.

1. Looking for the batch after a lost or unclear answer
When: The preset has been saved, and one send of the batch request gets one of these:
- no answer within 15 s;
- status 0 ("could not be reached");
- an answer that is not ours (a proxy's 408 page, an edge 502);
- our internal_error;
- a 2xx with no batch in it;
- a 409 request_in_progress naming this tap's own reference;
- on a re-send only: 401, 403 account_suspended, 429 or 503.
It also shows when the history entry holding the start's record is opened again (reload, Back, Forward), even if the account check fails. Once any send of the tap has had one of these answers, these words stay until a send or a look settles the tap (items 3 to 7), whatever later sends get, or until {time}.
Where: button #ai-submit; note #ai-account (in place of "Signed in as …"); status #ai-status.
- Button: "Looking for it…" (reused: ai-cover.js:125, ai-qr.js:118)
- Note: "Looking in your account for a batch from your last request." (new: ai-cover.js:125 with "a cover" changed to "a batch"; the README.md:1500 draft)
- Added to the note, only in the look phase (after the re-sends, or at once after a reload) and only while {time} is still ahead: " This page keeps looking until {time} (your time) at the latest." (new: built from ai-cover.js:129 and your approved "Held until … (your time) at the latest.")
- Status: "Checking whether the batch was created." (new: ai-cover.js:602 with "the cover was made" changed to "the batch was created")

2. Another start on the account is running
When: Every send so far got 409 request_in_progress naming another reference, and no send of this tap had an unclear answer. If one had, item 1 applies instead.
Where: button #ai-submit; status #ai-status; problem #ai-error.
- Button: "Starting…" (reused: ai-bulk.js:350), unchanged while the page re-sends on its schedule.
- Status: set to empty at the first re-send, because the preset is not saved again. No new words.
- End state: every send got that same 409 until the tries ran out, so no send ran and none is on its way.
  - Problem title: "That did not work." (reused: ai-tools.js:281)
  - Problem message: the server's message S1 (item 11).
  - Status: the title.
  - The record is cleared and the button comes back.

3. The batch for this tap is found
When: A send gets 200 with replayed_by "request_ref", or a look by reference returns the batch this tap created. The look's answer must carry running, and matched must not be true.
Where: the Progress view #ai-result, reset as after a 202. The line is in #ai-expires, above the batch line. The status is #ai-status.
- Heading: "Progress" (reused: bulk-blog-covers.html:101). The batch line (reused: batchStatusText, ai-bulk.js:66-95), the meter and the actions are unchanged.
- Line: "We looked in your account for the batch of your last request: this is it, and it was created once." (new: follows the found line at ai-cover.js:137)
- Status: the same words.
- The note and the button go back.

4. A re-send created the batch (the first send never arrived)
When: A re-send gets 202.
Where: the Progress view, followed as after any 202. #ai-expires is hidden and the status is set to empty.
- No new words. The note and the button go back.

5. A repeated start got back an earlier batch that had not finished
When: A send (the first or a re-send) gets 200 with replayed_by "same_covers", or a look by reference returns a batch with matched true. That means one of two things:
- the account had an unfinished batch from the bulk page (queued, running or paused) with the same source, site name, size, style, motif, text layout, colours and logo; or
- this tap's reference was already tied to that batch (C10).
Where: the Progress view follows that batch. The line is in #ai-expires; the status is #ai-status.
- Line, for a feed: "A batch you asked for earlier, with the same feed address, site name, size, style, motif, text layout, colours and logo, had not finished. So no new batch was created, and nothing was charged for this request. Each finished cover of that batch costs 1 credit, taken when it is stored." (new)
- Line, for a CSV file: "A batch you asked for earlier, with the same posts, site name, size, style, motif, text layout, colours and logo, had not finished. So no new batch was created, and nothing was charged for this request. Each finished cover of that batch costs 1 credit, taken when it is stored." (new)
- Where the words come from:
  - "you asked for earlier": approved sentences 4 and 8;
  - "for this request": modelled on approved server sentence 1's "for this one";
  - "posts": the page's "2. Posts";
  - "text layout": bulk-blog-covers.html:127;
  - the last sentence: ai-bulk.js:150 and bulk-blog-covers.html:136.
- Status: the same words.
- The note and the button go back.

6. Nothing could be confirmed
When: any of these:
- by {time}, no send and no look settled the tap (the looks failed, or found nothing);
- the early stop: a look showed the reference not running and no batch, after an earlier look showed it running or a 409 named it;
- a 409 request_ref_used;
- a re-send got 400 with details.unknown_fields containing "request_ref".
Where: problem #ai-error; status #ai-status.
- Title: "We could not tell whether your batch was created." (new: ai-cover.js:148 with "cover was made" changed to "batch was created")
- Message: "If it was, leaving this page does not stop it, and each finished cover costs 1 credit, taken when it is stored. Look under Batches in the AI images tab of your dashboard before you try again." (new, built from existing words:
  - "If it was," and "before you try again": ai-cover.js:149;
  - "Leaving the page … does not stop it" and "the AI images tab of your dashboard": ai-faq-credits.html:4;
  - the charge sentence: ai-bulk.js:150;
  - "Batches": dashboard/ai.js:163 and 233.)
- Added only while the Progress view shows a batch from an earlier tap: " The batch shown on this page is from an earlier request." (new: ai-cover.js:149 with "cover" changed to "batch")
- Link: "Open your batches", to /dashboard#ai (new: the README.md:1504 draft, built like "Open Recent AI images", ai-cover.js:150)
- Status: the title.
- The record is cleared, and the note and the button go back.

7. Definite refusals
When: one of these answers:
- 402;
- the cap's 409;
- "Preset not found.";
- the 400s (except item 6's and item 8's request_ref 400);
- 413;
- 403 forbidden;
- the feed's 422 or 403.
Each counts as final on any send, but only once no earlier send of this tap is still unanswered. Until then the page stays in item 1, looking, until those sends are answered or {time} passes.
On the first send only, these also count as final: 401, 403 account_suspended, 429 and 503 not_configured.
Where: problem #ai-error, with the existing problems unchanged. No new words. The record is cleared.
Why they stay true: the server looks up the reference before all of them, and it runs the match before the 402, the cap and the feed fetch. "Preset not found." and the 400s are about this request's own body.

8. After a rollback, in a tab opened before it (optional)
When: The first send of a tap gets 400 with details.unknown_fields containing "request_ref". On a re-send, the same answer leads to item 6.
Where: problem #ai-error.
- Title: "This request was refused." (reused: ai-tools.js:226)
- Message: "Reload the page and try again." (reused: ai-tools.js:226)

9. Old cached bulk pages against the new server
When: A page loaded before the deploy sends a start. It sends no reference, so the server makes one.
Where: as today. No new page words.
- A 409 shows "That did not work." followed by S1.
- A 200 same_covers is followed under "Progress" with no line, which stays true.

10. A time limit on the preset save and the logo upload (optional; I recommend leaving it out of this change, as it is pre-existing and involves no money)
When: POST or PATCH /api/ai/presets, or POST /api/ai/uploads, has no answer within 15 s.
Where: problem #ai-error.
- Title: "The server did not answer in time." (new)
- Message: "Wait a minute, then try again." (reused: ai-tools.js:282-283)

11. Server message S1: 409 conflict, reason request_in_progress, tool bulk
When: A session bulk start arrives while another bulk start of the account holds the run row (or its row was left behind, for up to 5 minutes). Old cached pages and hand-made calls see it, and so does item 2's end state.
Where: error.message.
- "Your earlier request to start a batch still counts as running, for at most 5 minutes after it arrived. Nothing was created or charged for this one. See Batches in the AI images tab of your dashboard." (new. "Nothing was … charged for this one" is from approved sentences 1 and 2; "See … in your dashboard" is from the approved request_ref_used message; the 5 minutes come from AI.modelCreditHoldMs.)

12. Server message S2: 409 conflict, reason request_ref_used, bulk (only if you choose refusal; see design line 4)
When: A send's reference already has a batch, or a C10 tie, made from a different body.
Where: error.message.
- "This request reference was already used for another batch. Nothing was created or charged for this request. See Batches in the AI images tab of your dashboard." (new: adapts the approved request_ref_used message)

13. Server item error ENQUEUE_FAILED, changed (src/ai/batches.ts:362; only the JSON shows it)
When: A queue send fails and the unsent items are failed.
Where: the item's error.message.
- "This cover could not be queued. Nothing was charged for it; send it again in a new job once this one has finished." (changed: adds "once this one has finished")
Reused unchanged:
- '"request_ref" must be 32 lowercase hexadecimal characters.' (src/routes/ai.ts:183)
- "AI covers cannot be stored on this deployment (no signing key)." (src/ai/batches.ts:951)
- the cap message (src/ai/batches.ts:329)
The 200 replays carry flags only, with no message.

QR version of sentence 8:
- QR (new): "We looked in your account for the QR code you asked for earlier: it was made and charged once (1 credit, for the PNG and SVG together)."
- Cover (approved): "We looked in your account for the cover you asked for earlier: it was made and charged once (1 credit)."
When it shows: after a tap the server refused with 409 request_in_progress naming another request's reference (approved sentence 6's note was shown), once the look finds that QR code.
- When the 409 named the page's own reference (a resend by the network), the existing line stays: "We looked in your account for the QR code of your last request: it was made and charged once (1 credit, for the PNG and SVG together)." (ai-qr.js:130)
- The status stays "The QR code is ready. 1 credit was used, for the PNG and SVG together." (ai-qr.js:113-114).
- In code: (${credits(count)}, for the PNG and SVG together), with count taken from the found code's credits_used.
- OWNER CHOOSES: should sentence 8 also be used when the page opens and takes over a running request (sentence 5)? It is true there too.

Design these sentences assume:
1. OWNER CHOOSES. Same-covers match: I recommend yes.
   - It is what returns the running batch to a repeated start that has a new reference: another tab, a reload, or the tap after CHG-3's early window end.
   - The cost: a deliberate second batch of the same source and settings, while the first is unfinished, gets the first one back.
   - Item 5 exists only with it.
2. OWNER CHOOSES. Match key for a feed: the feed address as sent (recommended) or the fetched posts. With the posts, both sources use item 5's CSV wording.
3. OWNER CHOOSES. In-page re-send of the same body and reference, at 0, 3, 5, 7, 10 and 15 s, each waited for 15 s: I recommend yes.
   - It is safe against the rollback target ce64ab9d, which refuses request_ref with a 400 before it stores anything.
   - It is the bulk form of the cover/QR "second step" you left undecided.
   - With "look only" instead, item 1's time sentence shows from the start, and item 2 needs a bulk version of approved sentence 4 (not drafted).
4. OWNER CHOOSES. Same reference with a different body: refusal with S2 (recommended), or "the ref decides" as for covers, which drops S2.
5. OWNER CHOOSES. Where the reference is kept:
   - a batch id derived from the account and the reference, with no time window (recommended; stricter than your 24 hours, at no cost); or
   - the reference in the preset JSON, with the 24-hour look.
   The words are true under both.
6. Required: C10. A reference answered same_covers is tied to that batch for 24 h, with this request's own body hash, so S2 compares the right body. Later sends of it answer same_covers again, and GET ?request_ref= returns matched: true. Without C10, item 5 must not be shown.
7. Required with the match: C11. When a replay or a match finds a batch never claimed (started_at null) for more than about 2 minutes, the server sends its queued items' messages again. Each item's claim still makes its cover once. Without this, a stuck batch shows "Waiting to start." to every repeat.
8. Server order:
   1. reference look (the derived id and the C10 row);
   2. run-row claim;
   3. look again;
   4. preset and body checks ("Preset not found.", the 400s);
   5. the match;
   6. the 402, the cap's 409 and the feed fetch;
   7. the insert.
   Item 7 is true only in this order.
9. Live hold: one bulk start per account at a time. It uses a run row with tool "bulk", lasting 300 s and released in a finally. A second start gets 409 request_in_progress with Retry-After: 10 and S1.
10. Recommended: run the start inside untilSettled, and guard the insert with the run row.
    - A client that goes away no longer cuts a start between the insert and the queue send.
    - A start that outlives its row cannot create a batch.
    - The sentences no longer depend on either.
11. OWNER CHOOSES. How long the page waits: reuse paidRequestEnd, 5 min 10 s rounded up to the minute (recommended, no new number), or set a shorter bulk limit in src/config.ts. It changes only {time}.
12. Page rules:
    - The record { tool: "bulk", ref, at } is kept in history.state only. The body is kept in memory only.
    - A new reference is made only for a new tap.
    - After a reload, the page only looks: GET /api/ai/batches?request_ref=, which answers { batches, running, matched }.
    - A look counts only if its answer carries running.
    - At every tap, #ai-expires is hidden and cleared.
    - "Make the covers" and "Preview the first title" stay locked while the page looks.
    - With a record, the page looks even when /api/me failed.
13. Recommended no: taking over a running bulk start when the bulk page opens. Yes would need two more sentences built like approved 3 and 4.
14. The early stop (your approved part 1) applies to bulk and shows item 6. There is no "known not started" problem, because a re-send that got no answer may still be on its way.
15. OWNER CHOOSES. A logo file chosen again, instead of kept from the saved preset, is uploaded with a new logo_id. The match then misses it, and a second batch is made and charged.
    - Recommended: store a hash of the bytes in POST /api/ai/uploads, and return the existing upload for the same bytes.
    - Otherwise GO-LIVE.md and the README must say so.
16. Scope: the session route only. /v1/ai/batches is unchanged, so the docs' "answers 202" stays true. Batches created before the deploy are never matched, so in the first hours a repeat of an old unfinished batch still starts a second one or hits the cap.
17. An unreadable 2xx to the bulk batch request goes to item 1, not to your approved "The server sent a reply this page could not read. Reload the page and try again.". A reload would lose the CSV file, and the batch may exist.
18. Your credits_held decision does not reach the bulk start, because a start holds no credits. The bulk page's paused credits_held line is unchanged.
19. OWNER CHOOSES. The approved cover and QR notes end "…, and this page keeps looking until then." (ai-cover.js:129, ai-qr.js:122). With the approved early stop, that can be false. Recommended: "…, and this page keeps looking until then at the latest."
20. OWNER CHOOSES. A run row left behind by a stopped Worker (up to 5 minutes) makes approved cover/QR sentences 1 to 6 ("is still being made") false in that state, as S1 was before. Reword them the same way, or accept it.
21. Two things change by design:
    - the bulk check in tests/node/ai-unclear-answers.test.ts (it asserts the page keeps no record);
    - GO-LIVE.md section 19's "Known open item" paragraph.

Changed after the checks:
- A1: Added a page rule: at every tap of "Make the covers", #ai-expires is hidden and cleared. The item 3 and item 5 lines then never stay up into the next tap.
- A2 and B2: Item 1's time sentence now says only what the page does: " This page keeps looking until {time} (your time) at the latest." It makes no claim about when the server can still create the batch, so it is true for a 2 MiB CSV on a slow line. I chose this over gating by body size or timing by XHR because it needs no new code path.
- A3: The sentence ends "at the latest", so the early stop does not make it false. The same change is offered for the approved cover/QR notes (design line 19).
- A4: With no claim about the server's limit, item 6's "could not tell" stays true after a last look that found nothing. The optional "known not started" problem is removed.
- A5: "started" became "created" wherever creation is meant: item 1's status, item 3, item 5, item 6's title, S1 and S2. The batch line can read "Waiting to start.", and started_at is set only at the first claim.
- A6 and B1: C10 is required. A send or look that reaches a batch through it answers same_covers or matched: true, and the page shows item 5's line, never item 3's.
- A7 and B8: The found line is now "…: this is it, and it was created once."
- A8: S2 says "Nothing was created or charged for this request.", consistent with S1.
- A9: Item 5 names the feed address or posts, site name, size, style, motif, text layout, colours and logo, instead of "preset settings". The site name is not part of the preset, and the match ignores the preset's name.
- A10: C11 (sending the queue messages again for a batch never claimed) is now required together with the match.
- A11: S1 now says "still counts as running, for at most 5 minutes after it arrived", so it stays true for a row left behind. The same flaw is flagged for approved sentences 1 to 6 (design line 20).
- A12: A refusal on a re-send is final only once no earlier send of the tap is unanswered. Until then, item 1.
- A13: 413 and 403 forbidden are final on any send. 403 account_suspended is final on the first send, and goes to item 1 on a re-send.
- A14: Once any send of the tap had an unclear answer, item 1's words stay. Item 2 applies only while no send was unclear.
- A15: With a record, the page looks even if /api/me failed. The note comes back only after /api/me answers, and is empty until then.
- A16: The false "The server could not be reached." for a timed-out preset save is dropped. Optional item 10 gives a true title, and I recommend leaving the time limit out.
- A17: The ENQUEUE_FAILED item message now ends "once this one has finished" (item 13).
- B3: Item 5 ends with "Each finished cover of that batch costs 1 credit, taken when it is stored."
- B4: The optional "No batch was started for your last request." problem is dropped.
- B6: The re-uploaded logo gap is added as design line 15, with the byte-hash fix for you to choose.
- B7: Item 6's message now says what happens to money if the batch was created ("leaving this page does not stop it, and each finished cover costs 1 credit…").
- B9: The server order is corrected: the preset and body checks come before the match (design line 8 and item 7's "why").
- B10: Item 2 sets the status to empty at the first re-send. "Saving the preset…" was false while the page re-sends.
- B11: Sentence 8 shows only when the 409 named another request's reference. The page's own reference keeps the existing found line.

Rejected:
- B5 (remove item 6's "The batch shown on this page is from an earlier request." and hide the progress view at every tap): The sentence is true wherever it shows, and it is what tells the visitor that the progress view is not this tap's batch. Hiding a running batch's progress after a failed second tap would take away a true view. In the checker's scenario the dashboard shows the same single batch either way, so the later tap happens the same with or without the sentence.