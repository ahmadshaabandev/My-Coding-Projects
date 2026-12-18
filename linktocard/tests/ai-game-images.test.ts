// Game images (round 1 of 2026-12-10, owner-approved: a Roblox game icon and thumbnail maker and Fortnite island
// thumbnails on the cover's pipeline; "Credits as you proposed: icon 1, 1080p 2"; "Original art only, block brand and
// character names"). POST /api/ai/game-images with the session (src/ai/service.ts createGameImage) runs on the cover's
// paid path: the one-use request_ref, the live hold with the size as its tool (src/ai/runs.ts), the credit hold of the
// size's credits, the model, the cover's renderer, the store with its display copy and one charge of exactly the size's
// credits, taken as one block from the allowance or from one top-up (src/lib/quota.ts takeSqlFor).
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockAi } from '../src/ai/mock';
import { blockedNameIn } from '../src/ai/names';
import { holdAiCredit } from '../src/ai/service';
import { AI, AI_GAME_SIZES } from '../src/config';
import { all, first } from '../src/db/client';
import type { Env } from '../src/types';
import { addTopup, mockOutbound, pathOf, postAccount, resetAi } from './ai-helpers';
import { type Json } from './ai-bulk-helpers';
import { COVER_IN_PROGRESS, REF_USED, assetCount, gate, holdRows, isHoldBatch, isRunClaim, newRef, openGates, runRows } from './ai-run-helpers';
import { ORIGIN, bytesOf, call, createUser, errorOf, isPng, pngDimensions, renderCount, sessionCookieFor, setUsed, usageOf, userRow } from './app-helpers';

beforeEach(() => {
  resetAi();
  mockOutbound();
});
afterEach(() => {
  openGates();
  vi.restoreAllMocks();
});

const ICON_IN_PROGRESS = 'Your earlier icon request may still be in progress. Nothing was charged for this one. If the icon is made, it is listed under Recent AI images in your dashboard.';
const THUMBNAIL_IN_PROGRESS =
  'Your earlier thumbnail request may still be in progress. Nothing was charged for this one. If the thumbnail is made, it is listed under Recent AI images in your dashboard.';

const withDb = (db: D1Database, bindings: Env = env): Env => ({ ...bindings, DB: db });

/** The body a game page sends (no style or motif: a game image has its own prompt, AI.gamePrompt). */
const game = (size: 'icon' | 'thumbnail', ref: string | null, extra: Json = {}): Json => ({
  game: 'roblox',
  size,
  ...extra,
  ...(ref ? { request_ref: ref } : {}),
});

function postGame(cookie: string, body: unknown, bindings: Env = env): Promise<Response> {
  return call('/api/ai/game-images', { method: 'POST', headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(body) }, bindings);
}

async function account(plan: 'free' | 'starter' | 'pro', topup = 0): Promise<{ id: string; cookie: string }> {
  const user = await createUser(plan);
  if (topup > 0) await addTopup(user.id, topup);
  return { id: user.id, cookie: await sessionCookieFor(user.id) };
}

/** The top-up take batch of a 2-credit block (src/lib/quota.ts takeSqlFor(2)): the hold is still live when it runs. */
const isBlockTopupTake = (sql: string): boolean => sql.includes('SET remaining = remaining - 2');

/** Holds of the account with their counts (the credits each holds). */
const holdCounts = (userId: string): Promise<{ count: number }[]> =>
  all(env.DB, 'SELECT count FROM tool_usage WHERE bucket > ?1 AND bucket < ?2', `ai-hold:${userId}:`, `ai-hold:${userId};`);

describe('the sizes and their credits come from AI_GAME_SIZES in src/config.ts', () => {
  it('icon 512 x 512 at 1 credit, thumbnail 1920 x 1080 at 2 credits, each asked of the model in multiples of 16', () => {
    expect(AI_GAME_SIZES.icon).toMatchObject({ width: 512, height: 512, credits: 1 });
    expect(AI_GAME_SIZES.thumbnail).toMatchObject({ width: 1920, height: 1080, credits: 2 });
    for (const size of Object.values(AI_GAME_SIZES)) {
      expect(size.generate.width % 16, 'width').toBe(0);
      expect(size.generate.height % 16, 'height').toBe(0);
      expect(size.generate.width).toBeGreaterThanOrEqual(size.width);
      expect(size.generate.height).toBeGreaterThanOrEqual(size.height);
    }
  });

  it('GET /api/config names them for the pages', async () => {
    const config = (await (await call('/api/config')).json()) as Json;
    expect(config.ai.game_sizes).toEqual([
      { id: 'icon', width: 512, height: 512, credits: 1 },
      { id: 'thumbnail', width: 1920, height: 1080, credits: 2 },
    ]);
    expect(config.ai.games).toEqual({ roblox: ['icon', 'thumbnail'], fortnite: ['thumbnail'] });
  });
});

describe('a game image is made and charged exactly its size\'s credits, once', () => {
  it('icon: 1 credit from the allowance, a 512 x 512 PNG listed as a paid cover with tool "icon"', async () => {
    const user = await account('starter');
    const ref = newRef();
    const response = await postGame(user.cookie, game('icon', ref, { title: 'Obby of the Lost Lanterns' }));
    expect(response.status).toBe(200);
    const body = (await response.json()) as Json;
    expect(body).toMatchObject({ width: 512, height: 512, game: 'roblox', size: 'icon', credits_used: 1 });
    expect(body.preview_url).toMatch(/-display\.jpg$/);
    expect((await usageOf(user.id)).used).toBe(1);
    expect(await renderCount(user.id)).toBe(1);
    const png = await bytesOf(await call(pathOf(body.url)));
    expect(isPng(png)).toBe(true);
    expect(pngDimensions(png)).toEqual({ width: 512, height: 512 });
    const listed = (await (await call('/api/ai/assets', { headers: { cookie: user.cookie } })).json()) as Json;
    expect(listed.assets[0]).toMatchObject({ id: body.id, kind: 'cover', tool: 'icon', request_ref: ref, credits_used: 1, charged_to: 'plan' });
    expect(mockAi.generateCalls).toBe(1);
    expect(await holdRows(user.id)).toEqual([]);
    expect(await runRows(user.id)).toEqual([]);
  });

  it('thumbnail: 2 credits from the allowance in one take, a 1920 x 1080 PNG, one ledger row', async () => {
    const user = await account('starter');
    const response = await postGame(user.cookie, game('thumbnail', newRef()));
    expect(response.status).toBe(200);
    const body = (await response.json()) as Json;
    expect(body).toMatchObject({ width: 1920, height: 1080, size: 'thumbnail', credits_used: 2 });
    expect((await usageOf(user.id)).used).toBe(2);
    expect(await renderCount(user.id)).toBe(1);
    const row = await first<{ credits_used: number; charged_to: string; meta: string }>(env.DB, 'SELECT credits_used, charged_to, meta FROM ai_assets WHERE id = ?1', body.id);
    expect(row).toMatchObject({ credits_used: 2, charged_to: 'plan' });
    expect(JSON.parse(row!.meta)).toMatchObject({ tool: 'thumbnail', size: 'thumbnail', game: 'roblox', titled: false });
    expect(pngDimensions(await bytesOf(await call(pathOf(body.url))))).toEqual({ width: 1920, height: 1080 });
    // Without a title the picture is the whole image: the full composition, asked at 1920 x 1088, of the fallback scene.
    expect(mockAi.prompts[0]).toContain(AI.gamePrompt.full);
    expect(mockAi.prompts[0]).toContain(`Video game scene: ${AI.gamePrompt.fallbackScene}.`);
    expect(JSON.parse((await first<{ meta: string }>(env.DB, "SELECT meta FROM ai_assets WHERE kind = 'background' AND owner_id = ?1", user.id))!.meta)).toMatchObject({ tool: 'thumbnail', scenes: [] });
  });

  it('thumbnail on the Free plan: 2 top-up images, from one top-up', async () => {
    const user = await account('free', 5);
    expect((await postGame(user.cookie, game('thumbnail', newRef()))).status).toBe(200);
    const usage = await usageOf(user.id);
    expect(usage.topup_remaining).toBe(3);
    expect(usage.used).toBe(0);
  });

  it('a Fortnite thumbnail: the size may be left out, and an icon is refused before anything runs', async () => {
    const user = await account('pro');
    const made = await postGame(user.cookie, { game: 'fortnite', title: 'Sky Arena', request_ref: newRef() });
    expect(made.status).toBe(200);
    expect(await made.json()).toMatchObject({ game: 'fortnite', size: 'thumbnail', credits_used: 2, width: 1920, height: 1080 });
    const icon = await postGame(user.cookie, { game: 'fortnite', size: 'icon', request_ref: newRef() });
    expect(icon.status).toBe(400);
    expect((await errorOf(icon)).details).toMatchObject({ field: 'size' });
    expect(mockAi.generateCalls).toBe(1);
    expect((await usageOf(user.id)).used).toBe(2);
  });

  it('the allowance short of the block, a top-up with it whole: taken from the top-up, the allowance untouched', async () => {
    const user = await account('starter', 5);
    await setUsed(await userRow(user.id), 1999);
    expect((await postGame(user.cookie, game('thumbnail', newRef()))).status).toBe(200);
    const usage = await usageOf(user.id);
    expect(usage.used).toBe(1999);
    expect(usage.topup_remaining).toBe(3);
  });

  it('while it is made, the hold holds the size\'s credits', async () => {
    const user = await account('free', 3);
    const gated = gate(isBlockTopupTake);
    const pending = postGame(user.cookie, game('thumbnail', newRef()), withDb(gated.db));
    await gated.reached;
    expect(await holdCounts(user.id)).toEqual([{ count: 2 }]);
    // One credit is left beside the hold: an icon fits, a second thumbnail would not.
    expect((await postGame(user.cookie, game('icon', newRef()))).status).toBe(200);
    gated.release();
    expect((await pending).status).toBe(200);
    expect((await usageOf(user.id)).topup_remaining).toBe(0);
    expect(await holdRows(user.id)).toEqual([]);
  });
});

describe('402 when the credits left are fewer than the size\'s, with nothing held, drawn or charged', () => {
  it('Free with 1 top-up image: a thumbnail is 402 credits_needed 2, an icon is made', async () => {
    const user = await account('free', 1);
    const refused = await postGame(user.cookie, game('thumbnail', newRef()));
    expect(refused.status).toBe(402);
    const error = await errorOf(refused);
    expect(error.code).toBe('ai_credits_required');
    expect(error.message).toBe('This image costs 2 credits, paid together from one top-up, and none of your top-ups has 2 left. Nothing was charged.');
    expect(error.details).toMatchObject({ credits_needed: 2 });
    expect(mockAi.generateCalls).toBe(0);
    expect(await holdRows(user.id)).toEqual([]);
    expect(await runRows(user.id)).toEqual([]);
    expect((await usageOf(user.id)).topup_remaining).toBe(1);
    expect((await postGame(user.cookie, game('icon', newRef()))).status).toBe(200);
    expect((await usageOf(user.id)).topup_remaining).toBe(0);
  });

  it('Starter with 1 image left: a thumbnail is 402 quota_exceeded credits_needed 2', async () => {
    const user = await account('starter');
    await setUsed(await userRow(user.id), 1999);
    const refused = await postGame(user.cookie, game('thumbnail', newRef()));
    expect(refused.status).toBe(402);
    const error = await errorOf(refused);
    expect(error.code).toBe('quota_exceeded');
    expect(error.message).toBe("This image costs 2 credits, paid together from your plan's monthly images or from one top-up, and neither has 2 left. Nothing was charged.");
    expect(error.details).toMatchObject({ credits_needed: 2 });
    expect(mockAi.generateCalls).toBe(0);
    expect((await usageOf(user.id)).used).toBe(1999);
  });

  it('2 credits in all but not in one place (1 in the allowance, 1 in a top-up): 402, as a block is never split', async () => {
    const user = await account('starter', 1);
    await setUsed(await userRow(user.id), 1999);
    const refused = await postGame(user.cookie, game('thumbnail', newRef()));
    expect(refused.status).toBe(402);
    expect((await errorOf(refused)).details).toMatchObject({ credits_needed: 2 });
    expect(mockAi.generateCalls).toBe(0);
    const usage = await usageOf(user.id);
    expect([usage.used, usage.topup_remaining]).toEqual([1999, 1]);
  });

  it('no credit for AI images at all: the 402 every AI image gets', async () => {
    const user = await account('free');
    const refused = await postGame(user.cookie, game('thumbnail', newRef()));
    expect(refused.status).toBe(402);
    const error = await errorOf(refused);
    expect(error.code).toBe('ai_credits_required');
    expect(error.details).not.toHaveProperty('credits_needed');
    expect(mockAi.generateCalls).toBe(0);
  });

  it('credits held by a running thumbnail: the icon gets 503 credits_held naming it, not 402', async () => {
    const user = await account('free', 2);
    const ref = newRef();
    const gated = gate(isBlockTopupTake);
    const pending = postGame(user.cookie, game('thumbnail', ref), withDb(gated.db));
    await gated.reached;
    const busy = await postGame(user.cookie, game('icon', newRef()));
    expect(busy.status).toBe(503);
    const error = await errorOf(busy);
    expect(error.details).toMatchObject({ reason: 'credits_held', holds: 1, stopped_requests: 0 });
    expect((error.details as Json).running).toEqual([expect.objectContaining({ tool: 'thumbnail', request_ref: ref })]);
    gated.release();
    expect((await pending).status).toBe(200);
    expect((await usageOf(user.id)).topup_remaining).toBe(0);
  });
});

describe('a thumbnail\'s hold left by a request that stopped holds the size\'s credits until it expires', () => {
  it('a 2-credit hold older than the longest request: an icon gets the stopped sentence, nothing charged; a thumbnail too', async () => {
    const user = await account('free', 2);
    // Taken a minute after a request that calls the model can no longer be running; never released (its Worker stopped).
    const takenAt = Date.now() - AI.modelRequestMs - 60_000;
    await holdAiCredit(env, (await userRow(user.id))!, takenAt, { callsModel: true, credits: AI_GAME_SIZES.thumbnail.credits });
    expect(await holdCounts(user.id)).toEqual([{ count: 2 }]);
    for (const size of ['icon', 'thumbnail'] as const) {
      const held = await postGame(user.cookie, game(size, newRef()));
      expect(held.status, size).toBe(503);
      const error = await errorOf(held);
      expect(error.details, size).toMatchObject({ reason: 'credits_held', holds: 1, stopped_requests: 1, running: [] });
      expect(error.message, size).toMatch(/^Your remaining credits are held until \d\d:\d\d UTC by an AI image request that stopped before it finished\. Nothing was charged\.$/);
    }
    expect(mockAi.generateCalls).toBe(0);
    expect((await usageOf(user.id)).topup_remaining).toBe(2);
    expect(await runRows(user.id)).toEqual([]);
  });
});

describe('a thumbnail refused while only part of the credits that pay for it is held: its own sentence (not approved yet)', () => {
  const PARTLY = 'This image costs 2 credits, and only 1 of your credits that pay for AI images is not held.';

  it('Starter with 2 images left and a running 1-credit hold: 503 credits_held with free_credits 1, not "your remaining credits are held"; an icon is made', async () => {
    const user = await account('starter');
    await setUsed(await userRow(user.id), 1998);
    await holdAiCredit(env, (await userRow(user.id))!, Date.now(), { callsModel: true });
    const held = await postGame(user.cookie, game('thumbnail', newRef()));
    expect(held.status).toBe(503);
    const error = await errorOf(held);
    expect(error.code).toBe('ai_busy');
    expect(error.message).toBe(`${PARTLY} The others are held by AI images that are still being made. Nothing was charged; try again when they are finished.`);
    expect(error.details).toMatchObject({ reason: 'credits_held', holds: 1, stopped_requests: 0, credits_needed: 2, free_credits: 1 });
    expect(mockAi.generateCalls).toBe(0);
    expect((await usageOf(user.id)).used).toBe(1998);
    // The credit that is not held pays for an icon.
    expect((await postGame(user.cookie, game('icon', newRef()))).status).toBe(200);
    expect((await usageOf(user.id)).used).toBe(1999);
  });

  it('Free with a 2-credit top-up and a 1-credit hold left by a request that stopped: the stopped sentence for the others, with the time', async () => {
    const user = await account('free', 2);
    await holdAiCredit(env, (await userRow(user.id))!, Date.now() - AI.modelRequestMs - 60_000, { callsModel: true });
    const held = await postGame(user.cookie, game('thumbnail', newRef()));
    expect(held.status).toBe(503);
    const error = await errorOf(held);
    expect(error.message).toMatch(/^This image costs 2 credits, and only 1 of your credits that pay for AI images is not held\. The others are held until \d\d:\d\d UTC by an AI image request that stopped before it finished\. Nothing was charged\.$/);
    expect(error.details).toMatchObject({ reason: 'credits_held', holds: 1, stopped_requests: 1, credits_needed: 2, free_credits: 1 });
    expect(mockAi.generateCalls).toBe(0);
    expect((await usageOf(user.id)).topup_remaining).toBe(2);
  });

  it('every credit held (2 left, a running 2-credit hold): the sentence of before, with no free_credits', async () => {
    const user = await account('starter');
    await setUsed(await userRow(user.id), 1998);
    await holdAiCredit(env, (await userRow(user.id))!, Date.now(), { callsModel: true, credits: 2 });
    for (const size of ['icon', 'thumbnail'] as const) {
      const error = await errorOf(await postGame(user.cookie, game(size, newRef())));
      expect(error.message, size).toBe('Your remaining credits are held by AI images that are still being made. Nothing was charged; try again when they are finished.');
      expect(error.details, size).not.toHaveProperty('free_credits');
    }
  });
});

describe('the live hold: each size is a tool of its own', () => {
  it('its 409 sentences are the cover\'s, with the size\'s noun (not approved yet)', () => {
    expect(COVER_IN_PROGRESS.replace(/\bcover\b/g, 'icon')).toBe(ICON_IN_PROGRESS);
    expect(COVER_IN_PROGRESS.replace(/\bcover\b/g, 'thumbnail')).toBe(THUMBNAIL_IN_PROGRESS);
  });

  it('a second thumbnail while one runs: 409 with the thumbnail sentence, nothing held or drawn; GET /api/me lists it; an icon still runs', async () => {
    const user = await account('pro');
    const ref = newRef();
    const gated = gate(isHoldBatch);
    const pending = postGame(user.cookie, game('thumbnail', ref), withDb(gated.db));
    await gated.reached;
    const second = await postGame(user.cookie, game('thumbnail', newRef(), { game: 'fortnite' }));
    expect(second.status).toBe(409);
    expect(second.headers.get('retry-after')).toBe(String(AI.busyRetryAfterSeconds));
    const error = await errorOf(second);
    expect(error.message).toBe(THUMBNAIL_IN_PROGRESS);
    expect(error.details).toMatchObject({ reason: 'request_in_progress', tool: 'thumbnail', request_ref: ref });
    const me = (await (await call('/api/me', { headers: { cookie: user.cookie } })).json()) as Json;
    expect(me.ai_running).toEqual([expect.objectContaining({ tool: 'thumbnail', request_ref: ref })]);
    expect(mockAi.generateCalls).toBe(0);
    expect((await postGame(user.cookie, game('icon', newRef()))).status).toBe(200);
    gated.release();
    expect((await pending).status).toBe(200);
    expect((await usageOf(user.id)).used).toBe(3);
    expect(await runRows(user.id)).toEqual([]);
  });

  it('an icon while an icon runs: 409 with the icon sentence', async () => {
    const user = await account('pro');
    const ref = newRef();
    const gated = gate(isHoldBatch);
    const pending = postGame(user.cookie, game('icon', ref), withDb(gated.db));
    await gated.reached;
    const second = await postGame(user.cookie, game('icon', newRef()));
    expect(second.status).toBe(409);
    expect((await errorOf(second)).message).toBe(ICON_IN_PROGRESS);
    gated.release();
    expect((await pending).status).toBe(200);
  });

  it('a cover with the reference of a running thumbnail: 409, the reference pays for one image whatever its tool', async () => {
    const user = await account('pro');
    const ref = newRef();
    const gated = gate(isHoldBatch);
    const pending = postGame(user.cookie, game('thumbnail', ref), withDb(gated.db));
    await gated.reached;
    const cover = await postAccount({ cookie: user.cookie }, 'covers', { title: 'A cover', style: 'geometric', request_ref: ref });
    expect(cover.status).toBe(409);
    const error = await errorOf(cover);
    expect(error.details).toMatchObject({ reason: 'request_in_progress', tool: 'thumbnail', request_ref: ref });
    expect(error.message).not.toBe(COVER_IN_PROGRESS);
    gated.release();
    expect((await pending).status).toBe(200);
    expect(await assetCount(user.id, 'cover')).toBe(1);
  });
});

describe('the request reference pays for one image', () => {
  it('a repeat of a thumbnail that was made gets it back, replayed, with nothing drawn or charged', async () => {
    const user = await account('starter');
    const ref = newRef();
    const made = (await (await postGame(user.cookie, game('thumbnail', ref))).json()) as Json;
    const again = await postGame(user.cookie, game('thumbnail', ref));
    expect(again.status).toBe(200);
    const replayed = (await again.json()) as Json;
    expect(replayed).toMatchObject({ id: made.id, url: made.url, replayed: true, size: 'thumbnail', credits_used: 2, game: 'roblox' });
    expect(replayed.preview_url).toBe(made.preview_url);
    expect(mockAi.generateCalls).toBe(1);
    expect((await usageOf(user.id)).used).toBe(2);
    expect(await renderCount(user.id)).toBe(1);
  });

  it('a reference that paid for a thumbnail cannot pay for an icon, nor one that paid for a cover for a thumbnail', async () => {
    const user = await account('pro');
    const ref = newRef();
    expect((await postGame(user.cookie, game('thumbnail', ref))).status).toBe(200);
    const icon = await postGame(user.cookie, game('icon', ref));
    expect(icon.status).toBe(409);
    expect((await errorOf(icon)).message).toBe(REF_USED);
    const coverRef = newRef();
    expect((await postAccount({ cookie: user.cookie }, 'covers', { title: 'A cover', style: 'geometric', request_ref: coverRef })).status).toBe(200);
    const thumbnail = await postGame(user.cookie, game('thumbnail', coverRef));
    expect(thumbnail.status).toBe(409);
    expect((await errorOf(thumbnail)).details).toEqual({ reason: 'request_ref_used' });
    // The cover's own repeat still replays the cover: a game image is not mistaken for it.
    const coverAgain = await postAccount({ cookie: user.cookie }, 'covers', { title: 'A cover', style: 'geometric', request_ref: coverRef });
    expect(await coverAgain.json()).toMatchObject({ replayed: true, size: 'cover' });
    expect(mockAi.generateCalls).toBe(2);
    expect((await usageOf(user.id)).used).toBe(3);
  });
});

describe('names of games, brands and characters are refused on the server, before any hold or model call', () => {
  for (const title of ['My ROBLOX obby', 'fortnite zone wars', 'Spider-Man escape', 'spider man escape', 'R0bl0x tycoon', 'Pokémon battle', 'Cuddle team leader dance', 'Epic Games party']) {
    it(`"${title}": 400 blocked_name, before the run row and the credit hold; nothing drawn, stored or charged`, async () => {
      const user = await account('free', 3);
      // Every statement that would claim the run row or hold credits is seen (none is gated: the matcher answers false).
      const claims: string[] = [];
      const watched = gate((sql, values) => {
        if (isRunClaim(sql, values) || isHoldBatch(sql)) claims.push(sql);
        return false;
      });
      const response = await postGame(user.cookie, game('thumbnail', newRef(), { title }), withDb(watched.db));
      expect(response.status).toBe(400);
      const error = await errorOf(response);
      expect(error.code).toBe('invalid_request');
      expect(error.details).toMatchObject({ field: 'title', reason: 'blocked_name' });
      expect(error.message).toBe(`The title contains a game, brand or character name that is not allowed here (${String((error.details as Json).name)}), so nothing was made or charged.`);
      expect(blockedNameIn(title)).toBe((error.details as Json).name);
      expect(claims).toEqual([]);
      expect(mockAi.generateCalls).toBe(0);
      expect(await holdRows(user.id)).toEqual([]);
      expect(await runRows(user.id)).toEqual([]);
      expect(await assetCount(user.id, 'cover')).toBe(0);
      expect(await assetCount(user.id, 'background')).toBe(0);
      expect((await usageOf(user.id)).topup_remaining).toBe(3);
    });
  }

  // Invisible characters in a name (round 1 review): drawn as nothing, so the image shows the name whole.
  for (const [label, title] of [
    ['a zero-width space', 'Rob\u200Blox Tycoon'],
    ['a soft hyphen', 'Rob\u00ADlox Tycoon'],
  ] as const) {
    it(`a name split by ${label}: 400 blocked_name, nothing held, drawn or charged`, async () => {
      const user = await account('free', 3);
      const response = await postGame(user.cookie, game('icon', newRef(), { title }));
      expect(response.status).toBe(400);
      const error = await errorOf(response);
      expect(error.details).toMatchObject({ field: 'title', reason: 'blocked_name', name: 'Roblox' });
      expect(mockAi.generateCalls).toBe(0);
      expect(await holdRows(user.id)).toEqual([]);
      expect((await usageOf(user.id)).topup_remaining).toBe(3);
    });
  }

  it('characters drawn as nothing (format and default-ignorable) neither split nor hide a name; 1 reads as i or l', () => {
    // Taken out of the list at the owner's request (2026-12-10): common words, and drift games are a big Roblox genre.
    expect(blockedNameIn('Drift King')).toBeNull();
    expect(blockedNameIn('Raven Valley')).toBeNull();
    expect(blockedNameIn('Rob\u200Blox')).toBe('Roblox');
    expect(blockedNameIn('Rob\u00ADlox')).toBe('Roblox');
    expect(blockedNameIn('Fort\u200Dnite')).toBe('Fortnite');
    expect(blockedNameIn('Mine\u2060craft')).toBe('Minecraft');
    expect(blockedNameIn('Pika\uFEFFchu')).toBe('Pikachu');
    expect(blockedNameIn('Na\u034Fru\uFE0Fto')).toBe('Naruto');
    expect(blockedNameIn('Bat\u202Eman')).toBe('Batman');
    // A name of several words still matches with an invisible character in place of the space.
    expect(blockedNameIn('Mickey\u200BMouse')).toBe('Mickey Mouse');
    expect(blockedNameIn('Epic\u2060Games')).toBe('Epic Games');
    expect(blockedNameIn('Rob1ox')).toBe('Roblox');
    expect(blockedNameIn('Marve1 heroes')).toBe('Marvel');
    expect(blockedNameIn('Mi1ky Way')).toBeNull();
  });

  it('matches whole words only, case-insensitively, after folding accents and look-alike digits', () => {
    expect(blockedNameIn('Robloxian Tycoon')).toBeNull();
    expect(blockedNameIn('An epic adventure')).toBeNull();
    expect(blockedNameIn('Marvelous Mountains')).toBeNull();
    expect(blockedNameIn('Batmobile Race')).toBeNull();
    expect(blockedNameIn(null)).toBeNull();
    expect(blockedNameIn('MINECRAFT')).toBe('Minecraft');
    expect(blockedNameIn('mickey   mouse')).toBe('Mickey Mouse');
    expect(blockedNameIn('Peely!')).toBe('Peely');
    expect(blockedNameIn('5onic')).toBe('Sonic');
    expect(blockedNameIn('Pokémon')).toBe('Pokemon');
    expect(blockedNameIn('SPONGEBOB')).toBe('SpongeBob');
    // Every name of the list is refused as itself.
    for (const name of AI.blockedNames) expect(blockedNameIn(`The ${name} race`), name).toBe(name);
  });

  it('an allowed title is drawn on the image (and its request does claim the run row and hold credits: the watcher sees them)', async () => {
    const user = await account('pro');
    const claims: string[] = [];
    const watched = gate((sql, values) => {
      if (isRunClaim(sql, values) || isHoldBatch(sql)) claims.push(sql);
      return false;
    });
    const response = await postGame(user.cookie, game('icon', newRef(), { title: 'Robloxian Tycoon' }), withDb(watched.db));
    expect(claims.length).toBe(2);
    expect(response.status).toBe(200);
    const row = await first<{ meta: string }>(env.DB, 'SELECT meta FROM ai_assets WHERE id = ?1', ((await response.json()) as Json).id);
    expect(JSON.parse(row!.meta)).toMatchObject({ titled: true, tool: 'icon' });
    expect(mockAi.prompts[0]).toContain(AI.gamePrompt.icon.left);
  });
});

describe('the route', () => {
  it('needs the session and the site\'s own origin, and takes only its fields', async () => {
    const user = await account('pro');
    expect((await call('/api/ai/game-images', { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(game('icon', newRef())) })).status).toBe(401);
    const unknown = await postGame(user.cookie, game('icon', newRef(), { description: 'no such field' }));
    expect(unknown.status).toBe(400);
    const badGame = await postGame(user.cookie, { ...game('icon', newRef()), game: 'minecraft' });
    expect(badGame.status).toBe(400);
    expect((await errorOf(badGame)).details).toMatchObject({ field: 'game' });
    // A game image has its own prompt (AI.gamePrompt): a style or a motif is not one of its fields.
    for (const field of ['style', 'motif']) {
      const refused = await postGame(user.cookie, game('icon', newRef(), { [field]: field === 'style' ? 'bold-flat' : 'waves' }));
      expect(refused.status, field).toBe(400);
    }
    expect(mockAi.generateCalls).toBe(0);
  });

  it('the prompt is the game prompt of the scenes the title\'s words name, never the title (end to end)', async () => {
    const user = await account('pro');
    const title = 'Zqxcanary Lava Leap Obby';
    expect((await postGame(user.cookie, game('thumbnail', newRef(), { title, layout: 'center', palette: ['#F97316'] }))).status).toBe(200);
    const prompt = mockAi.prompts[0]!;
    expect(prompt.startsWith(`Video game scene: ${AI.gameScenes.lava.scene}; ${AI.gameScenes.jump.scene}; ${AI.gameScenes.obby.scene}. Style: ${AI.gamePrompt.style}.`)).toBe(true);
    expect(prompt).toContain(AI.gamePrompt.thumbnail.center);
    expect(prompt).toContain('orange (#f97316)');
    expect(prompt.toLowerCase()).not.toContain('zqx');
    expect(prompt).not.toContain(title);
    const background = await first<{ meta: string }>(env.DB, "SELECT meta FROM ai_assets WHERE kind = 'background' AND owner_id = ?1", user.id);
    expect(JSON.parse(background!.meta)).toMatchObject({ tool: 'thumbnail', scenes: ['lava', 'jump', 'obby'], layout: 'center' });
    expect(background!.meta).not.toContain('zqx');
  });
});
