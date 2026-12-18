/// <reference path="./fixtures/ai/raw.d.ts" />
// Tool 2 bulk covers (src/ai/batches.ts, src/ai/feed.ts; AI-SPEC.md sections 5 and 9) with the mock
// AI provider: the CSV, JSON and feed readers, a 25-item CSV job end to end through the route and
// the Worker's own queue() handler (src/batch/consumer.ts hands 'ai-cover' messages on), one credit
// per stored cover, redelivery, credits running out mid-job (paused_no_credits, resume), failed
// covers never charged and retried by the queue settings, the kill switch, cancel, the cap of
// unfinished jobs, the ZIP, the "finished" email, an RSS and an Atom feed, and a crash after a
// charge that must not charge twice.
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { csvItems, coverSlug, jsonItems, parseCsv } from '../src/ai/batches';
import { parseFeed } from '../src/ai/feed';
import { mockAi } from '../src/ai/mock';
import { AI, BATCH } from '../src/config';
import { all, first, run } from '../src/db/client';
import { ApiError } from '../src/lib/errors';
import { mockOutbound, addTopup, pathOf, resetAi, type Outbound } from './ai-helpers';
import { api, consume, csv, dash, items, makePreset, tool2Account, uploadLogo, zipNames, type Json, type Tool2Account } from './ai-bulk-helpers';
import { bytesOf, call, dohAnswer, errorOf, isPng, pngDimensions, requestUrl, setUsed, usageOf } from './app-helpers';
import atomFeed from './fixtures/ai/feed-atom.xml?raw';
import rssFeed from './fixtures/ai/feed-rss.xml?raw';

let outbound: Outbound;
beforeEach(() => {
  resetAi();
  outbound = mockOutbound();
});
afterEach(() => vi.restoreAllMocks());

const ledger = (userId: string) => all<{ template: string; charged_to: string; cache_key: string }>(env.DB, 'SELECT template, charged_to, cache_key FROM renders WHERE user_id = ?1', userId);
const itemsOf = (batchId: string) => all<{ idx: number; status: string; attempts: number; error_code: string | null; asset_id: string | null; credits_used: number | null }>(env.DB, 'SELECT * FROM ai_batch_items WHERE batch_id = ?1 ORDER BY idx', batchId);
const statusOf = async (batchId: string) => (await first<{ status: string; paused_reason: string | null }>(env.DB, 'SELECT status, paused_reason FROM ai_batches WHERE id = ?1', batchId))!;

function expectInvalid(work: () => unknown, pattern?: RegExp): ApiError {
  try {
    work();
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe('invalid_request');
    if (pattern) expect((error as ApiError).message).toMatch(pattern);
    return error as ApiError;
  }
  throw new Error('expected a 400');
}

async function startJob(account: Tool2Account, body: Json, via: 'dash' | 'api' = 'dash'): Promise<Json> {
  const response = via === 'dash' ? await dash(account, 'POST', '/api/ai/batches', body) : await api(account, 'POST', '/v1/ai/batches', body);
  expect(response.status, await response.clone().text()).toBe(202);
  return (await response.json()) as Json;
}

async function job(account: Tool2Account, id: string): Promise<Json> {
  const response = await dash(account, 'GET', `/api/ai/batches/${id}`);
  expect(response.status).toBe(200);
  return (await response.json()) as Json;
}

/** Serves these feed URLs (and public DNS answers) besides what mockOutbound serves. */
function serveFeeds(feeds: Record<string, () => Response>): void {
  const spy = vi.mocked(globalThis.fetch);
  const previous = spy.getMockImplementation()!;
  spy.mockImplementation(async (input, init) => {
    const url = requestUrl(input as RequestInfo);
    if (url.origin + url.pathname === 'https://cloudflare-dns.com/dns-query') return dohAnswer(url);
    const feed = feeds[url.href];
    return feed ? feed() : previous(input, init);
  });
}

describe('reading the list of covers', () => {
  it('parses RFC 4180 CSV: quotes, commas and line breaks in quotes, CRLF, a BOM, blank lines', () => {
    expect(parseCsv('﻿a,b\r\n"c, d","e ""quoted""\nline"\n\n,\n  x  ,y')).toEqual([
      ['a', 'b'],
      ['c, d', 'e "quoted"\nline'],
      ['  x  ', 'y'],
    ]);
    expectInvalid(() => parseCsv('"open,b'), /never closed/);
  });

  it('reads title[,description,url] with or without a header, in any column order with one', () => {
    expect(csvItems('Hello world\nSecond,With text,https://example.com/2')).toEqual([
      { title: 'Hello world', description: null, url: null },
      { title: 'Second', description: 'With text', url: 'https://example.com/2' },
    ]);
    expect(csvItems('URL,Title\nhttps://example.com/a,First\n,Second')).toEqual([
      { title: 'First', description: null, url: 'https://example.com/a' },
      { title: 'Second', description: null, url: null },
    ]);
    expect(csvItems('title,link\nA,https://example.com/x')[0]).toMatchObject({ url: 'https://example.com/x' });
    // Trailing empty cells are not columns.
    expect(csvItems('A,b,https://example.com/,,')).toHaveLength(1);
  });

  it('refuses a CSV it cannot use, naming the row', () => {
    expectInvalid(() => csvItems('a,b,https://example.com/,extra'), /Row 1 has 4 columns/);
    expectInvalid(() => csvItems('title,author\nA,B'), /column "author"/);
    expectInvalid(() => csvItems('title,description\nA,b\n,only text'), /Row 3: "title" is required/);
    expectInvalid(() => csvItems(`title\n${'x'.repeat(AI.maxChars.title + 1)}`), /Row 2: "title" may be at most/);
    expectInvalid(() => csvItems('A,b,ftp://example.com/'), /Row 1: "url" must be an http/);
    expectInvalid(() => csvItems('title\n'), /no rows/);
    const tooMany = expectInvalid(() => csvItems(Array.from({ length: AI.maxBulkItems + 1 }, (_, i) => `T${i}`).join('\n')));
    expect(tooMany.details).toMatchObject({ max_items: AI.maxBulkItems });
    expect(csvItems(Array.from({ length: AI.maxBulkItems }, (_, i) => `T${i}`).join('\n'))).toHaveLength(AI.maxBulkItems);
    expectInvalid(() => csvItems(42), /CSV text/);
  });

  it('reads a JSON list of { title, description?, url? }', () => {
    expect(jsonItems([{ title: ' A \n title ', description: '' }])).toEqual([{ title: 'A title', description: null, url: null }]);
    expectInvalid(() => jsonItems([]));
    expectInvalid(() => jsonItems([{ title: 'A', prompt: 'a face' }]), /unknown field "prompt"/);
    expectInvalid(() => jsonItems(['A']), /must be an object/);
    expectInvalid(() => jsonItems(Array.from({ length: AI.maxBulkItems + 1 }, () => ({ title: 'x' }))));
  });

  it('reads an RSS feed: CDATA, escaped HTML, entities, guid links; untitled items and bad links are left out', () => {
    const feed = parseFeed(rssFeed)!;
    expect(feed.format).toBe('rss');
    expect(feed.title).toBe('Green & Quiet Gardens');
    expect(feed.untitled).toBe(1);
    expect(feed.items).toEqual([
      { title: 'Ten ways to plan a garden', description: 'Start with the light: where the sun falls & for how long.', url: 'https://garden.example.com/posts/ten-ways' },
      { title: 'Tomatoes – when to pick them', description: 'Pick them when they give a little.', url: 'https://garden.example.com/posts/tomatoes' },
      { title: 'Compost in winter', description: null, url: null },
    ]);
  });

  it('reads an Atom feed: the alternate link, summary or content as the description', () => {
    const feed = parseFeed(atomFeed)!;
    expect(feed).toMatchObject({ format: 'atom', title: 'The Engineering Letter', untitled: 0 });
    expect(feed.items).toEqual([
      { title: 'Shipping faster with small changes', description: 'Small pull requests are reviewed sooner.', url: 'https://letter.example.com/2026/small-changes' },
      { title: 'On-call without tears', description: 'Write the runbook first.', url: 'https://letter.example.com/2026/on-call' },
    ]);
  });

  it('keeps the first AI.maxFeedItems items, cuts long text, and is null for what is not a feed', () => {
    const long = 'word '.repeat(100);
    const many = `<rss><channel><title>T</title>${Array.from({ length: AI.maxFeedItems + 20 }, (_, i) => `<item><title>Item ${i} ${i === 0 ? long : ''}</title><description>${long}</description></item>`).join('')}</channel></rss>`;
    const feed = parseFeed(many)!;
    expect(feed.items).toHaveLength(AI.maxFeedItems);
    expect(feed.items.at(-1)!.title).toBe(`Item ${AI.maxFeedItems - 1}`);
    expect([...feed.items[0]!.title].length).toBeLessThanOrEqual(AI.maxChars.title);
    expect([...feed.items[0]!.description!].length).toBeLessThanOrEqual(AI.maxChars.description);
    expect(parseFeed('<!doctype html><html><head><title>A page</title></head></html>')).toBeNull();
  });

  it('makes ZIP names from titles', () => {
    expect(coverSlug('Ten ways to plan a garden!')).toBe('ten-ways-to-plan-a-garden');
    expect(coverSlug('Café crème, été')).toBe('cafe-creme-ete');
    expect(coverSlug('日本語')).toBe('cover');
  });
});

describe('a bulk job end to end', () => {
  it('makes 25 covers from a CSV: one message each, 1 credit per stored cover, done, emailed once, and a ZIP', async () => {
    const account = await tool2Account('starter');
    const logo = await uploadLogo(account);
    const preset = await makePreset(account, { name: 'Garden blog', style: 'watercolor', palette: ['#2f855a'], logo_id: logo });
    const started = await startJob(account, { preset_id: preset.id, source: { csv: csv(25) }, site_name: 'Garden notes' });
    expect(started).toMatchObject({ status: 'queued', total: 25, source: 'csv', site_name: 'Garden notes', credits_used: 0, zip_url: null });
    expect(started.preset).toMatchObject({ name: 'Garden blog', style: 'watercolor', width: 1200, height: 630, logo: true });
    expect(started.counts).toEqual({ queued: 25, running: 0, done: 0, failed: 0, cancelled: 0 });
    expect(started.items[3]).toMatchObject({ index: 3, status: 'queued', title: 'Garden notes, part 4', description: 'Short text 4', url: 'https://blog.example.com/garden-4', cover: null });

    // One message per item on the bulk-documents queue, of the new kind.
    const sent = account.queue.sent.map((message) => message.body);
    expect(sent).toHaveLength(25);
    expect(sent[0]).toEqual({ kind: 'ai-cover', batchId: started.id, item: 0 });
    expect(sent.map((body) => body.item)).toEqual([...Array(25).keys()]);
    const messages = sent.map((body) => ({ body }));

    const { result } = await consume(account, messages);
    expect(result.explicitAcks).toHaveLength(25);
    expect(result.retryMessages).toEqual([]);
    expect(mockAi.generateCalls).toBe(25);
    // No text of an item reaches the model.
    expect(mockAi.prompts.some((prompt) => /garden notes|part \d|short text/i.test(prompt))).toBe(false);

    const finished = await job(account, started.id as string);
    expect(finished).toMatchObject({ status: 'done', credits_used: 25, counts: { queued: 0, running: 0, done: 25, failed: 0, cancelled: 0 } });
    expect(finished.finished_at).not.toBeNull();
    expect((await usageOf(account.user.id)).used).toBe(25);
    const rows = await ledger(account.user.id);
    expect(rows).toHaveLength(25);
    expect(rows.every((row) => row.template === 'ai-cover' && row.charged_to === 'plan')).toBe(true);
    const cover = finished.items[0].cover as Json;
    expect(cover).toMatchObject({ width: 1200, height: 630 });
    const image = await call(pathOf(cover.url as string), {}, account.bindings);
    expect(image.status).toBe(200);
    const png = await bytesOf(image);
    expect(isPng(png)).toBe(true);
    expect(pngDimensions(png)).toEqual({ width: 1200, height: 630 });
    // Kept like every final cover.
    expect((await first<{ expires_at: number | null }>(env.DB, 'SELECT expires_at FROM ai_assets WHERE id = ?1', cover.id))!.expires_at).toBeNull();

    // One email, with counts only.
    const mails = outbound.emails.filter((mail) => mail.to === account.user.email);
    expect(mails).toHaveLength(1);
    expect(mails[0]!.subject).toBe('Your Link To Card covers are ready');
    expect(mails[0]!.text).toContain('25 covers of 25 were made.');
    expect(mails[0]!.text).not.toContain('Garden notes, part');

    // Delivered again (at least once): nothing is made or charged twice, no second email.
    await consume(account, messages);
    expect(mockAi.generateCalls).toBe(25);
    expect((await usageOf(account.user.id)).used).toBe(25);
    expect(outbound.emails.filter((mail) => mail.to === account.user.email)).toHaveLength(1);

    // The ZIP of every cover, named by position and title.
    const zip = await dash(account, 'GET', `/api/ai/batches/${started.id}/zip`);
    expect(zip.status).toBe(200);
    expect(zip.headers.get('content-type')).toBe('application/zip');
    const archive = await bytesOf(zip);
    expect(Number(zip.headers.get('content-length'))).toBe(archive.byteLength);
    const names = zipNames(archive);
    expect(names).toHaveLength(25);
    expect(names[0]).toBe('001-garden-notes-part-1.png');
    expect(names[24]).toBe('025-garden-notes-part-25.png');
    expect(finished.zip_url).toBe(`${env.APP_URL.replace(/\/+$/, '')}/api/ai/batches/${started.id}/zip`);
  }, 120_000);

  it('works the same with an API key and a JSON list, and lists the account jobs only', async () => {
    const account = await tool2Account('pro');
    const preset = (await (await api(account, 'POST', '/v1/ai/presets', { name: 'Letters', style: 'grain-minimal', size: 'header' })).json()) as Json;
    const started = await startJob(account, { preset_id: preset.id, source: { items: items(2) } }, 'api');
    expect(started.preset).toMatchObject({ size: 'header', width: 1200, height: 400 });
    await consume(account);
    const done = (await (await api(account, 'GET', `/v1/ai/batches/${started.id}`)).json()) as Json;
    expect(done).toMatchObject({ status: 'done', credits_used: 2 });
    expect(done.items[1].cover).toMatchObject({ width: 1200, height: 400 });
    expect(done.zip_url).toContain('/v1/ai/batches/');
    expect((await api(account, 'GET', `/v1/ai/batches/${started.id}/zip`)).status).toBe(200);
    const list = (await (await api(account, 'GET', '/v1/ai/batches')).json()) as { batches: Json[] };
    expect(list.batches.map((batch) => batch.id)).toEqual([started.id]);
    expect(list.batches[0]!.items).toBeUndefined();

    const other = await tool2Account('pro');
    expect((await dash(other, 'GET', `/api/ai/batches/${started.id}`)).status).toBe(404);
    expect((await dash(other, 'GET', `/api/ai/batches/${started.id}/zip`)).status).toBe(404);
    expect(((await (await dash(other, 'GET', '/api/ai/batches')).json()) as { batches: Json[] }).batches).toEqual([]);
    expect((await dash(other, 'POST', '/api/ai/batches', { preset_id: preset.id, source: { items: items(1) } })).status).toBe(404);
  });

  it('refuses a job before storing anything: bad source, unknown preset, no credits, the cap of unfinished jobs', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const refused = async (body: unknown, status: number): Promise<string> => {
      const response = await dash(account, 'POST', '/api/ai/batches', body);
      expect(response.status, JSON.stringify(body).slice(0, 80)).toBe(status);
      return (await errorOf(response)).code;
    };
    expect(await refused({ preset_id: preset.id }, 400)).toBe('invalid_request');
    expect(await refused({ preset_id: preset.id, source: { csv: 'A', items: [] } }, 400)).toBe('invalid_request');
    expect(await refused({ preset_id: preset.id, source: { prompt: 'x' } }, 400)).toBe('invalid_request');
    expect(await refused({ source: { items: items(1) } }, 400)).toBe('invalid_request');
    expect(await refused({ preset_id: 'aip_unknown', source: { items: items(1) } }, 404)).toBe('not_found');
    expect(await refused({ preset_id: preset.id, source: { items: items(1) }, style: 'x' }, 400)).toBe('invalid_request');

    // The cap of unfinished jobs (each of other posts: the same covers would answer the unfinished job, tests/ai-bulk-start.test.ts).
    await startJob(account, { preset_id: preset.id, source: { items: items(1, 'First') } });
    await startJob(account, { preset_id: preset.id, source: { items: items(1, 'Second') } });
    expect(await refused({ preset_id: preset.id, source: { items: items(1, 'Third') } }, 409)).toBe('conflict');
    expect(await first(env.DB, 'SELECT COUNT(*) AS n FROM ai_batches WHERE user_id = ?1', account.user.id)).toEqual({ n: AI.maxActiveBatchesPerAccount });

    // A Starter account with its images used up, a Free account with no top-up.
    const spent = await tool2Account('starter');
    await setUsed(spent.user, 2000);
    const spentPreset = await makePreset(spent);
    const spentResponse = await dash(spent, 'POST', '/api/ai/batches', { preset_id: spentPreset.id, source: { items: items(1) } });
    expect(spentResponse.status).toBe(402);
    expect((await errorOf(spentResponse)).code).toBe('quota_exceeded');
    const free = await tool2Account('free');
    const freePreset = await makePreset(free);
    const freeResponse = await dash(free, 'POST', '/api/ai/batches', { preset_id: freePreset.id, source: { items: items(1) } });
    expect(freeResponse.status).toBe(402);
    expect((await errorOf(freeResponse)).code).toBe('ai_credits_required');
    expect(free.queue.sent).toEqual([]);
    expect(mockAi.generateCalls).toBe(0);
  });
});

describe('credits running out', () => {
  it('pauses the job with paused_no_credits, keeps the rest queued uncharged, and resumes after a top-up', async () => {
    const account = await tool2Account('free');
    await addTopup(account.user.id, 3);
    const preset = await makePreset(account);
    const started = await startJob(account, { preset_id: preset.id, source: { items: items(6) } });
    const messages = account.queue.sent.splice(0).map((sent) => ({ body: sent.body }));
    const { result } = await consume(account, messages);
    expect(result.explicitAcks).toHaveLength(6);

    const paused = await job(account, started.id as string);
    expect(paused).toMatchObject({ status: 'paused_no_credits', credits_used: 3, counts: { queued: 3, running: 0, done: 3, failed: 0, cancelled: 0 } });
    expect(paused.paused).toMatchObject({ reason: 'ai_credits_required' });
    expect(paused.finished_at).toBeNull();
    // The fourth cover was refused before the model was called; the rest waited.
    expect(mockAi.generateCalls).toBe(3);
    expect((await usageOf(account.user.id)).topup_remaining).toBe(0);
    expect((await itemsOf(started.id as string)).map((item) => [item.status, item.attempts])).toEqual([
      ['done', 1],
      ['done', 1],
      ['done', 1],
      ['queued', 0],
      ['queued', 0],
      ['queued', 0],
    ]);
    // No "finished" email for a pause.
    expect(outbound.emails.filter((mail) => mail.to === account.user.email)).toEqual([]);
    // Free covers carry the Free corner mark like every Free render: they are in the ledger as top-up images.
    expect((await ledger(account.user.id)).map((row) => row.charged_to)).toEqual(['topup', 'topup', 'topup']);

    // Still no credit: 402, nothing queued.
    const early = await dash(account, 'POST', `/api/ai/batches/${started.id}/resume`);
    expect(early.status).toBe(402);
    expect(account.queue.sent).toEqual([]);

    await addTopup(account.user.id, 10);
    const resumed = await dash(account, 'POST', `/api/ai/batches/${started.id}/resume`);
    expect(resumed.status).toBe(202);
    expect(await resumed.json()).toMatchObject({ status: 'running', paused: null });
    expect(account.queue.sent.map((sent) => sent.body.item)).toEqual([3, 4, 5]);
    // A job that is not paused cannot be resumed.
    expect((await dash(account, 'POST', `/api/ai/batches/${started.id}/resume`)).status).toBe(409);

    await consume(account);
    const done = await job(account, started.id as string);
    expect(done).toMatchObject({ status: 'done', credits_used: 6, counts: { done: 6 } });
    expect((await usageOf(account.user.id)).topup_remaining).toBe(7);
    expect(outbound.emails.filter((mail) => mail.to === account.user.email)).toHaveLength(1);
  });

  it('a cancelled paused job cancels its waiting covers and keeps the finished ones', async () => {
    const account = await tool2Account('free');
    await addTopup(account.user.id, 1);
    const preset = await makePreset(account);
    const started = await startJob(account, { preset_id: preset.id, source: { items: items(3) } });
    await consume(account);
    expect((await statusOf(started.id as string)).status).toBe('paused_no_credits');
    const cancelled = await dash(account, 'POST', `/api/ai/batches/${started.id}/cancel`);
    expect(cancelled.status).toBe(200);
    expect(await cancelled.json()).toMatchObject({ status: 'cancelled', counts: { done: 1, cancelled: 2, queued: 0 } });
    expect((await dash(account, 'POST', `/api/ai/batches/${started.id}/resume`)).status).toBe(409);
    // Finished: a new job may start, and a late message makes nothing.
    await consume(account, [{ body: { kind: 'ai-cover', batchId: started.id as string, item: 2 } }]);
    expect(mockAi.generateCalls).toBe(1);
  });
});

describe('failed covers', () => {
  it('a model failure is never charged and is retried by the queue settings; the retry is charged once', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const started = await startJob(account, { preset_id: preset.id, source: { items: items(1) } });
    mockAi.failNextGenerate.push('error');
    const first = await consume(account);
    expect(first.retried).toHaveLength(1);
    expect(first.result.retryMessages).toHaveLength(1);
    let [item] = await itemsOf(started.id as string);
    expect(item).toMatchObject({ status: 'queued', attempts: 1, error_code: 'ai_unavailable', credits_used: null });
    expect((await usageOf(account.user.id)).used).toBe(0);

    await consume(account, first.retried);
    [item] = await itemsOf(started.id as string);
    expect(item).toMatchObject({ status: 'done', attempts: 2, error_code: null, credits_used: 1 });
    expect((await usageOf(account.user.id)).used).toBe(1);
  });

  it('gives up after BATCH.maxRowAttempts model failures: the item fails uncharged and the job ends failed', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const started = await startJob(account, { preset_id: preset.id, source: { items: items(1) } });
    let deliveries = account.queue.sent.splice(0).map((sent) => ({ body: sent.body }));
    for (let attempt = 1; attempt <= BATCH.maxRowAttempts; attempt++) {
      mockAi.failNextGenerate.push('timeout');
      deliveries = (await consume(account, deliveries)).retried;
    }
    expect(deliveries).toEqual([]);
    const [item] = await itemsOf(started.id as string);
    expect(item).toMatchObject({ status: 'failed', attempts: BATCH.maxRowAttempts, error_code: 'ai_timeout' });
    expect(await statusOf(started.id as string)).toMatchObject({ status: 'failed' });
    expect((await usageOf(account.user.id)).used).toBe(0);
    const mails = outbound.emails.filter((mail) => mail.to === account.user.email);
    expect(mails.map((mail) => mail.subject)).toEqual(['Your Link To Card covers could not be made']);
    expect(mails[0]!.text).toContain('Nothing was charged for it.');
  });

  it('a refused image fails its item at once, uncharged; the job ends partial', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const started = await startJob(account, { preset_id: preset.id, source: { items: items(2) } });
    mockAi.failNextGenerate.push('flagged');
    const { retried } = await consume(account);
    expect(retried).toEqual([]);
    const rows = await itemsOf(started.id as string);
    expect(rows.map((row) => [row.status, row.error_code])).toEqual([
      ['failed', 'content_flagged'],
      ['done', null],
    ]);
    expect(await job(account, started.id as string)).toMatchObject({ status: 'partial', credits_used: 1, counts: { done: 1, failed: 1 } });
    expect((await job(account, started.id as string)).items[0].error).toMatchObject({ code: 'content_flagged' });
    expect((await usageOf(account.user.id)).used).toBe(1);
    expect(outbound.emails.find((mail) => mail.to === account.user.email)?.subject).toBe('Your Link To Card covers are ready, some could not be made');
  });

  it('the daily budget waits until 00:00 UTC without using up an attempt; the kill switch fails items uncharged', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const started = await startJob(account, { preset_id: preset.id, source: { items: items(2) } });
    const messages = account.queue.sent.splice(0).map((sent) => ({ body: sent.body }));
    const busy = await consume(account, [messages[0]!], { ...account.bindings, AI_DAILY_NEURON_BUDGET: '1' } as typeof account.bindings);
    expect(busy.retried).toHaveLength(1);
    let rows = await itemsOf(started.id as string);
    expect(rows[0]).toMatchObject({ status: 'queued', attempts: 0, error_code: 'ai_busy' });
    expect(mockAi.generateCalls).toBe(0);

    await consume(account, [messages[1]!], { ...account.bindings, AI_ENABLED: 'false' } as typeof account.bindings);
    rows = await itemsOf(started.id as string);
    expect(rows[1]).toMatchObject({ status: 'failed', error_code: 'not_configured' });
    await consume(account, busy.retried);
    expect(await job(account, started.id as string)).toMatchObject({ status: 'partial', credits_used: 1 });
  });

  it('an item made and charged whose consumer died before recording it is found again, not charged twice', async () => {
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const started = await startJob(account, { preset_id: preset.id, source: { items: items(1) } });
    const messages = account.queue.sent.splice(0).map((sent) => ({ body: sent.body }));
    await consume(account, messages);
    const [made] = await itemsOf(started.id as string);
    expect((await usageOf(account.user.id)).used).toBe(1);
    // As if the consumer had died after the charge: the item still claimed, long ago, and the job unfinished.
    await run(env.DB, "UPDATE ai_batch_items SET status = 'running', claimed_at = ?2, asset_id = NULL, credits_used = NULL WHERE batch_id = ?1", started.id, Date.now() - 60 * 60_000);
    await run(env.DB, "UPDATE ai_batches SET status = 'running', finished_at = NULL, notified_at = NULL WHERE id = ?1", started.id);
    await consume(account, messages);
    const [again] = await itemsOf(started.id as string);
    expect(again).toMatchObject({ status: 'done', asset_id: made!.asset_id, credits_used: 1 });
    expect(mockAi.generateCalls).toBe(1);
    expect((await usageOf(account.user.id)).used).toBe(1);
    expect(await ledger(account.user.id)).toHaveLength(1);
  });

  it('an AI cover message for a job that is not there, or with a PDF batch id, is acked without work', async () => {
    const account = await tool2Account('starter');
    const { result } = await consume(account, [{ body: { kind: 'ai-cover', batchId: 'bat_x', item: 0 } as never }, { body: { kind: 'ai-cover', batchId: 'aib_missing', item: 0 } }]);
    expect(result.explicitAcks).toHaveLength(2);
    expect(mockAi.generateCalls).toBe(0);
  });
});

describe('feeds', () => {
  it('makes a job from an RSS feed: titles, descriptions and links of its items, its title as the site name', async () => {
    serveFeeds({ 'https://garden.example.com/feed.xml': () => new Response(rssFeed, { headers: { 'content-type': 'application/rss+xml; charset=utf-8' } }) });
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const started = await startJob(account, { preset_id: preset.id, source: { rss_url: 'https://garden.example.com/feed.xml' } });
    expect(started).toMatchObject({ source: 'rss', source_url: 'https://garden.example.com/feed.xml', total: 3, site_name: 'Green & Quiet Gardens' });
    expect(started.items.map((item: Json) => [item.title, item.url])).toEqual([
      ['Ten ways to plan a garden', 'https://garden.example.com/posts/ten-ways'],
      ['Tomatoes – when to pick them', 'https://garden.example.com/posts/tomatoes'],
      ['Compost in winter', null],
    ]);
    await consume(account);
    expect(await job(account, started.id as string)).toMatchObject({ status: 'done', credits_used: 3 });
  });

  it('an Atom feed, with the site name given by the request', async () => {
    serveFeeds({ 'https://letter.example.com/atom': () => new Response(atomFeed, { headers: { 'content-type': 'application/atom+xml' } }) });
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const started = await startJob(account, { preset_id: preset.id, source: { rss_url: 'https://letter.example.com/atom' }, site_name: 'Letters' });
    expect(started).toMatchObject({ total: 2, site_name: 'Letters' });
  });

  it('refuses a page that is not a feed, a feed without items, a private address and plain http', async () => {
    serveFeeds({
      'https://example.com/page': () => new Response('<!doctype html><title>Hi</title>', { headers: { 'content-type': 'text/html' } }),
      'https://example.com/xml': () => new Response('<?xml version="1.0"?><note>hi</note>', { headers: { 'content-type': 'application/xml' } }),
      'https://example.com/empty': () => new Response('<rss><channel><title>Empty</title></channel></rss>', { headers: { 'content-type': 'application/rss+xml' } }),
      'https://example.com/gone': () => new Response('no', { status: 404 }),
    });
    const account = await tool2Account('starter');
    const preset = await makePreset(account);
    const reasonOf = async (rssUrl: string, status = 422): Promise<unknown> => {
      const response = await dash(account, 'POST', '/api/ai/batches', { preset_id: preset.id, source: { rss_url: rssUrl } });
      expect(response.status, rssUrl).toBe(status);
      return (await errorOf(response)).details?.reason;
    };
    expect(await reasonOf('https://example.com/page')).toBe('not_feed');
    expect(await reasonOf('https://example.com/xml')).toBe('not_feed');
    expect(await reasonOf('https://example.com/empty')).toBe('feed_empty');
    expect(await reasonOf('https://example.com/gone')).toBe('http_error');
    await reasonOf('https://127.0.0.1/feed', 403);
    await reasonOf('http://example.com/feed', 400);
    expect(await first(env.DB, 'SELECT COUNT(*) AS n FROM ai_batches WHERE user_id = ?1', account.user.id)).toEqual({ n: 0 });
  });
});
