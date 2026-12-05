# Proposal: one image per request reference on the paid cover and QR routes

Status: approved by the owner on 2026-12-05 as one paid-path change after the header-topup deploy, not part of it:
the one-use request reference of this proposal together with option C of the live-hold proposal
(2026-12-live-hold.md). Built on branch `next-change` (2026-12-05), not deployed: it goes to staging first and to
production only with Ahmad's explicit OK (GO-LIVE.md section 20). On 2026-12-05, in their review of the final report, the owner approved the
sentences (section 7 of 2026-12-live-hold.md, and the request_ref_used message here, section 2.2) and decided this
file's open choices: no migration, a 24-hour window, and a request reference on the bulk batch start too, as the
change's first item. They are recorded in 2026-12-live-hold.md, "Owner decisions of 2026-12-05", which take precedence
over this file where they differ. Still open: section 9 item 4 (planning the second step).

Scope: `POST /api/ai/covers` and `POST /api/ai/qr`, the session routes that the cover and QR tool pages use. The `/v1`
API routes, bulk covers and signed cover URLs are not affected.

## Summary

- **What changes:** a `request_ref` can pay for one image at most. If the same request arrives a second time, it gets
  the image the first one made, and nothing more is charged. If it arrives while the first is still running, it gets
  a clear refusal (409) and nothing is charged.
- **How:** a short-lived claim row in the existing `tool_usage` table (`ai-ref:{account}:{ref}`) stops two requests
  with the same reference from running at the same time. The `request_ref` the server already writes into the
  image's meta is the "done" record. A paid image carries its ref from the moment it is stored, and the batch that
  takes the credit also marks it paid.
- **No migration** and no change to the money code in `src/lib/quota.ts`. Rolling back means rolling back the code.
- **Page:** two small changes. A replayed answer is shown like an image found by the lookup, using the existing
  "made and charged once" line. A 409 "in progress" answer goes into the existing lookup, and the buttons stay
  locked.
- **Retrying a lost answer with the same ref** (question 7) becomes safe once this is in, and it is better than the
  lookup while the page is still open. I recommend shipping it one deploy later. After a reload, the page keeps the
  lookup.

## 1. What happens today

- `src/routes/ai.ts` `takeRequestRef` checks that `request_ref` is 32 lowercase hex characters, takes it out of the
  body and passes it on. `src/ai/service.ts` `paidCover` and `paidQr` copy it into the stored image's meta
  (`meta.request_ref`). `GET /api/ai/assets` lists it. Nothing reads it before the work starts.
- `paidCover` and `paidQr` validate the body, hold one credit (`holdAiCredit`, one `INSERT` into `tool_usage` that
  only succeeds while every live hold fits the account's credits), call the model, store the image under a random
  id and charge it (`chargeAiImage` → `chargeRender`). The charge batch takes the credit, deletes the hold and marks
  the image paid (`markAsset`), all in one transaction.
- So the same body delivered twice, for example by a network-level resend, makes two images and charges two
  credits, provided the account has two. With only one credit, the second gets `503 ai_busy credits_held` while the
  first runs. The page then shows "try again in a few seconds" and unlocks, and a new tap makes a second image once
  the first has finished.
- The page copes after the fact. `findMadeImage` treats two images with the same ref as "no match", so it never
  claims "charged once" for either (`site/public/assets/js/ai-tools.js`). Note (2026-12-05): at `8015283` two or more
  matches are not taken as no match: the page keeps looking to the end of its window and then shows what the last look
  saw, the "several" problem (`severalProblem` in `ai-cover.js` and `ai-qr.js`); it still says "charged once" of
  neither.

## 2. The behaviour

### 2.1 The rule

For one account, a `request_ref` pays for at most one image, cover or QR code, within `AI.requestRefKeepMs`
(proposed: 24 hours) of that image being made.

- A request whose reference already has a paid image gets that image back. Nothing is charged, no model is called
  and no URL is checked.
- A request whose reference is in use by a request still running is refused. Nothing is charged and no model is
  called.
- A request that ended without a paid image leaves its reference free: it was refused, flagged, timed out, answered
  402, or stored an image whose charge never completed. Nothing was charged for that reference, so the next request
  with it runs normally and is charged once if it makes an image.
- Requests without `request_ref` work exactly as they do today. That covers the `/v1` routes, which do not accept
  one.

### 2.2 The answers

| Case | Status | Body | What the page does |
|---|---|---|---|
| First request with this ref (or a ref whose earlier request made nothing) | 200, or the same errors as today | As today | As today |
| The ref already has a paid image of the same kind | **200** | The image, built from what is stored, plus `"replayed": true` (below) | Treats it like an image found by the lookup: clears the history record, shows the image with the existing line "We looked in your account for the cover (the QR code) of your last request: it was made and charged once (1 credit).", and updates the balance from `usage`. Makes no lookup request. |
| A request with this ref is still running | **409** `conflict`, `Retry-After: 10` | `details: { reason: "request_in_progress", retry_after_seconds: 10 }` | Treats the outcome as open (`outcomeUnknown` returns true): keeps every paid control locked, shows "Looking for it…" and runs the existing lookup until the request cannot be running any more. The history record stays. |
| The ref has a paid image of the other kind, or more than one paid image | **409** `conflict` | `details: { reason: "request_ref_used" }` | Clears the record and shows the existing "We could not tell whether your cover was made" problem at once, with the link to Recent AI images. Makes no lookup request. |

The replayed answer for a cover:

```json
{ "id": "…", "url": "https://…/i/ai/<id>.png", "width": 1200, "height": 630, "size": "cover",
  "background_id": "…", "credits_used": 1, "created_at": "<when the first request made it>",
  "usage": { "…": "the account's usage now" }, "replayed": true }
```

The replayed answer for a QR code has the same idea: `id`, `png_url`, `svg_url` (from the PNG's `qr_svg` row),
`width`, `height`, `verified: true`, `attempt` (from meta), `background_id`, `credits_used`, `created_at`, `usage`
and `replayed: true`.

Fields that come from the request's own text are left out on purpose: `meta_tags` for a cover, `encoded_url` for a QR
code. The meta never stores page text or the URL, so the server cannot say what the first request drew. The page
already handles an image without these fields: it is the "found" path, which builds the meta tags from the title in
its record and words the QR line without the URL.

The 409 messages, which the page does not show but an old cached copy of the page would:

- `request_in_progress`: "Your earlier request with this reference is still running. Nothing more is charged for
  it. When it is finished, its image is listed under Recent AI images in your dashboard."
- `request_ref_used`: "This request reference was already used for another image. Nothing was charged. See Recent
  AI images in your dashboard."

Both are new server sentences, so they need the owner's approval like other wording. The pages get no new wording:
they reuse the "found" line and the "could not tell" problem.

**Why 409 `conflict` and not 503 `ai_busy`:** the page reads `ai_busy` as "nothing happened, try again" and unlocks.
That is exactly what must not happen while the first request may still charge. 409 is also the usual answer for an
idempotency key that is still in use. `conflict` is an existing error code (`src/lib/errors.ts`), so no new code is
needed.

### 2.3 Edge cases, decided

- **Same ref, different body** (only a broken or hostile client would send this; the page makes a new ref for every
  tap): the ref decides, and the answer is the image already paid for. Nothing is charged. Storing a fingerprint of
  the body to detect this is possible, but it puts a value derived from page text into the meta. I do not recommend
  it.
- **The image was deleted by its owner and then a replay arrives:** nothing is found, so a new image is made and
  charged once. Deleting the image erases the record.
- **Another account with the same ref:** each account has its own references, so its own request runs normally.
- **The ref arrives again after more than 24 hours:** it is treated as new. This is the price of keeping the lookup
  cheap. Section 3.4 has the migration alternative with no time window.
- **AI switched off:** the kill switch still answers 503 before anything is read.

## 3. Where the ref is kept, and why this is safe

### 3.1 Recommended design (no migration)

**Running:** a claim row in `tool_usage`, the table the code already uses for credit holds (`ai-hold:…`), the claim
on a fixed cover id (`ai-making:…`) and charge records:

- bucket `ai-ref:{account id}:{ref}`, count = a random token, expires_at = now + `AI.modelCreditHoldMs` (5 minutes),
  the same length as the credit hold of a request that calls the model
- taken with one statement, the same SQL as `claimCover` (`CLAIM_COVER_SQL`). It inserts the row, or takes over a
  row that has already expired, and otherwise changes nothing:

```sql
INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, ?2, ?3)
ON CONFLICT (bucket) DO UPDATE SET count = excluded.count, expires_at = excluded.expires_at
WHERE tool_usage.expires_at <= ?4
```

- released in a `finally` with `DELETE FROM tool_usage WHERE bucket = ?1 AND count = ?2`, only by its own holder.
  This runs inside `untilSettled`, so a client that goes away still releases it. If the release fails, the row
  expires by itself, and the daily cleanup deletes expired `tool_usage` rows.

**Done:** the paid image itself. `meta.request_ref` is written when the image is stored, as it is today, and the
charge batch marks the image paid (`charged_to`) in the same transaction that takes the credit. So "this ref has a
paid image" becomes true at exactly the moment the credit is taken. There is no window in which the credit is taken
but the ref does not yet point to a paid image.

**The look** (new `paidImagesOfRef` in `src/ai/storage.ts`):

```sql
SELECT a.* FROM ai_assets a
 WHERE a.owner_id = ?1 AND a.created_at >= ?3 AND a.kind IN ('cover', 'qr')
   AND (a.expires_at IS NULL OR a.expires_at > ?2)
   AND CASE WHEN json_valid(a.meta) THEN json_extract(a.meta, '$.request_ref') END = ?4
   AND <servedSql('a', '?2')>          -- paid, by the same rule that serves and lists images
 ORDER BY a.created_at, a.id LIMIT 2
```

Here ?3 is now − `AI.requestRefKeepMs`. The existing index `idx_ai_assets_owner (owner_id, created_at)` limits the
read to the account's rows from the last 24 hours, which is a few hundred rows even for a heavy account.

**The order of a request with a ref:**

1. Look. If a paid image is found, answer it (or answer 409 `request_ref_used` as in section 2.2).
2. Claim. If another live claim exists, answer 409 `request_in_progress`.
3. Look again while holding the claim. A request that finished between steps 1 and 2 is answered here (the same
   pattern as `presetCover`).
4. Run today's `paidCover` or `paidQr` unchanged: validate, hold the credit, call the model, store, charge, release
   the hold.
5. Release the claim.

Validation and, for QR, the URL checks stay inside `paidCover` and `paidQr`, so they run under the claim. A replay
is answered before any of them, so it never repeats the outside resolver and Web Risk lookups. It also cannot be
refused because a URL was blocklisted after its image was made and charged.

### 3.2 Why this gives at most one paid image per ref

- D1 runs writes one at a time. The claim is one statement, so at most one live claim exists for a bucket at any
  moment.
- Only the holder of the live claim runs step 4. It releases the claim only after step 4 has ended: the charge has
  committed, failed, or been given up.
- A later holder runs step 4 only if step 3 found no paid image, which means every earlier request with the ref
  ended without one. So only one paid image can come out.
- The one remaining gap: a request that runs longer than its claim (5 minutes) could overlap a second one. The
  credit hold already relies on the same assumption, which `src/config.ts` derives: every model call times out at
  30 s, waitUntil gets 30 s more, plus a 2-minute margin.
- The design assumes D1 reads go to the primary, as they do today: read replication is not configured. If it is
  ever turned on, the look must use a session that reads the primary first.

### 3.3 Atomicity with the credit hold

The claim and the credit hold are two separate statements, in a fixed order: claim, then hold; release the hold,
then the claim. That is enough, for three reasons:

- Only the claim holder ever reaches `holdAiCredit` for that ref, so two requests with one ref can never both hold
  a credit or both call the model.
- If a Worker stops between the claim and the hold, the claim is left without a hold. The ref then answers 409 for
  up to 5 minutes. No money is involved.
- The hold logic and `src/lib/quota.ts` stay exactly as they are.

Putting the claim and the hold in one D1 batch is possible: insert the claim, insert the hold only if the claim row
is ours, and delete the claim if the hold did not go in. But it would mean changing `holdCredits` in
`src/lib/quota.ts`, which every AI charge uses, and it gains nothing for money. I do not recommend it.

### 3.4 Migration: not needed

The recommended design needs **no migration**. It uses the existing `tool_usage` table and the existing `meta`
column.

If the owner wants a database-level guarantee with no 24-hour window, the alternative is the migration below. It
also makes the look a single index lookup. I do not recommend it for this change: it adds a production migration
step, and the claim already prevents the second image.

```sql
-- src/db/migrations/0010_ai_request_ref.sql (alternative only, not part of the recommended change)
ALTER TABLE ai_assets ADD COLUMN request_ref TEXT;
CREATE UNIQUE INDEX idx_ai_assets_request_ref ON ai_assets (owner_id, request_ref) WHERE request_ref IS NOT NULL;
```

- `storeAsset` would also write the column. A second image stored with the same ref would then fail its insert: one
  model call wasted, never a second charge. Existing rows are not backfilled. A backfill could fail the index on
  images that the network already delivered twice.
- **Applying it needs the owner's approval**, and it is run as its own step
  (`npx wrangler d1 migrations apply DB --env production --remote`). This proposal applies nothing.
- The old Worker keeps working with it: `INSERT` statements name their columns, so the new column stays NULL, and
  `SELECT *` only returns one extra column. On a code rollback the column and index stay where they are. Dropping
  them (`DROP INDEX`, then `ALTER TABLE ai_assets DROP COLUMN request_ref`) would need approval again.

## 4. Code changes, file by file

**`src/config.ts`** (limits are defined here and nowhere else)
- Add `requestRefKeepMs: DAY_MS` to `AI`, with a comment: how long a paid image answers repeats of its reference.
- The claim's length reuses `AI.modelCreditHoldMs`. Its comment gains one sentence saying the reference claim lasts
  the same.

**`src/ai/storage.ts`**
- Add `paidImagesOfRef(db, ownerId, ref, now): Promise<AiAssetRow[]>`, the query in section 3.1. It reuses
  `metaField` and `servedSql`.
- Add a line to the header comment.

**`src/ai/service.ts`**
- `const refBucket = (userId, ref) => \`ai-ref:${userId}:${ref}\``. It sorts outside `aiHoldRange`, so it never counts
  as a hold.
- `claimRequestRef(db, userId, ref, now)` and `releaseRequestRef(db, userId, ref, token)`, built like `claimCover`
  and `releaseCoverClaim`, reusing `CLAIM_COVER_SQL`.
- `requestInProgressError()` (409 `conflict`, `Retry-After`, details `request_in_progress`) and
  `requestRefUsedError()` (409 `conflict`, details `request_ref_used`).
- `replayedCover(env, row, usage)` and `replayedQr(env, row, usage)`, which build the bodies in section 2.2. The QR
  version reads its `qr_svg` child row.
- `answerUsedRef(env, user, tool, ref, now)`: the look. It returns a replay body, throws `request_ref_used`, or
  returns null.
- `onePaidImagePerRef(env, user, tool, ref, now, make)`: steps 1 to 5 of section 3.1. Without a ref it simply runs
  `make()`. It calls `assertAiTables` before the look.
- `createCover` and `createQr` become
  `untilSettled(background, onePaidImagePerRef(env, user, 'cover', options.requestRef, now, () => paidCover(...)))`,
  and the same for `'qr'`. `paidCover` and `paidQr` themselves do not change.
- Doc comments: `PaidRequestOptions` (the ref is now single-use) and the "Credits" paragraph of the file header.

**`src/routes/ai.ts`**
- No logic change. Update the comment on `takeRequestRef`, and add the 409 answers and `replayed` to the file
  header.

**`site/public/assets/js/ai-tools.js`**
- `outcomeUnknown`: a 409 whose `details.reason` is `request_in_progress` returns true. Every other `conflict` stays a
  known outcome.
- Note (2026-12-05): `c3e42b4` changed `outcomeUnknown`: only an answer that carries one of our API's error codes
  (`API_ERROR_CODES`) is definite, and any other non-2xx answer (a proxy's 408, a page of Cloudflare's edge) goes to the
  lookup. `conflict` is one of ours, so a 409 `conflict` is still definite today: this change, or its replacement in
  the combined change (`refusedForRunning`, 2026-12-live-hold.md section 10), is still needed, and an old page that
  meets the 409 still shows the server's message (section 6).
- Export `REQUEST_IN_PROGRESS` and `REQUEST_REF_USED`.
- Comments: the routes header (409, `replayed`), and `findMadeImage` (two matches can now only come from images made
  before this change; the rule stays).

**`site/public/assets/js/ai-cover.js`** (`makeCover`, after the `outcomeUnknown` branch)
- `answer.ok && answer.body.replayed === true`: clear the record, refresh the account from `usage`, build the cover's
  meta tags from `body.title` with the existing `coverMetaTags`, and call `showFinal(cover, title,
  foundNote(credits_used))`.
- 409 `request_ref_used`: clear the record and throw `lostProblem(cost, earlier)`.

**`site/public/assets/js/ai-qr.js`** (`makeCode`)
- The same two branches, with `showCode({ png_url, svg_url, width, height, credits_used }, foundNote(…))`.

**`README.md`**
- Update the "A lost answer" paragraph: the server now refuses a second image for a ref, and the "network resend
  makes two images" sentence is no longer true. Add a dated entry for this change.

No CSS, no new dependency, no page wording, no privacy or terms change. The ref is the same random value that is
stored today, and the claim row holds the account id and the ref for at most 5 minutes.

## 5. Tests

**Workers suite, new file `tests/ai-request-ref.test.ts`.** It uses the existing helpers: `postAccount`,
`createUser`, `sessionCookieFor`, `addTopup`, `gatedDb`, `lostAnswerDb`, `failingDb`, `mockAi.generateCalls`, and the
hold and row counters from `ai-credit-hold.test.ts`.

*Repeats*
1. Cover, the same body and ref twice: the second answer is 200 with `replayed: true`, the same id and url,
   `credits_used` 1 and the first request's `created_at`. One generation, one check, one cover row, one top-up
   credit taken, no `ai-ref:` row left.
2. QR, the same: the same `svg_url`, one `qr` row and one `qr_svg` row. The resolver and Web Risk are called once
   (outbound counter).
3. A reused background (no model call), and a Starter account (allowance `used` stays 1 after the replay).

*In progress and concurrency*
4. A second POST while the first is held inside its model call (gated): 409 `conflict` `request_in_progress` with
   `Retry-After: 10`. The second request makes no hold (still exactly one hold row), no model call and no charge.
   After the first ends, a third POST gets 200 `replayed`.
5. Eight parallel POSTs with the same ref, and credits for eight: exactly one fresh 200, the rest 409
   `request_in_progress` or 200 `replayed`. One generation, one credit, one image, and no claim or hold left.
6. Eight parallel POSTs with eight different refs: eight images. This guards against a claim that is too wide.
7. A request that finishes between the look and the claim: the second request's own bindings gate its claim
   statement until the first has ended. The look under the claim then finds the image: 200 `replayed`, no model
   call.

*A request that made nothing frees its ref*
8. First answer `content_flagged`: no charge and no claim left. The same ref again makes the image and charges once.
9. First answer 402: after a top-up, the same ref makes the image and charges once.
10. A 400 for a bad body that carries a ref: the ref stays free.

*Stopped requests and D1 errors*
11. A live `ai-ref:` row left by a stopped request: 409 until it expires. After that, the request takes the claim
    over and makes the image once.
12. A stored cover with the ref that was never charged (no paid ledger row): it is not replayed, a new image is
    made and charged once, and the unpaid one stays unlisted.
13. The take batch commits but its answer is lost (`lostAnswerDb`): the first request answers 500 `internal_error`.
    The same ref then gets 200 `replayed` with that image. One credit in total.
14. Releasing the claim fails (`failingDb` on its DELETE): replays are still answered, because the look comes before
    the claim. A failed request's ref answers 409 until the row expires.

*Rules*
15. A ref used for a cover, then sent to `/api/ai/qr`: 409 `request_ref_used`, with no model call, no URL check and
    no charge.
16. Two paid images with the ref, inserted directly as images from before the change would be: 409
    `request_ref_used`.
17. A paid image with the ref older than `AI.requestRefKeepMs`: a new image is made.
18. Account B sending account A's ref makes B's own image, and A's image is never returned.
19. No `request_ref`: two POSTs make two images, as today. `/v1/ai/covers` and `/v1/ai/qr` still refuse
    `request_ref`.
20. The claim is not a credit hold: `creditsHeldError` and the hold sum never count an `ai-ref:` row.
21. AI switched off: 503 `not_configured`, with no D1 read.
22. Config: the claim lasts `AI.modelCreditHoldMs`, which is at least `AI.modelRequestMs`.

**Node suite, `tests/node/ai-paid-flow.test.ts`** (fake DOM)

23. Cover: the POST answers 409 `request_in_progress`. The controls stay locked, "Looking for it…" shows, the
    lookup finds the cover and shows the "found" line. One POST, and the record is cleared afterwards.
24. QR: the same.
25. Cover: the POST answers 200 `replayed`. The cover shows with the "found" line, the record is cleared, there is no
    `GET /api/ai/assets`, and the balance comes from `usage`.
26. QR: `replayed`, with its SVG link.
27. 409 `request_ref_used`: the "could not tell" problem at once, no lookup, the record cleared, and the paid button
    back.
28. `outcomeUnknown` unit cases: 409 `request_in_progress` returns true; any other `conflict` returns false.
29. Mutation checks: reverting the `outcomeUnknown` change fails test 23, and treating `replayed` as a fresh answer
    fails test 25.

**Before deploy:** `npm run typecheck`, then `npm test` (full, about 8 minutes, on a clean checkout), then
`npm run smoke`. Then a staging check with a staging test account whose credits are granted in the staging
database, never with real money and never on production:

- two POSTs with the same body and ref: the second is `replayed`, and the balance goes down by one
- two parallel POSTs: one is 409 or `replayed`, and one image appears in Recent AI images
- the cover and QR pages in Chromium with a 409 answer forced: the controls stay locked

## 6. Rollback plan

- **Target:** the production version that is live just before this change. That will be the version of the current
  deploy (the deploy of this round's final commit, whose id is known only after it goes out), not 9a11e570. Record it in GO-LIVE before
  deploying.
- **Command:**
  `NODE_USE_ENV_PROXY=1 WRANGLER_SEND_METRICS=false npx wrangler rollback <that version id> --env production -m "<why>"`,
  then check with `npx wrangler deployments list --env production` and the usual live checks. A rollback restores the
  Worker and the static site together, because they are one Worker. The cron trigger (`17 * * * *`, hourly; the daily
  cleanup runs on the 03:17 UTC run) is part of `wrangler.toml` and is not changed by this change.
- **Data written meanwhile:** `ai-ref:` rows in `tool_usage`, each of which expires 5 minutes after its request
  started. The daily cleanup deletes expired rows. The old code never reads them, and they sort outside every range
  the old code sums (holds, charge records, PDF guards). Images keep `meta.request_ref` exactly as today. There is
  nothing to undo or clean up.
- **Schema:** unchanged, so the old Worker works as it does now.
- **Open tabs:** a page loaded before the rollback only adds handling for answers the old server never sends, so it
  behaves like today's page. The old page with the new server only meets the 409 when the network resends its
  request. It would then show the server's message, which is written to be safe ("Nothing more is charged… listed
  under Recent AI images").
- **What a rollback brings back:** the double charge on a network resend, exactly as it is today.
- **With the optional migration only:** the code rollback is the same, and the column and index stay. See section 3.4.

## 7. Risks, cost and effort

**Risks**
- **A request running longer than its 5-minute claim** could overlap a repeat and make a second image. This is the
  same assumption the credit hold already makes, and it is derived in `src/config.ts`. The residual risk is
  unchanged.
- **A claim left behind** (a Worker stopped, or a failed release) makes a repeat of that ref answer 409 for up to 5
  minutes. The page then runs the lookup it runs today. No money is involved.
- **The 24-hour window:** a ref reused after a day makes a new image. Only a broken or hostile client reuses refs,
  and with a session it could simply send a new ref anyway.
- **Same ref, different body:** the answer is the earlier image, and nothing is charged.
- **The look adds D1 work to every paid request that carries a ref:** two reads (before and under the claim) and two
  writes (claim and release), about 10 to 40 ms. The index bounds the read.
- **Concurrency tests** depend on the `gatedDb` helpers. These are already used in `ai-credit-hold.test.ts`.

**Cost:** D1 rows read and written stay well inside the included quotas, so the effect is negligible. There is no
model cost. The change saves the model calls of resent requests.

**Effort:** server code about 150 lines; page about 40 lines; tests about 500 lines (Workers) and 200 lines (Node);
README. Roughly one working day to implement, half a day for an independent review and fixes, then the full suite,
smoke, staging, and the owner's approval of the two server sentences.

## 8. Question 7: retry a lost answer with the same ref instead of looking it up?

**Could it?** Yes. Once the server enforces single use, sending the same body and ref again is safe:

- if the first request made an image, the retry gets it (`replayed`) and nothing more is charged
- if the first is still running, the retry gets 409 and waits
- if the first made nothing, the retry makes the image and charges once

That is one charge per tap however many retries there are.

**Is it better?** Yes, while the page is still open and has the body in memory:

- **The server answers with authority.** The lookup reads only the account's 100 newest images (`LOOKUP_LIMIT`, raised from 20 in this round). A
  bulk job or another tab making images at the same time can push this request's image out of those 100, and the
  page then says "We could not tell". A retry has no such blind spot.
- **It is faster and more certain when the first request never arrived or made nothing.** The retry simply makes the
  image instead of waiting 5 minutes and then saying "We could not tell".
- **"Two matches" stops mattering** for new images.

It also costs something:

- **A retry that runs fresh charges without a second tap.** That matches what the customer asked for (one image,
  one charge), but the line under the image must say "made and charged once", which the existing "found" line does.
- **Each retry passes the per-account rate limit** (120 a minute; the lookup pace is far below that). For QR, a
  fresh retry runs the URL checks again. A replay or a 409 does not. Note (2026-12-05): the 120 a minute is `RL_KEY`,
  which the paid POST takes per account; the lookup's own requests (`GET /api/ai/assets`) count against `RL_AI_LIST`
  instead, 30 a minute per account.
- **After a reload the page no longer has the body.** Retrying would mean keeping the whole body in the tab's history
  record: description, site name, logo and background ids, and the link for QR. That goes beyond the record the
  owner approved (`{ tool, ref, at, title }`). So after a reload the page should keep the lookup.
- **Its safety rests entirely on the server rule.** A page that retries, running against a Worker rolled back to
  before this change, would double-charge. That is why I recommend shipping the retry one deploy after the server
  rule, once the rule has been live and its rollback target has moved past it.

**Recommendation:** first this change (server rule plus the page handling its two answers). Then, as a second step,
a retry with the same ref for in-page lost answers, keeping the lookup after reloads.

A lighter option for the lookup itself: let `GET /api/ai/assets` take `?request_ref=` and answer by
`paidImagesOfRef`. That removes the 100-image blind spot after reloads too, without keeping any body in the tab.

## 9. What the owner is asked to decide

1. The design: no migration (recommended), or the migration in section 3.4.
2. The 24-hour window (`AI.requestRefKeepMs`).
3. The two server messages in section 2.2.
4. Whether to plan the second step (in-page retry with the same ref, and optionally `?request_ref=` on the
   listing) for the deploy after this one.
