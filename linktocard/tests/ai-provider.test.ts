// The provider layer (src/ai/provider.ts, AI-SPEC.md section 1) against a fake Workers AI binding:
// klein-4b takes a multipart form, Mistral the image as a data URL; 3030 is content_flagged, a
// slow call ai_timeout, anything else ai_unavailable. The mock provider and checker (src/ai/mock.ts),
// the output check with its one retry (src/ai/checks.ts) and the upload header reader.
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { assertUploadShape, generateCheckedBackground, readImageHeader } from '../src/ai/checks';
import { MockImageProvider, mockAi } from '../src/ai/mock';
import { WorkersAiChecker, WorkersAiProvider, checkerFor, estimateNeurons, parseCheckAnswer, providerFor, withModelTimeout } from '../src/ai/provider';
import { AI, AI_MODELS } from '../src/config';
import { ApiError } from '../src/lib/errors';
import { encodeRasterJpeg } from '../src/render/engine';
import { encodePng } from '../src/render/png-writer';
import type { AiBinding } from '../src/types';
import { resetAi } from './ai-helpers';
import { captureError, toBase64 } from './helpers';

interface Call {
  model: string;
  inputs: Record<string, unknown>;
  options?: Record<string, unknown>;
}

function fakeBinding(answer: (call: Call) => Promise<unknown>): { binding: AiBinding; calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    binding: {
      run: async (model, inputs, options) => {
        const call = { model, inputs: inputs as Record<string, unknown>, options };
        calls.push(call);
        return answer(call);
      },
    },
  };
}

async function jpeg(width: number, height: number): Promise<Uint8Array> {
  return encodeRasterJpeg({ width, height, pixels: new Uint8Array(width * height * 4).fill(128) });
}

const noBackground = (): void => undefined;
const never = new AbortController().signal;

describe('Workers AI image provider (flux-2-klein-4b)', () => {
  it('sends the prompt, size and seed as a multipart form and stores nothing itself', async () => {
    const image = await jpeg(1216, 640);
    const { binding, calls } = fakeBinding(async () => ({ image: toBase64(image) }));
    const provider = new WorkersAiProvider(binding, 'flux-2-klein-4b');
    const out = await provider.generate({ prompt: 'Background illustration of waves.', width: 1216, height: 640, seed: 42 }, never);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.model).toBe('@cf/black-forest-labs/flux-2-klein-4b');
    const multipart = calls[0]!.inputs.multipart as { body: ReadableStream; contentType: string };
    expect(multipart.contentType).toMatch(/^multipart\/form-data; boundary=/);
    const form = await new Response(multipart.body, { headers: { 'content-type': multipart.contentType } }).formData();
    expect(form.get('prompt')).toBe('Background illustration of waves.');
    expect(form.get('width')).toBe('1216');
    expect(form.get('height')).toBe('640');
    expect(form.get('seed')).toBe('42');
    expect(calls[0]!.options?.signal).toBeInstanceOf(AbortSignal);
    expect(out).toMatchObject({ mime: 'image/jpeg', width: 1216, height: 640, model: '@cf/black-forest-labs/flux-2-klein-4b', estimatedNeurons: 104.2 });
    expect(out.bytes).toEqual(image);
  });

  it('snaps sizes to the model range and sends reference images as input_image_N', async () => {
    const ref = await encodePng({ data: new Uint8Array(32 * 32 * 4).fill(90), width: 32, height: 32 });
    const { binding, calls } = fakeBinding(async () => ({ image: toBase64(await jpeg(256, 1920)) }));
    const out = await new WorkersAiProvider(binding, 'flux-2-klein-4b').generate({ prompt: 'p', width: 100, height: 5000, seed: 1, refs: [ref], refSizes: [{ width: 32, height: 32 }] }, never);
    const multipart = calls[0]!.inputs.multipart as { body: ReadableStream; contentType: string };
    const form = await new Response(multipart.body, { headers: { 'content-type': multipart.contentType } }).formData();
    expect([form.get('width'), form.get('height')]).toEqual(['256', '1920']);
    const sent = form.get('input_image_0') as File;
    expect(new Uint8Array(await sent.arrayBuffer())).toEqual(ref);
    expect(sent.type).toBe('image/png');
    expect(out.estimatedNeurons).toBeCloseTo(104.2 + (32 * 32 * 5.37) / (512 * 512), 2);
  });

  it('keeps schnell for comparison only', () => {
    expect(AI_MODELS['flux-1-schnell'].selectable).toBe(false);
    expect(() => new WorkersAiProvider(fakeBinding(async () => ({})).binding, 'flux-1-schnell')).toThrow(/not selectable/);
    expect(AI.model).toBe('flux-2-klein-4b');
  });

  it('maps 3030 to content_flagged, other failures to ai_unavailable', async () => {
    const flagged = new WorkersAiProvider(fakeBinding(async () => { throw new Error('AiError: 3030: Your output has been flagged. Please choose another prompt / input image combination'); }).binding, 'flux-2-klein-4b');
    const broken = new WorkersAiProvider(fakeBinding(async () => { throw new Error('5000: internal'); }).binding, 'flux-2-klein-4b');
    const empty = new WorkersAiProvider(fakeBinding(async () => ({ image: toBase64(new TextEncoder().encode('not an image')) })).binding, 'flux-2-klein-4b');
    const run = (provider: WorkersAiProvider) => withModelTimeout((signal) => provider.generate({ prompt: 'p', width: 512, height: 512, seed: 1 }, signal));
    await expect(run(flagged)).rejects.toMatchObject({ code: 'content_flagged', status: 422 });
    await expect(run(broken)).rejects.toMatchObject({ code: 'ai_unavailable', status: 502 });
    await expect(run(empty)).rejects.toMatchObject({ code: 'ai_unavailable' });
  });

  it('gives up after AI.timeoutMs with 504 ai_timeout and aborts the call', async () => {
    vi.useFakeTimers();
    try {
      let aborted = false;
      const pending = withModelTimeout(
        (signal) =>
          new Promise<never>(() => {
            signal.addEventListener('abort', () => (aborted = true));
          }),
      );
      const caught = pending.catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(AI.timeoutMs + 1);
      const error = await caught;
      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({ code: 'ai_timeout', status: 504 });
      expect(aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('estimates neurons per started megapixel of output plus input tiles (budget only)', () => {
    const klein = AI_MODELS['flux-2-klein-4b'];
    expect(estimateNeurons(klein, 1216, 640)).toBe(104.2);
    expect(estimateNeurons(klein, 512, 272)).toBe(104.2);
    expect(estimateNeurons(klein, 1024, 1024)).toBe(208.4);
    expect(estimateNeurons(klein, 1216, 640, [{ width: 448, height: 448 }])).toBeCloseTo(104.2 + 4.11, 1);
  });
});

describe('Workers AI output check (Mistral Small 3.1)', () => {
  it('sends the image as a data URL with the fixed question at temperature 0 and reads a fenced answer', async () => {
    const image = await jpeg(64, 64);
    const { binding, calls } = fakeBinding(async () => ({
      response: '```json\n{"readable_text": false, "human_face": false, "person_or_body": false, "brand_logo": false, "document_or_form": false, "nudity": false}\n```',
    }));
    const verdict = await new WorkersAiChecker(binding).inspect({ bytes: image, mime: 'image/jpeg' }, never);
    expect(calls[0]!.model).toBe('@cf/mistralai/mistral-small-3.1-24b-instruct');
    const inputs = calls[0]!.inputs as { messages: { content: { type: string; text?: string; image_url?: { url: string } }[] }[]; temperature: number };
    expect(inputs.temperature).toBe(0);
    expect(inputs.messages[0]!.content[0]).toEqual({ type: 'text', text: AI.outputCheck.question });
    expect(inputs.messages[0]!.content[1]!.image_url!.url).toBe(`data:image/jpeg;base64,${toBase64(image)}`);
    expect(verdict.readable).toBe(true);
    expect(verdict.flags.readable_text).toBe(false);
  });

  it('treats an answer it cannot read as unreadable', () => {
    expect(parseCheckAnswer({ readable_text: true, human_face: false })).toEqual({ readable: true, flags: { readable_text: true, human_face: false } });
    expect(parseCheckAnswer('Sure! {"nudity": false}')).toEqual({ readable: true, flags: { nudity: false } });
    for (const bad of ['no json here', '{"readable_text": "no"}', null, 42, ['x'], '```json\n{broken\n```']) expect(parseCheckAnswer(bad).readable, String(bad)).toBe(false);
  });
});

describe('provider registry and the mock', () => {
  it('picks the provider by AI_PROVIDER', () => {
    expect(providerFor({ AI_PROVIDER: 'mock' })).toBeInstanceOf(MockImageProvider);
    expect(providerFor({ AI_PROVIDER: 'workers-ai', AI: fakeBinding(async () => ({})).binding })).toBeInstanceOf(WorkersAiProvider);
    expect(checkerFor({ AI_PROVIDER: 'workers-ai', AI: fakeBinding(async () => ({})).binding })).toBeInstanceOf(WorkersAiChecker);
    for (const bad of [{ AI_PROVIDER: 'workers-ai' }, { AI_PROVIDER: 'fal' }, {}]) {
      expect(() => providerFor(bad), JSON.stringify(bad)).toThrow(expect.objectContaining({ code: 'not_configured' }));
    }
    // The configuration of this suite (wrangler.toml top-level [vars]).
    expect(env.AI_PROVIDER).toBe('mock');
  });

  it('draws a deterministic image of the requested size from the seed, without the network', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const provider = new MockImageProvider();
    const a = await provider.generate({ prompt: 'p', width: 320, height: 160, seed: 7 }, never);
    const b = await provider.generate({ prompt: 'p', width: 320, height: 160, seed: 7 }, never);
    const c = await provider.generate({ prompt: 'p', width: 320, height: 160, seed: 8 }, never);
    expect(a.bytes).toEqual(b.bytes);
    expect(a.bytes).not.toEqual(c.bytes);
    expect(readImageHeader(a.bytes)).toEqual({ mime: 'image/jpeg', width: 320, height: 160 });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});

describe('generateCheckedBackground', () => {
  beforeEach(() => resetAi());
  afterEach(() => vi.restoreAllMocks());
  const job = { scope: 'account' as const, userId: null, spec: { kind: 'cover' as const, style: 'geometric' as const, motif: 'waves' as const, layout: 'left' as const, palette: [] }, width: 256, height: 256 };

  it('retries once with a new seed when the check refuses the first image', async () => {
    mockAi.nextCheckAnswers.push({ readable_text: true });
    const out = await generateCheckedBackground(env, noBackground, job, Date.now());
    expect(out.attempts).toBe(2);
    expect(mockAi.generateCalls).toBe(2);
    expect(mockAi.checkCalls).toBe(2);
  });

  it('answers 422 unclean_output after a second refusal; an unreadable answer is a refusal', async () => {
    mockAi.nextCheckAnswers.push({ human_face: true }, 'unreadable');
    expect(await captureError(() => generateCheckedBackground(env, noBackground, job, Date.now()))).toMatch(/did not pass our image check/);
    expect(mockAi.generateCalls).toBe(2);
    mockAi.reset();
    for (const flag of AI.outputCheck.rejectWhen) {
      mockAi.nextCheckAnswers.push({ [flag]: true }, { [flag]: true });
      await expect(generateCheckedBackground(env, noBackground, job, Date.now())).rejects.toMatchObject({ code: 'unclean_output', status: 422 });
    }
  });

  it('does not check or retry a refused (3030) generation', async () => {
    mockAi.failNextGenerate.push('flagged');
    await expect(generateCheckedBackground(env, noBackground, job, Date.now())).rejects.toMatchObject({ code: 'content_flagged' });
    expect(mockAi.generateCalls).toBe(1);
    expect(mockAi.checkCalls).toBe(0);
  });
});

describe('upload shape', () => {
  it('reads PNG and JPEG sizes from the header and refuses the rest', async () => {
    const png = await encodePng({ data: new Uint8Array(20 * 10 * 4).fill(1), width: 20, height: 10 });
    expect(readImageHeader(png)).toEqual({ mime: 'image/png', width: 20, height: 10 });
    expect(readImageHeader(await jpeg(33, 17))).toEqual({ mime: 'image/jpeg', width: 33, height: 17 });
    expect(readImageHeader(new TextEncoder().encode('GIF89a......'))).toBeNull();
    expect(readImageHeader(png.slice(0, 12))).toBeNull();
    expect(() => assertUploadShape(new TextEncoder().encode('<svg/>'), 'logo')).toThrow(expect.objectContaining({ code: 'upload_refused' }));
    const big = await encodePng({ data: new Uint8Array(1025 * 2 * 4), width: 1025, height: 2 });
    expect(() => assertUploadShape(big, 'logo')).toThrow(expect.objectContaining({ details: expect.objectContaining({ reason: 'too_many_pixels' }) }));
    const tooManyBytes = new Uint8Array(AI.uploads.maxLogoBytes + 1);
    tooManyBytes.set(png);
    expect(() => assertUploadShape(tooManyBytes, 'logo')).toThrow(expect.objectContaining({ details: expect.objectContaining({ reason: 'too_large' }) }));
    expect(assertUploadShape(png, 'reference')).toEqual({ mime: 'image/png', width: 20, height: 10 });
  });
});
