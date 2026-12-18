// Helpers for the Tool 2 tests (brand presets, bulk covers, signed cover URLs: tests/ai-presets,
// tests/ai-batches, tests/ai-signed-cover). The mock AI provider and the mocked outbound fetch of
// tests/ai-helpers.ts apply. Queue messages go to recordingQueue() (tests/batch-helpers.ts), never
// to the pool's real local queue, and are delivered by calling the Worker's own queue() handler.
import { createExecutionContext, createMessageBatch, getQueueResult, type QueueResult } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import worker from '../src/index';
import { encodePng } from '../src/render/png-writer';
import type { AiBatchQueueMessage, BatchQueueMessage, Env, UserRow } from '../src/types';
import { ORIGIN, apiKeyFor, bearer, call, createUser, sessionCookieFor } from './app-helpers';
import { QUEUE_NAME, recordingQueue } from './batch-helpers';

export type Json = Record<string, any>;
export type AiQueue = ReturnType<typeof recordingQueue<AiBatchQueueMessage>>;

export interface Tool2Account {
  user: UserRow;
  cookie: string;
  key: string;
  queue: AiQueue;
  /** The Worker's bindings with this account's recording queue. */
  bindings: Env;
}

export async function tool2Account(plan: 'free' | 'starter' | 'pro' = 'starter', overrides: Partial<Env> = {}): Promise<Tool2Account> {
  const user = await createUser(plan);
  const queue = recordingQueue<AiBatchQueueMessage>();
  return {
    user,
    cookie: await sessionCookieFor(user.id),
    key: (await apiKeyFor(user.id)).secret,
    queue,
    bindings: { ...env, BATCH_QUEUE: queue as unknown as Queue<BatchQueueMessage | AiBatchQueueMessage>, ...overrides } as Env,
  };
}

/** A dashboard request (session cookie, same origin, JSON). */
export function dash(account: Pick<Tool2Account, 'cookie' | 'bindings'>, method: string, path: string, body?: unknown): Promise<Response> {
  const headers: Record<string, string> = { origin: ORIGIN, cookie: account.cookie };
  if (body !== undefined) headers['content-type'] = 'application/json';
  return call(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, account.bindings);
}

/** An API request (API key, JSON). */
export function api(account: Pick<Tool2Account, 'key' | 'bindings'>, method: string, path: string, body?: unknown): Promise<Response> {
  const headers: Record<string, string> = bearer(account.key);
  if (body !== undefined) headers['content-type'] = 'application/json';
  return call(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, account.bindings);
}

export const PRESET = { name: 'Blog', style: 'soft-gradient', palette: ['#1d4ed8', '#f59e0b'], motif: 'auto', layout: 'left', size: 'cover' };

export async function makePreset(account: Tool2Account, body: Json = PRESET): Promise<Json> {
  const response = await dash(account, 'POST', '/api/ai/presets', body);
  if (response.status !== 201) throw new Error(`preset not created: ${response.status} ${await response.text()}`);
  return (await response.json()) as Json;
}

/** A checked logo upload of the account (the mock checker passes it); its id. */
export async function uploadLogo(account: Tool2Account): Promise<string> {
  const png = await encodePng({ data: new Uint8Array(120 * 40 * 4).fill(255), width: 120, height: 40 });
  const form = new FormData();
  form.append('file', new Blob([png], { type: 'image/png' }), 'logo.png');
  form.append('purpose', 'logo');
  form.append('rights_confirmed', 'true');
  const response = await call('/api/ai/uploads', { method: 'POST', headers: { cookie: account.cookie, origin: ORIGIN }, body: form }, account.bindings);
  if (response.status !== 200) throw new Error(`upload failed: ${response.status} ${await response.text()}`);
  return ((await response.json()) as { id: string }).id;
}

/** n titled items of a JSON list. */
export function items(n: number, prefix = 'Post'): Json[] {
  return Array.from({ length: n }, (_, i) => ({ title: `${prefix} number ${i + 1}`, description: `About post ${i + 1}.`, url: `https://blog.example.com/p/${i + 1}` }));
}

/** A CSV of n rows with a header. */
export function csv(n: number): string {
  const rows = Array.from({ length: n }, (_, i) => `"Garden notes, part ${i + 1}",Short text ${i + 1},https://blog.example.com/garden-${i + 1}`);
  return ['title,description,url', ...rows].join('\r\n');
}

export interface Delivery {
  body: AiBatchQueueMessage;
  attempts?: number;
}

/**
 * One queue() invocation of the Worker with these messages (all the queue recorded by default,
 * which are then taken off it). Answers the platform's view and the retried messages, with their
 * next delivery's attempt number, ready to deliver again.
 */
export async function consume(account: Pick<Tool2Account, 'queue' | 'bindings'>, deliveries?: Delivery[], bindings: Env = account.bindings): Promise<{ result: QueueResult; retried: Delivery[] }> {
  const list: Delivery[] = deliveries ?? account.queue.sent.splice(0).map((sent) => ({ body: sent.body }));
  const batch = createMessageBatch<AiBatchQueueMessage>(
    QUEUE_NAME,
    list.map((delivery, i) => ({ id: `m${i}`, timestamp: new Date(), attempts: delivery.attempts ?? 1, body: delivery.body })),
  );
  const ctx = createExecutionContext();
  await worker.queue!(batch as MessageBatch<BatchQueueMessage | AiBatchQueueMessage>, bindings, ctx);
  const result = await getQueueResult(batch, ctx);
  const retried = result.retryMessages.map(({ msgId }) => {
    const at = Number(msgId.slice(1));
    return { body: list[at]!.body, attempts: (list[at]!.attempts ?? 1) + 1 };
  });
  return { result, retried };
}

/** The names of a ZIP's entries, from its central directory. */
export function zipNames(bytes: Uint8Array): string[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('no end of central directory');
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const names: string[] = [];
  for (let i = 0; i < count; i++) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('bad central directory');
    const nameLength = view.getUint16(at + 28, true);
    const extra = view.getUint16(at + 30, true);
    const comment = view.getUint16(at + 32, true);
    names.push(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength)));
    at += 46 + nameLength + extra + comment;
  }
  return names;
}
