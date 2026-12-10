// The Roblox clothing maker (round 2 of 2026-12-10, owner-approved: "Roblox clothing maker (shirt/pants on the 585x559
// template), same credit rules, brand-name blocking on"). POST /api/ai/clothing with the session (src/ai/service.ts
// createClothingImage) runs on the game images' paid path: the one-use request_ref, the live hold with the clothing
// type as its tool (src/ai/runs.ts), the credit hold of one image, the model (the clothing prompt: the material and the
// patterns of the theme's words, never the theme; the owner's rule of 2026-12-10, "theme words must show in the
// pattern"), the template's regions on a transparent 585 x 559 canvas, the store with its display
// copy and one charge of AI.creditsPerImage, with no mark on any plan (the owner's decision 1 of 2026-12-10). A theme
// that names a game, brand or character is refused before anything runs.
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inTemplate } from '../src/ai/clothing-template';
import { composeClothing } from '../src/ai/compose';
import { mockAi } from '../src/ai/mock';
import { blockedNameIn } from '../src/ai/names';
import { AI, AI_CLOTHING } from '../src/config';
import { assetBytes } from '../src/ai/storage';
import { first } from '../src/db/client';
import { rasterize } from '../src/render/engine';
import type { Env } from '../src/types';
import { addTopup, mockOutbound, pathOf, postAccount, resetAi } from './ai-helpers';
import { type Json } from './ai-bulk-helpers';
import { COVER_IN_PROGRESS, REF_USED, assetCount, gate, holdRows, isHoldBatch, isRunClaim, newRef, openGates, runRows } from './ai-run-helpers';
import { ORIGIN, bytesOf, call, createUser, errorOf, isJpeg, isPng, pngDimensions, renderCount, sessionCookieFor, setUsed, usageOf, userRow } from './app-helpers';
import { toBase64 } from './helpers';

beforeEach(() => {
  resetAi();
  mockOutbound();
});
afterEach(() => {
  openGates();
  vi.restoreAllMocks();
});

const SHIRT_IN_PROGRESS =
  'Your earlier shirt template request may still be in progress. Nothing was charged for this one. If the shirt template is made, it is listed under Recent AI images in your dashboard.';
const PANTS_IN_PROGRESS =
  'Your earlier pants template request may still be in progress. Nothing was charged for this one. If the pants template is made, it is listed under Recent AI images in your dashboard.';

const withDb = (db: D1Database, bindings: Env = env): Env => ({ ...bindings, DB: db });

/** The body the clothing maker sends. */
const design = (clothing: 'shirt' | 'pants', ref: string | null, extra: Json = {}): Json => ({ clothing, ...extra, ...(ref ? { request_ref: ref } : {}) });

function postClothing(cookie: string, body: unknown, bindings: Env = env): Promise<Response> {
  return call('/api/ai/clothing', { method: 'POST', headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(body) }, bindings);
}

async function account(plan: 'free' | 'starter' | 'pro', topup = 0): Promise<{ id: string; cookie: string }> {
  const user = await createUser(plan);
  if (topup > 0) await addTopup(user.id, topup);
  return { id: user.id, cookie: await sessionCookieFor(user.id) };
}

/** Alpha of every pixel of a PNG (resvg, on no background). */
async function alphas(png: Uint8Array): Promise<{ width: number; height: number; alpha: (x: number, y: number) => number }> {
  const { width, height } = pngDimensions(png);
  const raster = await rasterize(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><image width="${width}" height="${height}" href="data:image/png;base64,${toBase64(png)}"/></svg>`, width, 'transparent');
  return { width, height, alpha: (x, y) => raster.pixels[(y * width + x) * 4 + 3]! };
}

describe('the template and its cost come from src/config.ts', () => {
  it('585 x 559, asked of the model in multiples of 16 that cover it; one design costs AI.creditsPerImage (1)', () => {
    expect(AI_CLOTHING.template).toEqual({ width: 585, height: 559 });
    expect(AI_CLOTHING.generate.width % 16).toBe(0);
    expect(AI_CLOTHING.generate.height % 16).toBe(0);
    expect(AI_CLOTHING.generate.width).toBeGreaterThanOrEqual(585);
    expect(AI_CLOTHING.generate.height).toBeGreaterThanOrEqual(559);
    // Under one megapixel: the same neuron estimate as a game icon.
    expect(AI_CLOTHING.generate.width * AI_CLOTHING.generate.height).toBeLessThanOrEqual(1_000_000);
    expect(Object.keys(AI_CLOTHING.types)).toEqual(['shirt', 'pants']);
    expect(AI.creditsPerImage).toBe(1);
  });

  it('GET /api/config names the template and its types for the page', async () => {
    const config = (await (await call('/api/config')).json()) as Json;
    expect(config.ai.clothing).toEqual({ width: 585, height: 559, types: ['shirt', 'pants'] });
    expect(config.ai.credits_per_image).toBe(1);
  });
});

describe('a design is made and charged one credit, once', () => {
  it('shirt: 1 credit from the allowance, a 585 x 559 RGBA PNG listed as a paid cover with tool "shirt"', async () => {
    const user = await account('starter');
    const ref = newRef();
    const response = await postClothing(user.cookie, design('shirt', ref, { theme: 'lava camo' }));
    expect(response.status).toBe(200);
    const body = (await response.json()) as Json;
    expect(body).toMatchObject({ width: 585, height: 559, clothing: 'shirt', credits_used: 1 });
    expect(body.preview_url).toMatch(/-display\.jpg$/);
    expect((await usageOf(user.id)).used).toBe(1);
    expect(await renderCount(user.id)).toBe(1);
    const png = await bytesOf(await call(pathOf(body.url)));
    expect(isPng(png)).toBe(true);
    expect(pngDimensions(png)).toEqual({ width: 585, height: 559 });
    // Colour type 6: RGBA, as Roblox needs for the transparent part of the template.
    expect(png[25]).toBe(6);
    const display = await bytesOf(await call(pathOf(body.preview_url)));
    expect(isJpeg(display)).toBe(true);
    const listed = (await (await call('/api/ai/assets', { headers: { cookie: user.cookie } })).json()) as Json;
    expect(listed.assets[0]).toMatchObject({ id: body.id, kind: 'cover', tool: 'shirt', request_ref: ref, credits_used: 1, charged_to: 'plan' });
    expect(mockAi.generateCalls).toBe(1);
    expect(await holdRows(user.id)).toEqual([]);
    expect(await runRows(user.id)).toEqual([]);
  });

  for (const plan of ['free', 'pro'] as const) {
    it(`${plan}: the served PNG has the regions filled and every other pixel transparent, as Roblox expects`, async () => {
      const user = await account(plan, plan === 'free' ? 3 : 0);
      const body = (await (await postClothing(user.cookie, design('pants', newRef()))).json()) as Json;
      const { alpha } = await alphas(await bytesOf(await call(pathOf(body.url))));
      for (let y = 0; y < 559; y++) {
        for (let x = 0; x < 585; x++) {
          const expected = inTemplate(x, y) ? 255 : 0;
          if (alpha(x, y) !== expected) expect.fail(`pixel ${x},${y}: alpha ${alpha(x, y)}, expected ${expected}`);
        }
      }
    });
  }

  it('no mark on the Free plan (decision 1 of 2026-12-10): the PNG is exactly its own print cut into the regions, as on a paid plan', async () => {
    for (const [plan, topup] of [['free', 3], ['starter', 0]] as const) {
      const user = await account(plan, topup);
      const body = (await (await postClothing(user.cookie, design('shirt', newRef(), { theme: 'lava camo' }))).json()) as Json;
      const served = await bytesOf(await call(pathOf(body.url)));
      const print = await first<{ r2_key: string; mime: 'image/png' | 'image/jpeg'; width: number; height: number }>(
        env.DB,
        "SELECT r2_key, mime, width, height FROM ai_assets WHERE kind = 'background' AND owner_id = ?1",
        user.id,
      );
      const background = { bytes: await assetBytes(env.BUCKET, print!), mime: print!.mime, width: print!.width, height: print!.height };
      // composeClothing draws nothing over the print (tests/ai-clothing-compose.test.ts): the same bytes, on every plan.
      const plainDesign = await composeClothing({ type: 'shirt', background });
      expect(served.length === plainDesign.bytes.length && served.every((byte, at) => byte === plainDesign.bytes[at]), plan).toBe(true);
    }
  });

  it('pants on the Free plan: 1 top-up image; the meta names the type', async () => {
    const user = await account('free', 3);
    const response = await postClothing(user.cookie, design('pants', newRef()));
    expect(response.status).toBe(200);
    const body = (await response.json()) as Json;
    expect(body).toMatchObject({ clothing: 'pants', credits_used: 1 });
    const usage = await usageOf(user.id);
    expect(usage.topup_remaining).toBe(2);
    expect(usage.used).toBe(0);
    const row = await first<{ credits_used: number; charged_to: string; meta: string }>(env.DB, 'SELECT credits_used, charged_to, meta FROM ai_assets WHERE id = ?1', body.id);
    expect(row).toMatchObject({ credits_used: 1 });
    expect(JSON.parse(row!.meta)).toMatchObject({ tool: 'pants', clothing: 'pants', themed: false });
  });

  it('no credit for AI images: 402 as for every AI image, nothing held, drawn or charged', async () => {
    const user = await account('free');
    const refused = await postClothing(user.cookie, design('shirt', newRef()));
    expect(refused.status).toBe(402);
    expect((await errorOf(refused)).code).toBe('ai_credits_required');
    expect(mockAi.generateCalls).toBe(0);
    expect(await holdRows(user.id)).toEqual([]);
    expect(await runRows(user.id)).toEqual([]);
  });

  it('Starter with no image left: 402 quota_exceeded', async () => {
    const user = await account('starter');
    await setUsed(await userRow(user.id), 2000);
    const refused = await postClothing(user.cookie, design('shirt', newRef()));
    expect(refused.status).toBe(402);
    expect((await errorOf(refused)).code).toBe('quota_exceeded');
    expect(mockAi.generateCalls).toBe(0);
  });

  it('a model refusal or a failed check is never charged', async () => {
    const user = await account('pro');
    mockAi.failNextGenerate.push('flagged');
    const flagged = await postClothing(user.cookie, design('shirt', newRef()));
    expect(flagged.status).toBe(422);
    mockAi.nextCheckAnswers.push({ brand_logo: true }, { brand_logo: true });
    const unclean = await postClothing(user.cookie, design('shirt', newRef()));
    expect(unclean.status).toBe(422);
    expect((await errorOf(unclean)).code).toBe('unclean_output');
    expect((await usageOf(user.id)).used).toBe(0);
    expect(await assetCount(user.id, 'cover')).toBe(0);
  });
});

describe('the live hold: each clothing type is a tool of its own', () => {
  it('its 409 sentences are the cover\'s, with the type\'s noun (not approved yet)', () => {
    expect(COVER_IN_PROGRESS.replace(/\bcover\b/g, 'shirt template')).toBe(SHIRT_IN_PROGRESS);
    expect(COVER_IN_PROGRESS.replace(/\bcover\b/g, 'pants template')).toBe(PANTS_IN_PROGRESS);
  });

  it('a second shirt while one runs: 409 with the shirt sentence, nothing held or drawn; GET /api/me lists it; pants still run', async () => {
    const user = await account('pro');
    const ref = newRef();
    const gated = gate(isHoldBatch);
    const pending = postClothing(user.cookie, design('shirt', ref), withDb(gated.db));
    await gated.reached;
    const second = await postClothing(user.cookie, design('shirt', newRef()));
    expect(second.status).toBe(409);
    expect(second.headers.get('retry-after')).toBe(String(AI.busyRetryAfterSeconds));
    const error = await errorOf(second);
    expect(error.message).toBe(SHIRT_IN_PROGRESS);
    expect(error.details).toMatchObject({ reason: 'request_in_progress', tool: 'shirt', request_ref: ref });
    const me = (await (await call('/api/me', { headers: { cookie: user.cookie } })).json()) as Json;
    expect(me.ai_running).toEqual([expect.objectContaining({ tool: 'shirt', request_ref: ref })]);
    expect(mockAi.generateCalls).toBe(0);
    expect((await postClothing(user.cookie, design('pants', newRef()))).status).toBe(200);
    gated.release();
    expect((await pending).status).toBe(200);
    expect((await usageOf(user.id)).used).toBe(2);
    expect(await runRows(user.id)).toEqual([]);
  });

  it('pants while pants run: 409 with the pants sentence', async () => {
    const user = await account('pro');
    const gated = gate(isHoldBatch);
    const pending = postClothing(user.cookie, design('pants', newRef()), withDb(gated.db));
    await gated.reached;
    const second = await postClothing(user.cookie, design('pants', newRef()));
    expect(second.status).toBe(409);
    expect((await errorOf(second)).message).toBe(PANTS_IN_PROGRESS);
    gated.release();
    expect((await pending).status).toBe(200);
  });

  it('a game icon with the reference of a running shirt: 409, the reference pays for one image whatever its tool', async () => {
    const user = await account('pro');
    const ref = newRef();
    const gated = gate(isHoldBatch);
    const pending = postClothing(user.cookie, design('shirt', ref), withDb(gated.db));
    await gated.reached;
    const icon = await call('/api/ai/game-images', {
      method: 'POST',
      headers: { cookie: user.cookie, origin: ORIGIN, 'content-type': 'application/json' },
      body: JSON.stringify({ game: 'roblox', size: 'icon', request_ref: ref }),
    });
    expect(icon.status).toBe(409);
    expect((await errorOf(icon)).details).toMatchObject({ reason: 'request_in_progress', tool: 'shirt', request_ref: ref });
    gated.release();
    expect((await pending).status).toBe(200);
    expect(await assetCount(user.id, 'cover')).toBe(1);
  });
});

describe('the request reference pays for one design', () => {
  it('a repeat of a shirt that was made gets it back, replayed, with nothing drawn or charged', async () => {
    const user = await account('starter');
    const ref = newRef();
    const made = (await (await postClothing(user.cookie, design('shirt', ref))).json()) as Json;
    const again = await postClothing(user.cookie, design('shirt', ref));
    expect(again.status).toBe(200);
    const replayed = (await again.json()) as Json;
    expect(replayed).toMatchObject({ id: made.id, url: made.url, replayed: true, clothing: 'shirt', credits_used: 1, width: 585, height: 559 });
    expect(replayed.preview_url).toBe(made.preview_url);
    expect(mockAi.generateCalls).toBe(1);
    expect((await usageOf(user.id)).used).toBe(1);
    expect(await renderCount(user.id)).toBe(1);
  });

  it('a reference that paid for a shirt cannot pay for pants, nor one that paid for a cover for a shirt', async () => {
    const user = await account('pro');
    const ref = newRef();
    expect((await postClothing(user.cookie, design('shirt', ref))).status).toBe(200);
    const pants = await postClothing(user.cookie, design('pants', ref));
    expect(pants.status).toBe(409);
    expect((await errorOf(pants)).message).toBe(REF_USED);
    const coverRef = newRef();
    expect((await postAccount({ cookie: user.cookie }, 'covers', { title: 'A cover', style: 'geometric', request_ref: coverRef })).status).toBe(200);
    const shirt = await postClothing(user.cookie, design('shirt', coverRef));
    expect(shirt.status).toBe(409);
    expect((await errorOf(shirt)).details).toEqual({ reason: 'request_ref_used' });
    // The cover's own repeat still replays the cover: a clothing design is not mistaken for it.
    const coverAgain = await postAccount({ cookie: user.cookie }, 'covers', { title: 'A cover', style: 'geometric', request_ref: coverRef });
    expect(await coverAgain.json()).toMatchObject({ replayed: true, size: 'cover' });
    expect(mockAi.generateCalls).toBe(2);
    expect((await usageOf(user.id)).used).toBe(2);
  });
});

describe('names of games, brands and characters in the theme are refused on the server, before any hold or model call', () => {
  for (const theme of ['roblox camo', 'Fortnite flames', 'spider man stripes', 'R0blox galaxy', 'Pokémon hearts', 'Rob​lox lava', 'Epic Games neon']) {
    it(`"${theme}": 400 blocked_name, before the run row and the credit hold; nothing drawn, stored or charged`, async () => {
      const user = await account('free', 3);
      const claims: string[] = [];
      const watched = gate((sql, values) => {
        if (isRunClaim(sql, values) || isHoldBatch(sql)) claims.push(sql);
        return false;
      });
      const response = await postClothing(user.cookie, design('shirt', newRef(), { theme }), withDb(watched.db));
      expect(response.status).toBe(400);
      const error = await errorOf(response);
      expect(error.code).toBe('invalid_request');
      expect(error.details).toMatchObject({ field: 'theme', reason: 'blocked_name' });
      expect(error.message).toBe(`The theme contains a game, brand or character name that is not allowed here (${String((error.details as Json).name)}), so nothing was made or charged.`);
      expect(blockedNameIn(theme)).toBe((error.details as Json).name);
      expect(claims).toEqual([]);
      expect(mockAi.generateCalls).toBe(0);
      expect(await holdRows(user.id)).toEqual([]);
      expect(await runRows(user.id)).toEqual([]);
      expect(await assetCount(user.id, 'cover')).toBe(0);
      expect(await assetCount(user.id, 'background')).toBe(0);
      expect((await usageOf(user.id)).topup_remaining).toBe(3);
    });
  }

  it('an allowed theme claims the run row and holds credits, and is made', async () => {
    const user = await account('pro');
    const claims: string[] = [];
    const watched = gate((sql, values) => {
      if (isRunClaim(sql, values) || isHoldBatch(sql)) claims.push(sql);
      return false;
    });
    const response = await postClothing(user.cookie, design('pants', newRef(), { theme: 'Robloxian galaxy' }), withDb(watched.db));
    expect(claims.length).toBe(2);
    expect(response.status).toBe(200);
  });
});

describe('the prompt is built from our own words only', () => {
  it('the patterns the theme\'s words name, never the theme (end to end)', async () => {
    const user = await account('pro');
    const theme = 'Zqxcanary tiger Galaxy';
    expect((await postClothing(user.cookie, design('shirt', newRef(), { theme, palette: ['#F97316'] }))).status).toBe(200);
    const prompt = mockAi.prompts[0]!;
    expect(prompt.startsWith(`Seamless all-over fabric print: ${AI.clothingPatterns.tiger.pattern}; ${AI.clothingPatterns.galaxy.pattern}. Style: ${AI.clothingPrompt.style}.`)).toBe(true);
    expect(prompt).toContain(AI.clothingPrompt.composition);
    expect(prompt).toContain('orange (#f97316)');
    expect(prompt.endsWith(AI.negativeSuffix)).toBe(true);
    expect(prompt.toLowerCase()).not.toContain('zqx');
    expect(prompt).not.toContain(theme);
    const background = await first<{ meta: string; width: number; height: number }>(env.DB, "SELECT meta, width, height FROM ai_assets WHERE kind = 'background' AND owner_id = ?1", user.id);
    expect(JSON.parse(background!.meta)).toMatchObject({ tool: 'shirt', patterns: ['tiger', 'galaxy'] });
    expect(JSON.parse(background!.meta)).not.toHaveProperty('layout');
    expect([background!.width, background!.height]).toEqual([AI_CLOTHING.generate.width, AI_CLOTHING.generate.height]);
    expect(background!.meta).not.toContain('zqx');
  });

  it('no theme, or no word of the table: the fallback pattern', async () => {
    const user = await account('pro');
    expect((await postClothing(user.cookie, design('pants', newRef()))).status).toBe(200);
    expect((await postClothing(user.cookie, design('pants', newRef(), { theme: 'zzz qqq' }))).status).toBe(200);
    for (const prompt of mockAi.prompts) expect(prompt.startsWith(`Seamless all-over fabric print: ${AI.clothingPrompt.fallbackPattern}.`)).toBe(true);
  });

  it('"Urban Camo Denim": a city camouflage in greys, black and white printed on a denim texture, and no word of the theme (end to end)', async () => {
    const user = await account('pro');
    const theme = 'Zqxcanary Urban Camo Denim';
    expect((await postClothing(user.cookie, design('pants', newRef(), { theme }))).status).toBe(200);
    const prompt = mockAi.prompts[0]!;
    const { urbancamo } = AI.clothingPatterns;
    const { denim } = AI.clothingMaterials;
    expect(prompt.startsWith(
      `Seamless all-over fabric print: ${urbancamo.pattern}, printed on ${denim.material}. ${AI.clothingPrompt.textureShows} ` +
        `Style: ${AI.clothingPrompt.materialStyle}. Colours: ${urbancamo.colours} for the print and ${denim.colours} for the fabric. ` +
        `Composition: ${AI.clothingPrompt.composition}.`,
    )).toBe(true);
    // In plain words: the city camouflage style, its colours, and the denim's own texture, all three.
    expect(prompt).toContain('urban camouflage');
    expect(prompt).toContain('grey, black and white');
    expect(prompt).toMatch(/denim with a fine diagonal twill weave/);
    // Not the street-art splatter that "urban" names alone, nor the plain camouflage of "camo" alone.
    expect(prompt).not.toContain(AI.clothingPatterns.splatter.pattern);
    expect(prompt).not.toContain(AI.clothingPatterns.camo.pattern);
    expect(prompt.toLowerCase()).not.toContain('zqx');
    expect(prompt).not.toContain(theme);
    expect(prompt.endsWith(AI.negativeSuffix)).toBe(true);
    const background = await first<{ meta: string }>(env.DB, "SELECT meta FROM ai_assets WHERE kind = 'background' AND owner_id = ?1", user.id);
    expect(JSON.parse(background!.meta)).toMatchObject({ tool: 'pants', patterns: ['urbancamo'], material: 'denim' });
    expect(background!.meta).not.toContain('zqx');
  });
});

describe('the route', () => {
  it('needs the session and the site\'s own origin, and takes only its fields', async () => {
    const user = await account('pro');
    expect((await call('/api/ai/clothing', { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(design('shirt', newRef())) })).status).toBe(401);
    expect((await call('/api/ai/clothing', { method: 'POST', headers: { cookie: user.cookie, origin: 'https://evil.example', 'content-type': 'application/json' }, body: JSON.stringify(design('shirt', newRef())) })).status).toBe(403);
    for (const field of ['title', 'layout', 'style', 'motif', 'prompt']) {
      const refused = await postClothing(user.cookie, design('shirt', newRef(), { [field]: 'x' }));
      expect(refused.status, field).toBe(400);
    }
    const badType = await postClothing(user.cookie, design('shirt', newRef(), { clothing: 'hat' }));
    expect(badType.status).toBe(400);
    expect((await errorOf(badType)).details).toMatchObject({ field: 'clothing' });
    const long = await postClothing(user.cookie, design('shirt', newRef(), { theme: 'x'.repeat(AI.maxThemeChars + 1) }));
    expect(long.status).toBe(400);
    expect((await errorOf(long)).details).toMatchObject({ field: 'theme' });
    expect(mockAi.generateCalls).toBe(0);
  });
});

describe('the pattern table: our own words, read only through stems', () => {
  it('stems are lower-case a to z and phrases two such words, each in one entry of the two tables; no phrase names a blocked name', () => {
    const seen = new Map<string, string>();
    const entries: [string, { stems: readonly string[]; phrases?: readonly string[]; colours?: string }, string][] = [
      ...Object.entries(AI.clothingPatterns).map(([id, entry]) => [`pattern ${id}`, entry, entry.pattern] as [string, typeof entry, string]),
      ...Object.entries(AI.clothingMaterials).map(([id, entry]) => [`material ${id}`, entry, entry.material] as [string, typeof entry, string]),
    ];
    for (const [id, entry, words] of entries) {
      for (const stem of entry.stems) {
        expect(stem, id).toMatch(/^[a-z]+$/);
        expect(seen.get(stem), `${stem} in ${id} and ${seen.get(stem)}`).toBeUndefined();
        seen.set(stem, id);
      }
      for (const phrase of entry.phrases ?? []) {
        expect(phrase, id).toMatch(/^[a-z]+ [a-z]+$/);
        expect(seen.get(phrase), `${phrase} in ${id} and ${seen.get(phrase)}`).toBeUndefined();
        seen.set(phrase, id);
      }
      expect(entry.stems.length + (entry.phrases?.length ?? 0), id).toBeGreaterThan(0);
      for (const ours of [words, entry.colours ?? '', ...(entry.phrases ?? [])]) expect(blockedNameIn(ours), id).toBeNull();
    }
    const prompt = AI.clothingPrompt;
    for (const words of [prompt.fallbackPattern, prompt.style, prompt.materialStyle, prompt.composition, prompt.materialComposition, prompt.colours, prompt.textureShows]) expect(blockedNameIn(words)).toBeNull();
  });

  it('every word of the tables shows: each stem and each phrase, alone as a theme, gives its own entry', async () => {
    const { resolveClothingTheme } = await import('../src/ai/prompt');
    for (const [id, { stems, ...entry }] of Object.entries(AI.clothingPatterns)) {
      for (const words of [...stems, ...('phrases' in entry ? entry.phrases : [])]) expect(resolveClothingTheme(words), words).toEqual({ material: null, patterns: [id] });
    }
    for (const [id, { stems }] of Object.entries(AI.clothingMaterials)) {
      for (const words of stems) expect(resolveClothingTheme(words), words).toEqual({ material: id, patterns: [] });
    }
  });

  it('resolveClothingTheme: the longest stem, in the theme\'s order, each once; one material and at most two patterns; a short stem only as a whole word', async () => {
    const { resolveClothingTheme } = await import('../src/ai/prompt');
    const none = { material: null, patterns: [] };
    expect(resolveClothingTheme('Rocket rocks')).toEqual({ material: 'leather', patterns: ['space'] });
    expect(resolveClothingTheme('tie-dye hearts and stars')).toEqual({ material: null, patterns: ['tiedye', 'hearts'] });
    expect(resolveClothingTheme('spotted cats')).toEqual({ material: null, patterns: ['leopard', 'paws'] });
    expect(resolveClothingTheme('category')).toEqual(none);
    expect(resolveClothingTheme('Café flowers')).toEqual({ material: null, patterns: ['floral'] });
    expect(resolveClothingTheme(null)).toEqual(none);
    expect(resolveClothingTheme('')).toEqual(none);
  });

  it('theme words show (the owner\'s rule of 2026-12-10): a material is the fabric the patterns are printed on, beside up to two patterns', async () => {
    const { resolveClothingTheme } = await import('../src/ai/prompt');
    // The staging result that dropped "denim": urban and camo took both pattern places.
    expect(resolveClothingTheme('Urban Camo Denim')).toEqual({ material: 'denim', patterns: ['urbancamo'] });
    // One material and two patterns all show; a second material does not take a pattern's place.
    expect(resolveClothingTheme('galaxy flames leather')).toEqual({ material: 'leather', patterns: ['galaxy', 'flames'] });
    expect(resolveClothingTheme('denim leather flames')).toEqual({ material: 'denim', patterns: ['flames'] });
    expect(resolveClothingTheme('ripped jeans')).toEqual({ material: 'denim', patterns: [] });
    expect(resolveClothingTheme('velvet tiger')).toEqual({ material: 'velvet', patterns: ['tiger'] });
    // Common print words of 2026-12-10: stripes (by the stem "strip", tests/node/forbidden-deps.test.ts), pinstripes.
    expect(resolveClothingTheme('striped knit sweater')).toEqual({ material: 'knit', patterns: ['bands'] });
    expect(resolveClothingTheme('pinstriped wool')).toEqual({ material: 'knit', patterns: ['pinlines'] });
  });

  it('two words in a row that name one style match it before either word alone', async () => {
    const { resolveClothingTheme } = await import('../src/ai/prompt');
    expect(resolveClothingTheme('urban camouflage jeans')).toEqual({ material: 'denim', patterns: ['urbancamo'] });
    expect(resolveClothingTheme('city camo')).toEqual({ material: null, patterns: ['urbancamo'] });
    // Not in a row, or the other way round: each word alone.
    expect(resolveClothingTheme('camo urban denim')).toEqual({ material: 'denim', patterns: ['camo', 'splatter'] });
    expect(resolveClothingTheme('urban denim camo')).toEqual({ material: 'denim', patterns: ['splatter', 'camo'] });
    expect(resolveClothingTheme('desert camo')).toEqual({ material: null, patterns: ['desertcamo'] });
    expect(resolveClothingTheme('forest camo')).toEqual({ material: null, patterns: ['camo'] });
    expect(resolveClothingTheme('hot dogs')).toEqual({ material: null, patterns: ['food'] });
    expect(resolveClothingTheme('cherry blossom')).toEqual({ material: null, patterns: ['sakura'] });
    expect(resolveClothingTheme('tiger stripes')).toEqual({ material: null, patterns: ['tiger'] });
    expect(resolveClothingTheme('night sky stars')).toEqual({ material: null, patterns: ['galaxy', 'stars'] });
  });

  it('buildPrompt with a material: the fabric alone, or the patterns printed on it; ids only, an unknown material refused', async () => {
    const { buildPrompt } = await import('../src/ai/prompt');
    const { denim, velvet } = AI.clothingMaterials;
    expect(() => buildPrompt({ kind: 'pants', material: 'not-a-material' as never, patterns: [], palette: [] })).toThrow('unknown material');
    expect(buildPrompt({ kind: 'pants', material: 'denim', patterns: [], palette: [] })).toBe(
      [
        `Seamless all-over fabric: ${denim.material}.`,
        `Style: ${AI.clothingPrompt.materialStyle}.`,
        `Colours: ${denim.colours}.`,
        `Composition: ${AI.clothingPrompt.materialComposition}.`,
        AI.clothingPrompt.original,
        AI.negativeSuffix,
      ].join(' '),
    );
    expect(buildPrompt({ kind: 'shirt', material: 'velvet', patterns: ['galaxy', 'flames'], palette: [] })).toBe(
      [
        `Seamless all-over fabric print: ${AI.clothingPatterns.galaxy.pattern}; ${AI.clothingPatterns.flames.pattern}, printed on ${velvet.material}. ${AI.clothingPrompt.textureShows}`,
        `Style: ${AI.clothingPrompt.materialStyle}.`,
        `Colours: ${AI.clothingPrompt.colours} for the print.`,
        `Composition: ${AI.clothingPrompt.composition}.`,
        AI.clothingPrompt.original,
        AI.negativeSuffix,
      ].join(' '),
    );
    // A palette leads the colours, as without a material.
    expect(buildPrompt({ kind: 'shirt', material: 'denim', patterns: ['urbancamo'], palette: ['#ff0000'] })).toContain(`Colours: ${AI.clothingPrompt.colours}, mainly red (#ff0000).`);
    // A pattern with colours of its own, without a material: those colours.
    expect(buildPrompt({ kind: 'shirt', patterns: ['urbancamo'], palette: [] })).toContain(`Colours: ${AI.clothingPatterns.urbancamo.colours}, with strong contrast.`);
  });

  it('buildPrompt takes pattern ids only, and refuses an id that is not in the table', async () => {
    const { buildPrompt } = await import('../src/ai/prompt');
    expect(() => buildPrompt({ kind: 'shirt', patterns: ['not-a-pattern' as never], palette: [] })).toThrow('unknown pattern');
    expect(() => buildPrompt({ kind: 'pants', patterns: ['camo', 'camo'], palette: [] })).toThrow('invalid patterns');
    expect(() => buildPrompt({ kind: 'pants', patterns: ['camo', 'lava', 'zebra'], palette: [] })).toThrow('invalid patterns');
    expect(buildPrompt({ kind: 'shirt', patterns: ['camo'], palette: [] })).toBe(
      [
        `Seamless all-over fabric print: ${AI.clothingPatterns.camo.pattern}.`,
        `Style: ${AI.clothingPrompt.style}.`,
        `Colours: ${AI.clothingPrompt.colours}.`,
        `Composition: ${AI.clothingPrompt.composition}.`,
        AI.clothingPrompt.original,
        AI.negativeSuffix,
      ].join(' '),
    );
  });
});
