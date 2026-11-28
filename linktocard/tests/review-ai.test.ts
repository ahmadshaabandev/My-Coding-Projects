// Review of the AI image tools (2026-11-28): regression tests for the defects the review proved.
//
//   R-AI-1  a signed cover that its owner deleted was made again for free on its next view (its
//           charge record outlived it), so one credit bought any number of new AI images
//   R-AI-2  the output check passed an image when the checking model's answer left out a flag (or
//           gave it as a string): only an explicit `true` refused, a missing flag counted as clean
//   R-AI-3  parallel requests could all pass the daily neuron budget (and one account's daily cap
//           of generated images) before any of them was counted, and so spend past it
//   R-AI-5  a view of a signed cover while another view's charge of it was still running was served
//           at once, before that charge held; when that charge then failed (the credit had gone to
//           another image meanwhile), the cover was deleted but the view had had it for nothing
//   R-AI-4  the privacy policy said the per-IP counts of free previews were kept until the end of
//           that day; the code keeps them, and a count of reports, until the end of the next day
//           (tests/node/review-ai-privacy.test.ts checks the page)
//
// Through the real Worker app with the mock provider (tests/ai-helpers.ts), except R-AI-2, which
// needs the Workers AI checker itself and so a fake AI binding.
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateCheckedBackground } from '../src/ai/checks';
import { mockAi } from '../src/ai/mock';
import { buildAiCoverUrl } from '../src/ai/signed-cover';
import { PLANS } from '../src/billing/plans';
import { AI, DAY_MS } from '../src/config';
import { all, first, run } from '../src/db/client';
import { encodeRasterJpeg } from '../src/render/engine';
import type { AiBinding, Env, SiteRow } from '../src/types';
import { COVER_PREVIEW, PREVIEW_BODY, REPORT, limited, mockOutbound, postAccount, postTool, resetAi } from './ai-helpers';
import { dash, makePreset, tool2Account, type Json, type Tool2Account } from './ai-bulk-helpers';
import { ORIGIN, call, createSite, createUser, errorOf, sessionCookieFor, setUsed, siteSecret, usageOf } from './app-helpers';
import { toBase64 } from './helpers';

beforeEach(() => {
  resetAi();
  mockOutbound();
});
afterEach(() => vi.restoreAllMocks());

describe('R-AI-1: a deleted signed cover is a new image when it is made again', () => {
  async function setup(): Promise<{ account: Tool2Account; site: SiteRow; preset: Json }> {
    const account = await tool2Account('starter');
    const site = await createSite(account.user.id);
    const preset = await makePreset(account, { name: 'Signed', style: 'geometric', palette: ['#0f766e'] });
    return { account, site, preset };
  }

  it('charges the cover that a view makes again after the owner deleted it', async () => {
    const s = await setup();
    const url = await buildAiCoverUrl({ baseUrl: 'http://localhost', siteId: s.site.id, preset: s.preset.id as string, title: 'Deleted, then viewed', secret: await siteSecret(s.site) });
    const path = url.slice('http://localhost'.length);

    const made = await call(path, {}, s.account.bindings);
    expect(made.status).toBe(200);
    expect(made.headers.get('x-ltc-credits-used')).toBe('1');
    const cover = (await first<{ id: string }>(env.DB, "SELECT id FROM ai_assets WHERE owner_id = ?1 AND kind = 'cover'", s.account.user.id))!;
    expect((await dash(s.account, 'DELETE', `/api/ai/assets/${cover.id}`)).status).toBe(204);

    // The next view draws a new background (a new AI image): it must cost a credit like the first.
    const again = await call(path, {}, s.account.bindings);
    expect(again.status).toBe(200);
    expect(mockAi.generateCalls).toBe(2);
    expect(again.headers.get('x-ltc-credits-used')).toBe('1');
    expect((await usageOf(s.account.user.id)).used).toBe(2);
    // And later views of the new one are free again.
    expect((await call(path, {}, s.account.bindings)).headers.get('x-ltc-credits-used')).toBe('0');
    expect(mockAi.generateCalls).toBe(2);
  });

  it('still makes a cover again without a charge when only the plan mark changed (nothing was deleted)', async () => {
    const s = await setup();
    const url = await buildAiCoverUrl({ baseUrl: 'http://localhost', siteId: s.site.id, preset: s.preset.id as string, title: 'Mark change', secret: await siteSecret(s.site) });
    const path = url.slice('http://localhost'.length);
    expect((await call(path, {}, s.account.bindings)).headers.get('x-ltc-credits-used')).toBe('1');
    await run(env.DB, "UPDATE users SET plan = 'free' WHERE id = ?1", s.account.user.id);
    const marked = await call(path, {}, s.account.bindings);
    expect(marked.status).toBe(200);
    expect(marked.headers.get('x-ltc-credits-used')).toBe('0');
    expect(mockAi.generateCalls).toBe(2);
  });
});

describe('R-AI-2: an answer of the checking model that does not state every flag is a refusal', () => {
  const job = { scope: 'account' as const, userId: null, spec: { kind: 'cover' as const, style: 'geometric' as const, motif: 'waves' as const, layout: 'left' as const, palette: [] }, width: 256, height: 256 };
  const noBackground = (): void => undefined;

  async function withAnswers(answers: string[]): Promise<{ bindings: Env; generated: () => number }> {
    const image = await encodeRasterJpeg({ width: 256, height: 256, pixels: new Uint8Array(256 * 256 * 4).fill(128) });
    let generated = 0;
    const binding: AiBinding = {
      run: async (model: string) => {
        if (model === AI.outputCheck.model) return { response: answers.shift() ?? '' };
        generated++;
        return { image: toBase64(image) };
      },
    };
    return { bindings: { ...env, AI_PROVIDER: 'workers-ai', AI: binding } as Env, generated: () => generated };
  }

  const clean = Object.fromEntries(AI.outputCheck.rejectWhen.map((flag) => [flag, false]));

  it('refuses an image when a flag is missing from the answer', async () => {
    // Only readable_text answered: a face, a person or nudity was never ruled out.
    const partial = JSON.stringify({ readable_text: false });
    const { bindings, generated } = await withAnswers([partial, partial]);
    await expect(generateCheckedBackground(bindings, noBackground, job, Date.now())).rejects.toMatchObject({ code: 'unclean_output' });
    expect(generated()).toBe(2);
  });

  it('refuses an image when a flag is not a boolean', async () => {
    const stringly = JSON.stringify({ ...clean, human_face: 'yes' });
    const { bindings } = await withAnswers([stringly, stringly]);
    await expect(generateCheckedBackground(bindings, noBackground, job, Date.now())).rejects.toMatchObject({ code: 'unclean_output' });
  });

  it('passes an image when every flag is answered false', async () => {
    const { bindings, generated } = await withAnswers([`\`\`\`json\n${JSON.stringify(clean)}\n\`\`\``]);
    const out = await generateCheckedBackground(bindings, noBackground, job, Date.now());
    expect(out.attempts).toBe(1);
    expect(generated()).toBe(1);
  });
});

describe('R-AI-3: the daily neuron budgets hold under parallel requests', () => {
  beforeEach(async () => {
    await run(env.DB, "DELETE FROM tool_usage WHERE bucket LIKE 'ai-neurons:%' OR bucket LIKE 'ai-budget-alarm:%'");
  });
  // One background: 105 neurons (104.2 rounded up) for the image and 100 for its check.
  const perImage = Math.ceil(104.2) + AI.outputCheck.estimatedNeurons;

  it('free previews sent at once: only as many reach the model as the free budget holds', async () => {
    const bindings: Env = { ...env, AI_FREE_DAILY_NEURON_BUDGET: String(perImage + 10) };
    const responses = await Promise.all(Array.from({ length: 6 }, () => postTool(COVER_PREVIEW, PREVIEW_BODY, { bindings })));
    const statuses = responses.map((response) => response.status).sort();
    expect(mockAi.generateCalls).toBe(1);
    expect(statuses).toEqual([200, 503, 503, 503, 503, 503]);
    for (const response of responses.filter((r) => r.status === 503)) expect((await errorOf(response)).code).toBe('ai_busy');
  });

  it('covers of several accounts sent at once: the total budget is not passed', async () => {
    const bindings: Env = { ...env, AI_DAILY_NEURON_BUDGET: String(2 * perImage) };
    const accounts = await Promise.all(Array.from({ length: 5 }, async () => {
      const user = await createUser('starter');
      return { id: user.id, cookie: await sessionCookieFor(user.id) };
    }));
    const responses = await Promise.all(accounts.map((user) => postAccount({ cookie: user.cookie }, 'covers', { title: 'At once', style: 'geometric' }, bindings)));
    expect(mockAi.generateCalls).toBe(2);
    expect(responses.filter((response) => response.status === 200)).toHaveLength(2);
    expect(responses.filter((response) => response.status === 503)).toHaveLength(3);
    // What was spent stays within the budget, and a refused request leaves nothing reserved.
    const day = Math.floor(Date.now() / 86_400_000);
    const spent = (await first<{ count: number }>(env.DB, 'SELECT count FROM tool_usage WHERE bucket = ?1', `ai-neurons:all:${day}`))!.count;
    expect(spent).toBe(2 * perImage);
  });

  it("one account's covers sent at once: its daily cap of generated images is not passed", async () => {
    const user = await createUser('pro');
    const cookie = await sessionCookieFor(user.id);
    const day = Math.floor(Date.now() / 86_400_000);
    await run(env.DB, 'INSERT INTO tool_usage (bucket, count, expires_at) VALUES (?1, ?2, ?3)', `ai-images:${user.id}:${day}`, AI.maxImagesPerAccountPerDay - 1, (day + 2) * 86_400_000);
    const responses = await Promise.all(Array.from({ length: 4 }, (_, i) => postAccount({ cookie }, 'covers', { title: `At once ${i}`, style: 'geometric' })));
    expect(mockAi.generateCalls).toBe(1);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 429, 429, 429]);
    expect((await first<{ count: number }>(env.DB, 'SELECT count FROM tool_usage WHERE bucket = ?1', `ai-images:${user.id}:${day}`))!.count).toBe(AI.maxImagesPerAccountPerDay);
  });
});

describe('R-AI-4: the per-IP counts of the AI tools', () => {
  it('are kept until the end of the next UTC day, as the privacy policy says', async () => {
    const ip = '203.0.113.77';
    expect((await postTool(COVER_PREVIEW, { ...PREVIEW_BODY, url: 'https://example.com/a-page' }, { ip, bindings: limited })).status).toBe(200);
    expect((await postTool(REPORT, { url_or_id: 'https://example.com/a-page', reason: 'It leads to a fake login page.' }, { ip, bindings: limited })).status).toBe(202);
    const day = Math.floor(Date.now() / DAY_MS);
    const rows = await all<{ bucket: string; expires_at: number }>(env.DB, "SELECT bucket, expires_at FROM tool_usage WHERE bucket LIKE 'ai-%:' || ?1 || ':%'", ip);
    expect(rows.map((row) => row.bucket.split(':')[0]).sort()).toEqual(['ai-free', 'ai-free-page', 'ai-report']);
    for (const row of rows) expect(row.expires_at, row.bucket).toBe((day + 2) * DAY_MS);
  });
});

/**
 * env.DB, except that the first batch() holding a statement whose SQL matches waits until release():
 * a request paused at a known point, so another one can run in between.
 */
function gatedDb(db: D1Database, matches: (sql: string) => boolean): { db: D1Database; reached: Promise<void>; release: () => void } {
  const sqlOf = new WeakMap<object, string>();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let reach!: () => void;
  const reached = new Promise<void>((resolve) => (reach = resolve));
  let tripped = false;
  const own = <T extends object>(target: T, prop: string | symbol): unknown => {
    const value = Reflect.get(target, prop, target) as unknown;
    return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
  };
  const wrapped = new Proxy(db, {
    get(target, prop) {
      if (prop === 'prepare') {
        return (sql: string) =>
          new Proxy(target.prepare(sql), {
            get(statement, name) {
              if (name !== 'bind') return own(statement, name);
              return (...values: unknown[]) => {
                const bound = statement.bind(...values);
                sqlOf.set(bound, sql);
                return bound;
              };
            },
          });
      }
      if (prop === 'batch') {
        return async (statements: D1PreparedStatement[]) => {
          if (!tripped && statements.some((statement) => matches(sqlOf.get(statement) ?? ''))) {
            tripped = true;
            reach();
            await gate;
          }
          return target.batch(statements);
        };
      }
      return own(target, prop);
    },
  });
  return { db: wrapped, reached, release };
}

describe('R-AI-5: a signed cover is not served while another view is still charging it', () => {
  it('waits for that charge: when it fails, the cover is gone and this view answers 402 too', async () => {
    const account = await tool2Account('starter');
    const site = await createSite(account.user.id);
    const preset = await makePreset(account, { name: 'Raced', style: 'geometric' });
    const monthly = PLANS.starter.monthlyImages;
    await setUsed(account.user, monthly - 1);
    const url = await buildAiCoverUrl({ baseUrl: 'http://localhost', siteId: site.id, preset: preset.id as string, title: 'Two views, one credit', secret: await siteSecret(site) });
    const path = url.slice('http://localhost'.length);

    // The first view makes and stores the cover, claims its ledger row, and stops just before taking the credit.
    const gated = gatedDb(env.DB, (sql) => sql.includes('SET used = used + 1'));
    const firstView = call(path, {}, { ...account.bindings, DB: gated.db });
    await gated.reached;
    // Meanwhile the account's last credit pays for another image.
    await setUsed(account.user, monthly);
    // A second view comes while the first one is charging; the first then goes on, finds no credit and deletes the cover.
    const secondView = call(path, {}, account.bindings);
    setTimeout(gated.release, 300);
    const [a, b] = await Promise.all([firstView, secondView]);

    expect(a.status).toBe(402);
    expect(b.status, 'the second view must not get the cover the first could not pay for').toBe(402);
    expect((await errorOf(b)).code).toBe('quota_exceeded');
    expect((await usageOf(account.user.id)).used).toBe(monthly);
    expect((await first<{ n: number }>(env.DB, "SELECT COUNT(*) AS n FROM ai_assets WHERE owner_id = ?1 AND kind = 'cover'", account.user.id))!.n).toBe(0);
  });

  it('serves the cover once that charge holds', async () => {
    const account = await tool2Account('starter');
    const site = await createSite(account.user.id);
    const preset = await makePreset(account, { name: 'Raced', style: 'geometric' });
    const url = await buildAiCoverUrl({ baseUrl: 'http://localhost', siteId: site.id, preset: preset.id as string, title: 'Two views, credits enough', secret: await siteSecret(site) });
    const path = url.slice('http://localhost'.length);
    const gated = gatedDb(env.DB, (sql) => sql.includes('SET used = used + 1'));
    const firstView = call(path, {}, { ...account.bindings, DB: gated.db });
    await gated.reached;
    const secondView = call(path, {}, account.bindings);
    setTimeout(gated.release, 300);
    const [a, b] = await Promise.all([firstView, secondView]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(Number(a.headers.get('x-ltc-credits-used')) + Number(b.headers.get('x-ltc-credits-used'))).toBe(1);
    expect((await usageOf(account.user.id)).used).toBe(1);
    expect(mockAi.generateCalls).toBe(1);
  });
});

describe('GO-LIVE-AI "Fast off": what the kill switch leaves online', () => {
  it('stored AI images stay served under /i/ai/; signed cover URLs answer 503 even for a cover already made', async () => {
    const account = await tool2Account('starter');
    const site = await createSite(account.user.id);
    const preset = await makePreset(account, { name: 'Off', style: 'geometric' });
    const signed = (await buildAiCoverUrl({ baseUrl: 'http://localhost', siteId: site.id, preset: preset.id as string, title: 'Made while on', secret: await siteSecret(site) })).slice('http://localhost'.length);
    expect((await call(signed, {}, account.bindings)).status).toBe(200);
    const cover = await postAccount({ cookie: account.cookie }, 'covers', { title: 'Made while on', style: 'geometric' }, account.bindings);
    const url = new URL(((await cover.json()) as { url: string }).url).pathname;

    const off: Env = { ...account.bindings, AI_ENABLED: 'false' };
    expect((await call(url, {}, off)).status).toBe(200);
    const signedOff = await call(signed, {}, off);
    expect(signedOff.status).toBe(503);
    expect((await errorOf(signedOff)).code).toBe('not_configured');
    const deleteOff = await call(`/api/ai/assets/${url.slice('/i/ai/'.length, -'.png'.length)}`, { method: 'DELETE', headers: { origin: ORIGIN, cookie: account.cookie } }, off);
    expect(deleteOff.status).toBe(503);
  });
});
