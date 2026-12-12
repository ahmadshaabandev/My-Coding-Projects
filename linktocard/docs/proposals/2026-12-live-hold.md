# Proposal: tell the tool pages about the account's running paid request (CHARGING-1)

Status: approved by the owner on 2026-12-05 as one paid-path change after the header-topup deploy, not part of it:
option C of this proposal together with the one-use request reference (2026-12-request-ref.md). The header-topup release
is live since 2026-12-05 09:44 UTC (GO-LIVE.md section 19). The same day, in their review of the final report, the owner
approved the sentences, decided the open choices and widened the change to the bulk page's batch start: see "Owner
decisions of 2026-12-05" below, which take precedence over the rest of this file where they differ. Built on branch
`next-change` (2026-12-05), with the bulk page's sentences as the owner approved them the same day
(2026-12-next-change-plan.md, Part 2 and "Owner's answers of 2026-12-05"); not deployed. It goes to staging first, is
reported to the owner before it is deployed, and goes to production only with Ahmad's explicit OK (GO-LIVE.md section
20).

Scope: `POST /api/ai/covers` and `POST /api/ai/qr` (the session routes the cover and QR tool pages use), `GET /api/me`,
and the cover and QR page scripts. The `/v1` API, bulk covers, signed cover URLs and `src/lib/quota.ts` do not change.
(Widened on 2026-12-05: the bulk batch start, `POST /api/ai/batches` and the bulk page, is in the change too; below.)

## Owner decisions of 2026-12-05 (review of the final report for `e32ed0f`)

Recorded from the owner's message of 2026-12-05; their words are quoted where the exact words matter.

1. **The bulk batch start comes first.** The bulk page's lost start (GO-LIVE.md section 19, "Known open item") was
   accepted as a known gap of the header-topup release. The next server change closes it, as its first item: "add a
   one-use request reference to the bulk batch start, plus live hold, so that a repeated start returns the running batch
   and charges nothing." The bulk page's sentences are sent to the owner when drafted ("Send me the bulk sentences when
   you draft them").
2. **The clock-jump case.** "Note in that change that the clock-jump case you reproduced (the paid button coming back
   early after a clock jump) must be closed by the server reference too, and add a test for it." That case is the
   reviewers' CHG-3 / LK-4 part b of 2026-12-05: a device clock set forward by about 2 to 3 minutes or more while a page
   looks ends its window early and offers the paid button while the first request may still run; a second paid POST was
   reproduced. With this change the server must refuse that second request, or answer it with the running one, and
   charge nothing, and a test must show it.
3. **Sentences approved:** the six of section 7; the request_ref_used message of 2026-12-request-ref.md section 2.2,
   "This request reference was already used for another image. Nothing was charged. See Recent AI images in your
   dashboard."; and section 7's seventh sentence for the found line after a refused tap, "We looked in your account for
   the cover you asked for earlier: it was made and charged once (1 credit)." and the same for the QR code. The QR
   code's exact words are shown to the owner with the bulk sentences, since its found line today ends "(1 credit, for
   the PNG and SVG together)".
4. **Choices made:** one running request **per tool** (section 13 item 2); optional part 1 of section 12 included (stop
   looking once the request has ended; parts 2 and 3 were not asked for); a 24-hour window for request references
   (`AI.requestRefKeepMs`, 2026-12-request-ref.md section 9 item 2); no migration (its item 1); and a request reference
   on the bulk start too. Not decided: whether to plan the second step of 2026-12-request-ref.md (its section 9 item 4).
5. **Also in the same change**, from the same review:
   - The daily-limit message shows its title once. Today the cover and QR pages show "AI images have reached their
     limit for today. AI images have reached their limit for today. Try again after 00:00 UTC. Nothing was charged."
   - credits_held, on the server message and on the page, with the page's title dropped: "Your remaining credits are
     held by an AI image request that stopped before it finished. Nothing was charged." then "Held until … (your time)
     at the latest."; when more than one request holds credits, "by AI image requests that stopped before they
     finished". Settled in the owner's next message the same day: the page shows only the local time ("Held until …
     (your time) at the latest."); the server message keeps its UTC time for API users. For the "still being made" case
     the page shows its own "still being made" sentences (section 7, sentences 3 to 6) and no credits_held text.
   - The page's sentence for a 2xx answer it cannot read: "The server sent a reply this page could not read. Reload the
     page and try again." in place of "The request failed (HTTP 200). Reload the page and try again."
   - P6: the dashboard's "Download the PDFs made so far (.zip)" button, which scrolls a running batch's page 45 px
     sideways at 320 px; the fix (shorter words or a stylesheet change) goes to the owner first.
   - Left as they are, by the owner's decision: a paid request with no answer is looked up only at the end of its
     window, and without a record three failed account checks show "Sign in to make the cover" / "Sign in to make the
     code".
6. "Report before deploying, as before."

## Summary

- **The gap.** The record of a paid request lives only in the history entry the POST was sent from. Any other entry of
  the tool page (an earlier one reached by Back, a new one opened from a link) and any other tab or device opens with
  the paid button, while the first request may still be running. With credits for 2 or more images, a tap there makes
  and charges a second image. The credit hold only refuses what the account cannot pay for.
- **Recommended (option C).** The server lets an account run **one tool-page paid request per tool at a time**, and
  says which one is running:
  - Each session paid request takes a short-lived row `ai-run:{account}:{tool}:{ref}` in `tool_usage`. It takes the row
    first, before the body checks, the URL checks, the credit hold and the model. It is one atomic statement, and
    it fails while another live row exists for the same account and tool.
  - A request that finds one running gets **409 `conflict`, `request_in_progress`**. Nothing is made, nothing is
    charged, and no model is called. The answer names the running request's `request_ref` and how long it has been
    running.
  - **`GET /api/me`** (both tool pages already load it) lists the account's running tool-page requests (`ai_running`).
  - The page treats the named request as its own. It writes `{ tool, ref, at }` into **its own** history entry
    (history.state only, as the owner ruled), locks its paid controls, runs the **existing lookup by that ref**, and
    shows the found image or the existing problem. A page that opens while a request runs does this at once. A page
    that was already open does it when its tap gets the 409.
- **No migration.** It uses `tool_usage`, like the credit holds. `src/lib/quota.ts` and `paidCover`/`paidQr` are not
  changed.
- **Not affected:** `/v1`, bulk and signed covers. A cover and a QR code can still be made in parallel. Two covers at
  the same moment from two tabs of one account cannot: the second waits for the first.
- **It works with the request_ref proposal.** The run row covers that proposal's claim, so they can ship as one change
  with one row, one 409 and one page branch (section 10).
- **New wording to approve:** two server messages and four page notes (section 7).

## 1. What happens today

- `src/routes/ai.ts` takes `request_ref` out of the body (`takeRequestRef`), and `createCover`/`createQr`
  (`src/ai/service.ts`) run `paidCover`/`paidQr` inside `untilSettled`. Those functions check the body and, for QR,
  the URL (resolver and Web Risk). Then they hold one credit (`holdAiCredit` → `holdCredits`, one `INSERT` that
  succeeds only while every live hold fits the account's credits), call the model, store the image with
  `meta.request_ref`, and charge it. The charge batch takes the credit, deletes the hold and marks the image paid.
- Nothing stops a second session request of the same account while the first runs. With n credits, n requests pass
  the hold. The page's only guard is its own lock (`pageLock`) and the record in its own history entry
  (`pendingPaid`, `site/public/assets/js/ai-tools.js`), which no other entry, tab or device can read. The doc comment
  of `pendingPaid` and the README entry for 2026-12-04 say so, and they say that closing the gap needs a server signal.
- The reviewer reproduced this against the real local server. Top-up 5 went to 3: two covers were made and charged.

Facts the options below depend on:

- **One `now` per request.** The route's `Date.now()` is passed down. The credit hold's expiry is `now` plus its kind's
  length (`HOLD_KINDS`: model 300 s, reuse 300 s), and `storeAsset` writes the same `now` into `created_at`. So a hold's
  start (`holdStart`) equals the image's `created_at`, to the millisecond.
- **Holds have no owner tag.** Their bucket is `ai-hold:{account}:{kind}:{random}`, whether the hold comes from a tool
  page, `/v1`, a bulk item or a signed cover URL (`presetCover`). Nothing in a hold says which of these it is, and
  nothing carries a ref.
- **Times.** `AI.modelRequestMs` is 180 s, the longest a request can still be running, counted from its start.
  `AI.modelCreditHoldMs` is 300 s, that plus a 2-minute margin. The page's lookup lasts from the tap to
  `PAID_REQUEST_MAX_MS` (300 s) + `PAID_REQUEST_REACH_MS` (10 s), rounded up to the minute.
- **There is a gap before the hold.** Before it, the request checks its body, reads its preset and logo, and, for QR,
  runs the URL checks (3 s each, part of the 30 s `AI_FINISH_MS` budget). During that time no hold exists.

## 2. The owner's rules this must keep

- The record stays in history.state: no cookie, no localStorage or sessionStorage, no other browser storage.
- Any paid-path server change is its own proposal, deployed separately after the current deploy.
- No CSS edits, no new dependency. New wording needs approval.

## 3. The options compared

### 3.1 Option A: `GET /api/me` lists live credit holds, and the page locks

**Behaviour.** `GET /api/me` would add the account's live holds that are younger than `AI.modelRequestMs`:
`[{ kind: 'model' | 'reuse', started_at, ends_at }]`, where `started_at` = `holdStart` and `ends_at` = `started_at` +
`AI.modelRequestMs`. A tool page that opens before the latest `ends_at` locks its paid controls and shows the existing
"Looking for it…" words until then. Then it shows the found image or the existing "We could not tell" problem.

**How it would find the image without a ref, exactly.** A hold's start equals its image's `created_at` (section 1), and
`GET /api/ai/assets` returns `created_at` as an ISO string with milliseconds (`iso`). The page would look for exactly
one asset where all of these hold:

- `kind` is the page's tool
- `created_at === started_at`
- it is paid (`charged_to` is `plan` or `topup`, and `credits_used` > 0)
- `request_ref !== null`, since only tool-page images carry a ref

Zero matches by the end means the existing problem. Two matches are possible when two requests started in the same
millisecond, for example two bulk items in one consumer run, or parallel `/v1` calls. Those would be shown as the
existing "several" problem.

**What it does not cover.**
- **A tab opened before the request** never learns of it, because `/api/me` is read when the page opens. Its tap
  still makes a second image. A `GET /api/me` just before every paid POST would narrow the race, but it costs a round
  trip on every tap and it still is a race.
- **Back to an entry restored from the back-forward cache** runs no script, so it reads nothing.
- **The gap before the hold.** A page that opens during a QR request's URL checks sees no hold.
- **Holds that are not from a tool page.** A bulk job (up to 100 covers, two jobs at a time), a `/v1` integration, or a
  signed cover URL viewed for the first time by a social crawler all hold credits. The tool page cannot tell those
  holds from its own, so it would lock and look for minutes and then say "We could not tell whether your cover was
  made" about a cover the visitor never asked for.

**Variant A′: tag the hold.** A session request could write its tool and ref into its hold's bucket:
`ai-hold:{account}:model:{random}:{tool}:{ref}`. Old code still reads the kind from the first segment, and the hold sum
does not change. `/api/me` could then list refs, and the page would look up by ref instead of matching times. That
removes the time match and the bulk/API problem. It still misses the tab opened earlier, the back-forward cache and
the gap before the hold, because nothing refuses the second POST.

**Verdict.** A has no write on the paid path, but it does not close the double charge. It reduces it.

### 3.2 Option B: the server refuses a new session request while another live model hold exists

**Behaviour.** A new `POST /api/ai/covers` or `/api/ai/qr` would get a clear answer that nothing was charged
(for example a 409) while the account has a live model hold younger than `AI.modelRequestMs`.

**How it would have to be built.**
- *B1: read the holds, then hold.* This races. Two requests that both read "no hold" both hold and both charge.
- *B2: refuse inside the hold statement.* `HOLD_CREDITS_SQL` would gain
  `AND NOT EXISTS (a live model hold of this account younger than modelRequestMs)`, but only for session requests.
  That decision is atomic, and it is correct for money. But it changes `holdCredits` in `src/lib/quota.ts`, which
  every AI charge uses (bulk, signed covers, `/v1`). The request_ref proposal deliberately avoided that change.

**What it does to legitimate use.**
- **Bulk.** A running bulk job keeps model holds live almost without a pause for its whole run (up to 100 covers; the
  consumer runs up to 5 batches of 5 messages at once). Every tool-page request of that account would be refused for
  minutes.
- **Signed cover URLs.** They are made on their first view, which crawlers and visitors trigger, outside the owner's
  control. Each one would block the account's tool pages for its run.
- **`/v1`.** If the rule covered `/v1` too, it would break integrations that send parallel calls, which work today
  and which the API documentation does not forbid. If it covers only session requests, `/v1` itself is not hurt, but
  its holds still block the tool pages.
- **Two tabs of one person,** a cover in one and a QR code in the other, would be refused too.
- **"Model hold" only** leaves out requests that reuse a background (holds of kind `reuse`). Those buy a free preview
  (staging today) and also charge.
- To block only on tool-page holds, the holds must be tagged (as in A′). At that point the hold has turned into the run
  row of option C.

**What the refused page can do.** Nothing useful. A hold carries no ref, so the page cannot find or show the image
being made. It can only say "try again later" and unlock. A visitor who taps again after the first image is done gets
a second image, charged, which is what they were trying to avoid.

**Verdict.** It closes the money gap, but it costs too much legitimate use, and it touches the shared money code.

### 3.3 Other options considered and set aside

- **BroadcastChannel between tabs.** It only reaches tabs that are open. The document that sent the POST is gone, or
  frozen in the back-forward cache, when a new entry opens in the same tab, and other devices are never reached. It
  also moves the record outside history.state, against the spirit of the owner's rule.
- **Carrying the record in links** (a query or a hash). The home page and the dashboard do not know the record, so they
  cannot put it in their links to the tool.
- **A `beforeunload` prompt** while a paid POST is unanswered. iOS Safari ignores it, it covers no other tab, and it
  annoys. The finding's own suggestion already calls it a reduction only.
- **Dedupe by a fingerprint of the body.** A new entry starts from an empty form, so the second body usually differs.
  It also keeps a value derived from page text, which the request_ref proposal already rejected.
- **Queue the second request and run it after the first.** That still makes and charges the second image, which is the
  harm.

### 3.4 Option C (recommended): one tool-page request per account and tool, announced

This is B limited to tool-page requests and decided atomically before anything is spent, with A's early notice, and
with the ref the page needs to show the image. Sections 4 to 9 describe it.

### 3.5 Side by side

| | A | A′ | B (B2) | C |
|---|---|---|---|---|
| No second charge on every path (new entry, earlier entry, tab opened earlier, other device, back-forward cache) | No | No | Yes | Yes |
| The refused or newly opened page shows the first request's image | By time match, can be ambiguous | Yes, by ref | No | Yes, by ref |
| Effect on `/v1`, bulk, signed covers | The page locks during them | None | Tool pages refused during them | None |
| Two tabs, cover in one and QR in the other | Fine | Fine | Refused | Fine |
| Changes `src/lib/quota.ts` | No | No | Yes | No |
| Paid-path server change | No (a read in `/api/me`) | Yes (hold bucket) | Yes | Yes (a row before `paidCover`) |
| Migration | No | No | No | No |

## 4. The recommended design (option C)

### 4.1 The rule

For one account, at most one paid request **from a tool page** (`POST /api/ai/covers` or `POST /api/ai/qr` with the
session) runs per tool at a time, and no two such requests with the same `request_ref` run at the same time.

- A request that finds another one running is refused with 409 `request_in_progress`. Nothing is made, charged, checked
  or sent to the model. The answer names the running request.
- `/v1/ai/covers`, `/v1/ai/qr`, bulk items and signed cover URLs take no run row and are never refused by one.
- A cover and a QR code of the same account can run in parallel. The credit hold still decides whether both can be
  paid for.
- A session request without `request_ref` gets one made by the server: 32 hex characters, written into the row and into
  the image's meta. Only a page from before the current deploy, or a hand-made call, sends none. This way every running
  tool-page request has a ref that another page can look up.

### 4.2 The run row

- Bucket `ai-run:{account id}:{tool}:{ref}` in `tool_usage`. The count is a random token, and `expires_at` = request
  start + `AI.modelCreditHoldMs` (300 s), the same length as a model credit hold and as the page's own lookup window.
- `ai-run:` sorts outside every range the code sums: `ai-hold:{account}:…;`, `emailpaid:`, the PDF ranges and the
  open-field ranges. Account ids hold neither `:` nor `;`.
- It is taken in **one D1 batch** (one transaction), so the claim and the answer read one consistent state:

```sql
-- 1. the claim
INSERT INTO tool_usage (bucket, count, expires_at)
SELECT ?1, ?2, ?3
 WHERE NOT EXISTS (SELECT 1 FROM tool_usage WHERE bucket > ?4 AND bucket < ?5 AND expires_at > ?6)  -- this account and tool
   AND NOT EXISTS (SELECT 1 FROM tool_usage WHERE bucket = ?7 AND expires_at > ?6)                   -- this ref, other tool
ON CONFLICT (bucket) DO UPDATE SET count = excluded.count, expires_at = excluded.expires_at
 WHERE tool_usage.expires_at <= ?6;
-- 2. what is running now (this request's own row when 1 inserted, else the one that blocked it)
SELECT bucket, expires_at FROM tool_usage
 WHERE ((bucket > ?4 AND bucket < ?5) OR bucket = ?7) AND expires_at > ?6
 ORDER BY expires_at DESC LIMIT 1;
```

  Here ?4/?5 is `ai-run:{account}:{tool}:` / `ai-run:{account}:{tool};`, ?6 is now, and ?7 is the same ref under the
  other tool. The `INSERT … SELECT … WHERE … ON CONFLICT` shape is the one `CLAIM_PDF_LEDGER_SQL` already uses on D1.
  An expired row with the same bucket is taken over. A live one blocks.
- It is released in a `finally` by its own holder: `DELETE FROM tool_usage WHERE bucket = ?1 AND count = ?2`. This runs
  inside `untilSettled`, so a client that goes away still releases it. A failed release is logged, and the row expires
  by itself. The daily cleanup deletes expired `tool_usage` rows.

### 4.3 The order of a session request

1. Route: rate limit, read the body, `takeRequestRef` (a bad ref is a 400, as today).
2. `createCover`/`createQr` with `{ requestRef, toolPage: true }`. Inside `untilSettled`:
   1. Take the run row. If it is refused, answer 409 `request_in_progress` (4.4).
   2. Run today's `paidCover`/`paidQr`, unchanged: body checks, URL checks, hold, model, store, charge, release the
      hold.
   3. In the `finally`, release the run row.

The row is released only after the charge batch has committed or the work has ended without one. So by the time the
row is gone, a paid image is already listed. The original page gets its answer after the release, so the row is
already gone when that page clears its record.

The row is taken before the body checks on purpose. That covers the QR URL checks, the gap option A leaves open. One
consequence: a hand-made request with a bad body that arrives while another runs gets the 409, not the 400.

### 4.4 The 409 answer

```json
{ "error": { "code": "conflict",
  "message": "Your earlier cover request is still being made. Nothing was charged for this one. When it is finished, the cover is listed under Recent AI images in your dashboard.",
  "details": { "reason": "request_in_progress", "tool": "cover", "request_ref": "<the running request's ref>",
               "started_at": "<ISO>", "ends_at": "<ISO, started_at + 300 s>", "running_ms": 12345,
               "retry_after_seconds": 10 } } }
```

It has the header `Retry-After: 10` (`AI.busyRetryAfterSeconds`). It is 409 `conflict`, not 503 `ai_busy`, because the
page reads `ai_busy` as "nothing happened, try again" and unlocks. `conflict` is an existing code
(`src/lib/errors.ts`), so no new error code is needed. `running_ms` is measured on the server's clock, so the page needs
no clock agreement: it sets `at = Date.now() − running_ms`. The time the answer takes to arrive only makes the page's
window a little later, which is the safe direction.

### 4.5 `GET /api/me`

While AI is on, `/api/me` adds:

```json
"ai_running": [ { "tool": "cover", "request_ref": "…", "started_at": "…", "ends_at": "…", "running_ms": 8123 } ]
```

These are the account's live `ai-run:` rows, newest first, at most one per tool, and an empty list when there are none.
It costs one primary-key range read. If that read fails, the field is left out and `/api/me` still answers: the page
then behaves as it does today, and the 409 still protects the money. While AI is off, the field is not sent, and
`ai_read_only` stays as it is.

### 4.6 What the page does

- **It opens while a request of its tool runs.** This covers a new entry from a link, an earlier entry that is not
  restored from the back-forward cache, another tab opened afterwards, and another device. When the entry has no record
  of its own and `ai_running` names a request of this tool that this tab has not already cleared, the page writes
  `{ tool, ref, at }` into **this entry's** history.state. It then runs the existing `resumeLookup`: every paid control
  locked, "Looking for it…", the note "A cover you asked for earlier is still being made. Looking in your account for
  it." and the existing time sentence. `findMadeImage` looks by that ref on its existing schedule. The page then shows
  the image with the existing found line, or the existing "We could not tell" problem.
- **A tap gets the 409.** This covers a tab opened earlier, an entry restored from the back-forward cache, and the moment
  before the row existed. Nothing was made or charged for that tap. The page replaces its record with the one the
  server named, keeps the lock, and runs the same lookup with the note "A cover you asked for earlier is still being
  made, so nothing was made or charged just now. Looking in your account for that cover." When the 409 names the
  page's own ref (a resend by the network), this is simply the lookup of its own request.
- **Reload of an entry that took a record over.** The record is now in that entry, so the existing reload path goes on
  with the lookup.
- **The entry already has its own record:** today's path, unchanged. If the server names another request, the 409
  covers a later tap.
- **The cover's title is not known** for a record taken over. The image's alt is "Your cover", the words of the
  result's heading (the QR page already uses "Your QR code" for a found code). The meta tags leave out the
  `og:image:alt` line, since an empty alt text says nothing.
- **A 409 that names the other tool,** or a `conflict` with any other reason, is shown as a problem, as today. Only a
  broken client sends one ref to both routes.
- **A free preview kept for after the sign-in** is not removed when a lookup that took a record over finds an image.
  That image is not the one the preview was for.

The record keeps the approved shape `{ tool, ref, at, title? }`, here without a title. It lives only in history.state.

### 4.7 Why this is safe

- **Atomic.** D1 runs writes one at a time, and the claim is one statement inside one batch. Two live rows for one
  account and tool, or for one ref, cannot exist at the same moment.
- **Before anything is spent.** Only the holder of the row reaches `holdAiCredit` or the model. A refused request has
  spent nothing, not even the URL checks.
- **One residual risk, the same the credit hold already accepts.** A request that runs longer than its 5-minute row
  could overlap a second one. `src/config.ts` derives why it cannot: every model call times out at 30 s, waitUntil gets
  30 s more, plus a 2-minute margin.
- **A row left behind** happens when a Worker is killed mid-request, or when the release fails. For up to 5 minutes
  after that request's start, a page of that tool takes the record over and looks, and taps get the 409. The credit
  hold of such a request already keeps a credit for the same 5 minutes. No money is involved. Section 12 has an
  optional fix for a row whose image is already paid.
- **Reads go to the primary,** as they do today (read replication is not configured). If it is ever turned on, the
  `/api/me` read may lag. The claim is a write, so the money rule does not depend on that read.

### 4.8 What it does not do

- Once the first request has finished, its row is gone, so a new entry offers the paid button with no word about the
  image just made. A tap then makes a second image on purpose. That is outside CHARGING-1, which is about a request
  that is still running. A later option: `/api/me` could also list tool-page images paid in the last few minutes,
  which would need new words.
- The lookup itself is unchanged. It reads the 100 newest rows (`LOOKUP_LIMIT`), and it runs until 5 min 10 s after the
  request's start. Section 12 has an optional early stop.

## 5. Code changes, file by file

**`src/ai/service.ts`**
- `aiRunRange(userId, tool?)` returns `{ from: 'ai-run:{u}[:{tool}]:', to: 'ai-run:{u}[:{tool}];' }`. Also add
  `runBucket(userId, tool, ref)`.
- `CLAIM_RUN_SQL` and `LIVE_RUN_SQL` as in 4.2. `claimRun(db, userId, tool, ref, now)` returns `{ token }` or
  `{ running }` from one `db.batch`. `releaseRun(db, bucket, token)` deletes the row and logs on failure, like
  `releaseCoverClaim`.
- `interface RunningRequest { tool; request_ref; started_at; ends_at; running_ms }`. `runningAiRequests(db, userId,
  now)` reads `aiRunRange(userId)` with `expires_at > now`, at most 4 rows, and skips malformed buckets.
- `requestInProgressError(tool, running)` returns the 409 of 4.4.
- `oneRunPerTool(env, user, tool, ref, now, work)` does claim → `work()` → release in a `finally`.
- `PaidRequestOptions` gains `toolPage?: true`. In `createCover` and `createQr`, without `toolPage` the code is exactly
  as today. With it:

```ts
const ref = options.requestRef ?? toHex(crypto.getRandomValues(new Uint8Array(16)));
return untilSettled(background, oneRunPerTool(env, user, 'cover', ref, now, () => paidCover(env, background, user, body, now, { requestRef: ref })));
```

  `paidCover`, `paidQr`, `holdAiCredit` and `takeAiCredit` do not change.
- Doc comments: the file header's "Credits" paragraph (one tool-page request per tool) and `PaidRequestOptions`.

**`src/routes/ai.ts`**
- Both session routes pass `{ requestRef, toolPage: true }`. The `/v1` routes stay as they are.
- File header: the 409 `request_in_progress` of the session routes. Comment on `takeRequestRef`: a missing ref is now
  made by the server for the run row and the meta.

**`src/routes/dashboard.ts`** (`GET /api/me`)
- While AI is on: `ai_running: await runningAiRequests(...)`, inside a `try`. A failure leaves the field out and is
  logged. While AI is off, the response is unchanged.

**`src/config.ts`**
- No new number. The row's length reuses `AI.modelCreditHoldMs`, and its comment gains one sentence: "A tool page's
  run row (src/ai/service.ts claimRun) lasts the same." `Retry-After` reuses `AI.busyRetryAfterSeconds`.

**`site/public/assets/js/ai-tools.js`**
- `REQUEST_IN_PROGRESS = 'request_in_progress'`.
- `runningRecord(entry, tool, now)` returns `{ tool, ref, at: now − running_ms }` for an entry of this tool with a
  32-hex ref and a finite `running_ms` ≥ 0, else null.
- `refusedForRunning(answer, tool)` returns the `runningRecord` of a 409 `conflict` / `request_in_progress` answer's
  details, else null.
- `pendingPaid.adopt(me, tool)` takes the first `me.ai_running` entry of this tool that this tab has not cleared, sets
  it as this entry's record and returns it. Otherwise it returns null.
- Comments: the routes header (`ai_running`, the 409), and the "What it does not cover" paragraph of `pendingPaid`,
  rewritten to say what now covers those entries.

**`site/public/assets/js/ai-cover.js`**
- `EARLIER = { open: '…', refused: '…' }` (wording 3 and 4), and `lookingNote(until, why)` uses `EARLIER[why]` in place of
  `LOOKING.note` when it is given.
- `lookUp(pending, control, why)` and `resumeLookup(pending, why)` pass `why` through. When the record has no title, the
  alt is "Your cover" and `og:image:alt` is left out of the meta tags. The kept preview is removed only for the page's
  own record.
- In `makeCover`, right after `paidRequest`:

```js
const other = refusedForRunning(answer, 'cover');
if (other) {
  // Refused: a cover request of this account is running. Nothing was made or charged for this one; that request's cover is looked for.
  if (bought) tabMemory.set(STATE_KEY, { preview: bought });
  pendingPaid.set(other);
  await lookUp(other, control, 'refused');
  return;
}
```

- At the end of `start`: `const own = account ? pendingPaid.get('cover') : null;` then
  `const running = account && !own ? pendingPaid.adopt(me, 'cover') : null;`, and `resumeLookup(own)` or
  `resumeLookup(running, 'open')`.
- The worktree holds an uncommitted change by other work in progress (not in 4c7fc4f). It prints the form's button
  disabled and enables it only at the end of `start` (`else submit.disabled = false`), so the button cannot send the
  form natively before the script runs. If that change lands first, the takeover above goes before its `else`:
  `if (own) … else if (running) … else submit.disabled = false;`. The two fit together. With both in, a page that
  opens while a request runs never shows an enabled paid button, because the button stays disabled until `/api/me`
  has answered and the lock takes over from there.
- Note (2026-12-05): that change landed as `37d0722`: the button is printed disabled, and the end of `start` reads
  `if (pending) void resumeLookup(pending); else submit.disabled = false;`. Since `c3e42b4` that `pending` is
  `signedIn() ? pendingPaid.get('cover') : null`, where signed in includes "not known" (`accountUnknown`: `GET /api/me`
  gave no answer while the entry holds a record), and the page asks `GET /api/me` again (after 1 s and 3 s,
  `OPEN_RETRY_WAITS_MS`) before it takes the visitor to be signed out. `ai-qr.js` is the same.
- File header: the paragraph about other entries and tabs.

**`site/public/assets/js/ai-qr.js`**
- The same changes, with wording 5 and 6, and the same ordering against the uncommitted "button printed disabled"
  change. The found code already uses the alt "Your QR code" and no address.

**`README.md`**
- A dated entry for this change. Update the CHARGING-1 paragraph of the 2026-12-04 entry and the "A lost answer"
  paragraph. `GO-LIVE.md`: the rollback target (section 9).

**Not changed:** `src/lib/quota.ts`, `paidCover`, `paidQr`, the `/v1` routes, bulk, signed covers, CSS, `openapi.yaml`
(it documents neither the session routes nor `/api/me`), `site/content/docs/ai-images.md`, terms and privacy. The row
holds the account id, the page's random ref and a time, for at most 5 minutes, as a credit hold does.

## 6. Migration

None. `tool_usage` (bucket TEXT PRIMARY KEY, count, expires_at) exists since `0005_og_checks.sql` and already holds the
credit holds and cover claims.

## 7. New wording that needs the owner's approval (verbatim)

Server (the 409's `message`; new pages never show it, but pages from before this change, and hand-made calls, do):

1. Cover: "Your earlier cover request is still being made. Nothing was charged for this one. When it is finished, the
   cover is listed under Recent AI images in your dashboard."
2. QR: "Your earlier QR code request is still being made. Nothing was charged for this one. When it is finished, the
   QR code is listed under Recent AI images in your dashboard."

Page notes beside the locked button. While the time is ahead, each is followed by the existing sentence " It can still
be made until {time} (your time), and this page keeps looking until then."

3. Cover, the page opens while a request runs: "A cover you asked for earlier is still being made. Looking in your
   account for it."
4. Cover, after a tap the server refused: "A cover you asked for earlier is still being made, so nothing was made or
   charged just now. Looking in your account for that cover."
5. QR, opens: "A QR code you asked for earlier is still being made. Looking in your account for it."
6. QR, refused: "A QR code you asked for earlier is still being made, so nothing was made or charged just now. Looking
   in your account for that QR code."

Words reused unchanged: "Looking for it…", the status lines, the found line ("We looked in your account for the cover
of your last request: it was made and charged once (1 credit)."), "We could not tell whether your cover was made", the
"several" problem, and the alt "Your cover" (the heading's words). For the found line after a refused tap, the owner may
prefer: "We looked in your account for the cover you asked for earlier: it was made and charged once (1 credit)." (and
the same for the QR code). That would be a seventh sentence.

## 8. Tests

**Workers suite, new file `tests/ai-running-requests.test.ts`.** It uses the existing helpers in `tests/ai-helpers.ts`
(`postAccount`, `addTopup`, `gatedDb`, `failingDb`, `lostAnswerDb`, `mockOutbound`, the mock model's call counter) and
the hold and row counters of `ai-credit-hold.test.ts`.

*The rule*
1. Cover A is held in its hold batch (gated), with credits for 5. Cover B with another ref gets 409 `conflict`
   `request_in_progress`, with `Retry-After: 10`, `details.request_ref` = A's ref, `details.tool` 'cover', and
   `running_ms` ≥ 0. B makes no hold row, no model call and no charge. A ends at 200, charged once. Cover C afterwards
   gets 200.
2. QR: the same. B makes no resolver or Web Risk call (outbound counter), and B's bad URL is not checked.
3. A cover running does not block a QR code: both 200, two credits. A running QR code does not block a cover.
4. Two accounts are independent.
5. `/v1/ai/covers` and `/v1/ai/qr` while a session cover runs: 200, no run row. A bulk item and a signed cover view
   while a session cover runs: made and charged as today.
6. Eight parallel session covers with eight refs and credits for 8: exactly one 200 and seven 409s, each naming the
   winner's ref. One generation, one credit, and no run row or hold left.
7. The same ref sent to `/api/ai/qr` while it runs as a cover: 409, and no model or URL check.

*Every ending releases the row* (after each, no `ai-run:` row, and the next request gets 200)
8. Success, 402, `content_flagged`, `unclean_output`, a 400 body, 503 `credits_held`, 422 `url_refused` (QR), a failing
   take batch (`failingDb`, 500), a lost take answer (`lostAnswerDb`, 500 with the image charged), and a client that
   goes away (`untilSettled`).

*Rows left behind*
9. A live row put in directly (started 4 minutes ago): 409 with `running_ms` ≈ 240 000. An expired row: taken over,
   200.
10. The release fails (`failingDb` on the `DELETE … ai-run`): the next request gets 409 until the row expires, then
    200.

*Refs and listing*
11. A session request without `request_ref`: the row and `meta.request_ref` carry the same server-made 32-hex ref, a
    parallel request's 409 names it, and `GET /api/ai/assets` lists it.
12. `GET /api/me` lists the live row (`tool`, `request_ref`, `started_at`, `ends_at`, `running_ms`). It answers `[]`
    with none. It never lists expired rows or another account's rows. It leaves `ai_running` out while AI is off
    (`ai_read_only` as before). A failing read of the rows still gives 200 without the field.

*Nothing else moves*
13. A run row never counts as a hold: the hold sum and `creditsHeldError` ignore `ai-run:` rows. The email/chart
    charge record range and the PDF ranges do not contain one.
14. AI switched off: 503 `not_configured` before any row is written.
15. Config: the row lasts `AI.modelCreditHoldMs`, which is at least `AI.modelRequestMs`.

**Node suite, `tests/node/ai-paid-flow.test.ts`** (fake DOM; `open(tool, { me })` already takes the `/api/me` body)

16. Cover, production build: the page opens with `ai_running` naming cover ref R (running 20 s) and no record. The
    paid button is locked and says "Looking for it…", the note is wording 3 with the time, and history.state holds
    `{ tool: 'cover', ref: R, at }`. The lookup finds R's cover: the found line, the alt "Your cover", meta tags with no
    `og:image:alt`, the record cleared, and no POST.
17. QR: the same, with the code's own SVG link.
18. `ai_running` of the other tool only, of no tool, missing (an old server), or malformed (bad ref, negative or
    missing `running_ms`): the paid button is offered as today.
19. The entry has its own record and `ai_running` names another ref: the own record is looked up (today's path).
20. A ref this tab has cleared is not taken over.
21. A tap answered 409 `request_in_progress` naming R′: one POST, the record replaced by R′, the controls still locked,
    wording 4. Found: the found line. Not found by the end: the "could not tell" problem and the paid button back.
22. A 409 that names the page's own ref: the same lookup of its own request.
23. A 409 `conflict` with another reason, or naming the other tool: shown as a problem, the record cleared, unlocked.
24. The end time named by a record taken over is `paidRequestEnd(Date.now() − running_ms)`.
25. Reload of an entry that took a record over: the lookup goes on.
26. With free previews: a kept preview survives a found image of a request taken over.
27. Mutation checks: taking out the takeover at page open fails 16, taking out the 409 branch fails 21, and adopting a
    cleared ref fails 20.
28. `page-scripts-safari15.test.ts` already parses every page script, so the new code runs there with no lookbehind.

**Real server, before staging.** Run `npm run build:site` with production flags, then `wrangler dev` on a free port
(8790-8899). Use a **scratch copy** whose mock model waits 15 s, as the CHARGING-1 skeptic did, never in the repository.
Then, in Chromium (`require('playwright')`), with top-up 5:
- tab 1 taps "Make the cover"
- tab 2 opens from the dashboard's "Make a cover": it shows "Looking for it…" and then tab 1's cover
- tab 3, opened before the tap, taps: it gets the 409 and shows the same cover
- the balance ends at 4
- a `/v1/ai/covers` call meanwhile gives 200 (balance 3)

**Before deploy.** `npm run typecheck`, the full `npm test` on a clean checkout (about 8 minutes), `npm run smoke`.
Then the same three-tab check on staging, with a staging test account whose credits are granted in the staging
database. Never real money, never production.

## 9. Rollback plan

- **Target:** the production version live just before this change. That is the version of the current deploy (the
  821a2de round, whose id is known only once it goes out), not 9a11e570. Record it in `GO-LIVE.md` before deploying.
- **Command:** `NODE_USE_ENV_PROXY=1 WRANGLER_SEND_METRICS=false npx wrangler rollback <that version id> --env production
  -m "<why>"`. Then check with `npx wrangler deployments list --env production` and the usual live checks. The static
  site is part of the same Worker, so it rolls back with it.
- **Data written meanwhile:**
  - `ai-run:` rows, each expiring 5 minutes after its request started. The old code never reads them, and they lie
    outside every range it sums. The daily cleanup deletes them.
  - Images made by session requests that came without a ref carry a server-made `meta.request_ref`. The old code lists
    it as it lists any ref.
  - Nothing to undo. The schema is unchanged.
- **Old pages against the new server** (the current deploy's pages, still open in a tab): they ignore `ai_running`. On
  a 409 their `outcomeUnknown` says "known outcome". They clear the record, show "That did not work." with server
  wording 1 or 2, and unlock. A tap after the first request has finished makes a new image, as asked. No double charge
  is possible, because the server refuses it. Note (2026-12-05): `c3e42b4` changed `outcomeUnknown`: only an answer
  that carries one of our API's error codes (`API_ERROR_CODES`) is definite, and any other non-2xx answer goes to the
  lookup. `conflict` is one of ours, so this 409 is still a known outcome for those pages.
- **New pages against an old server** (after a rollback, until the tab reloads): no `ai_running` and no 409, so the
  page behaves exactly as today. CHARGING-1 is open again, and nothing worse happens. A record taken over before the
  rollback is still looked up by its ref, which the old server lists.
- **What a rollback brings back:** CHARGING-1 as it is today.

## 10. With the request_ref proposal: order, and can they ship as one?

They touch the same lines: the `createCover`/`createQr` wrapper, the 409 `request_in_progress`, and the page's branch
for it.

- **The run row covers that proposal's claim.** Its claim `ai-ref:{account}:{ref}` stops two requests with one ref from
  running at once. The run row refuses that too (the second `NOT EXISTS` covers the same ref under the other tool), and
  it also refuses two requests of one tool. In a combined change, the `ai-ref:` claim is dropped. Its steps 1 and 3
  (look for a paid image with the ref, before and under the claim, and answer `replayed`) run around `oneRunPerTool`
  unchanged: look, then claim, then look again, then work, then release.
- **One 409.** That proposal's `request_in_progress` and this one are the same answer. This one adds the running
  request's `request_ref`, `tool`, times and `running_ms`. Its message becomes server wordings 1 and 2, which fit both a
  network resend and another tab ("Your earlier cover request…"), so that proposal's own 409 sentence is no longer
  needed. Its `request_ref_used` answer stays.
- **One page branch.** That proposal's change to `outcomeUnknown` (409 `request_in_progress` returns true) is replaced
  by `refusedForRunning`. When the 409 names the page's own ref, it does the same thing. Its `replayed` branch stays.
- **Its section 8** (retry with the same ref) still works: a retry while the request runs gets the 409 and looks up its
  own ref.

**Can they ship as one change?** Yes, and I recommend it if the owner approves both: one review, one staging pass and
one rollback target, for about 1.5 times the work of either alone instead of twice. Each is still its own proposal,
and together they are one paid-path deploy after the current one.

**If the owner prefers two steps, ship this one first.** It closes a reproduced important finding. It also already
stops a resend from running alongside its original, so of the request_ref problem only the resend that arrives
after the original has finished is left for the second step. Shipping request_ref first also works: rows of either name
expire within 5 minutes, so nothing is left over between the deploys. But the claim code would then be written twice.

## 11. Risks, cost and effort

**Risks**
- **Two covers at once from two tabs, or from people sharing one login.** The second waits for the first (seconds
  usually, at most until the row expires). Covers in parallel stay possible through bulk and the API.
- **A row left behind** (a killed Worker or a failed release) locks that tool's paid button for up to 5 minutes after
  the request started. The page looks and then says "We could not tell". The credit hold already keeps a credit for the
  same time. No money is involved.
- **A request longer than its 5-minute row** could overlap a second one. This is the same assumption as the credit hold,
  and `src/config.ts` derives it.
- **A hand-made request with a bad body** gets the 409 instead of the 400 while another request runs.
- **The free preview button** is locked during a lookup of a request taken over, as it is during today's
  `resumeLookup` (staging only: production has no free previews).
- **D1 errors in the claim** give a 500 before anything is spent, the same class as a failed `holdAiCredit` today. The
  page then looks up its own ref and ends with "We could not tell".

**Cost.** Each session paid request adds one D1 batch (an insert plus a read) and one delete, and `/api/me` adds one
primary-key range read. All of it is a few milliseconds and stays well inside the D1 quotas. There is no model cost. It
saves the model calls of refused duplicates.

**Effort.**
- Server: about 120 lines (`service.ts`, `ai.ts`, `dashboard.ts`, a config comment).
- Page: about 80 lines.
- Tests: about 450 lines (Workers) and 300 lines (Node). README.
- About one working day to implement, half a day for an independent review and fixes, then the full suite, smoke, the
  real-server and staging checks, and the owner's approval of the six sentences.
- With the request_ref proposal in the same change: about two to two and a half days in total.

## 12. Optional parts (separable; each can be added or left out)

1. **Stop looking once the request has ended** (recommended). Without this, a page that took over a request that then
   failed (refused, timed out) keeps looking until 5 min 10 s after that request's start.
   - Server: `GET /api/ai/assets` adds `running` (the same list as `ai_running`). It reads that list **before** the
     listing in one `db.batch`: the row is released only after the charge, so "not running" plus "not listed" then
     really means the request ended without a paid image in the 100 newest rows.
   - Page: `findMadeImage` stops at a look that shows the ref not running and no match. It does this for a record taken
     over, and for the page's own record once a look has shown it running. A request that has not reached the server
     yet is never cut short.
   - It shows the existing "could not tell" problem, so no new words. About 40 lines plus about 150 lines of tests.
2. **Look again when the page comes back from the back-forward cache.** On `pageshow` with `persisted`, while signed in
   and not locked, read `/api/me` and take over a running request. This informs an earlier entry before its tap, not
   only after the 409. About 10 lines plus 2 tests.
3. **Take over a row whose request is already paid.** On a refusal, when the running ref already has a paid image of
   that tool, that request has passed its charge and is only releasing the row, so its row is taken over. This removes
   the 5-minute lock after a failed release. It is natural in a combined change, where the request_ref proposal's
   `paidImagesOfRef` exists. About 15 lines plus 2 tests.

## 13. What the owner is asked to decide

1. Option C, as recommended, over A, A′ or B.
2. The rule's reach: one tool-page request **per tool** (recommended) or per account for both tools.
3. The six sentences in section 7, and whether to reuse the found line or add the seventh.
4. One combined deploy with the request_ref proposal (recommended), or this change first.
5. Which optional parts of section 12 to include (part 1 recommended).
