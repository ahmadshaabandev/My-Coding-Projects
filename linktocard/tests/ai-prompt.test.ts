// The image prompt (src/ai/prompt.ts, AI-SPEC.md section 2): made only of our own words (the enums
// and fixed phrases of AI in src/config.ts) and validated #rrggbb colours. No field of any request
// (title, description, site name, URL, a stored check's page text, an upload's file name) can reach
// the prompt string: proved here word by word, and end to end through every AI route.
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockAi } from '../src/ai/mock';
import { buildPrompt, colourName, parseLayout, parseMotif, parsePalette, parseStyle, resolveMotif } from '../src/ai/prompt';
import { AI, AI_LAYOUTS, AI_MOTIFS, AI_STYLES } from '../src/config';
import { ApiError } from '../src/lib/errors';
import { encodePng } from '../src/render/png-writer';
import { COVER_PREVIEW, QR_PREVIEW, addTopup, mockOutbound, postAccount, postTool, resetAi, storeCheck } from './ai-helpers';
import { ORIGIN, call, createUser, sessionCookieFor } from './app-helpers';

/** Every word our prompt may contain: the fixed phrases of AI and buildPrompt's own frame. */
function vocabulary(): Set<string> {
  const texts = [
    ...Object.values(AI.styles),
    ...Object.values(AI.motifs),
    ...Object.values(AI.layouts),
    AI.qrLayout,
    AI.negativeSuffix,
    'Background illustration of. Style: Colours: Composition: a harmonious, calm colour palette a colour palette of',
    'dark light grey black white red orange yellow lime green teal blue purple pink',
  ];
  return new Set(texts.flatMap((text) => text.toLowerCase().match(/[a-z]+/g) ?? []));
}

const HEX_WORDS = /#[0-9a-f]{6}/g;

function wordsOf(prompt: string): string[] {
  return prompt.replace(HEX_WORDS, ' ').toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

describe('buildPrompt', () => {
  it('uses only words of the fixed vocabulary, for every style, motif, layout and kind', () => {
    const allowed = vocabulary();
    const palettes = [[], ['#1d4ed8'], ['#ffffff', '#000000', '#7f7f7f'], ['#f59e0b', '#14532d', '#ec4899']];
    let built = 0;
    for (const kind of ['cover', 'qr'] as const) {
      for (const style of AI_STYLES) {
        for (const motif of AI_MOTIFS) {
          for (const layout of AI_LAYOUTS) {
            const palette = palettes[built % palettes.length]!;
            const prompt = buildPrompt({ kind, style, motif, layout, palette });
            for (const word of wordsOf(prompt)) expect(allowed.has(word), `"${word}" in: ${prompt}`).toBe(true);
            for (const hex of prompt.match(HEX_WORDS) ?? []) expect(palette).toContain(hex);
            expect(prompt.endsWith(AI.negativeSuffix)).toBe(true);
            built++;
          }
        }
      }
    }
    expect(built).toBe(2 * AI_STYLES.length * AI_MOTIFS.length * AI_LAYOUTS.length);
  });

  it('refuses anything that is not an enum value or a #rrggbb colour', () => {
    const ok = { kind: 'cover' as const, style: 'geometric' as const, motif: 'waves' as const, layout: 'left' as const, palette: [] };
    expect(() => buildPrompt({ ...ok, style: 'a photo of a person' as never })).toThrow();
    expect(() => buildPrompt({ ...ok, motif: 'logo of Nike' as never })).toThrow();
    expect(() => buildPrompt({ ...ok, layout: 'top' as never })).toThrow();
    expect(() => buildPrompt({ ...ok, palette: ['red'] })).toThrow();
    expect(() => buildPrompt({ ...ok, palette: ['#ff0000', '#00ff00', '#0000ff', '#ffffff'] })).toThrow();
  });

  it('parses the request fields strictly', () => {
    expect(parseStyle('watercolor')).toBe('watercolor');
    expect(() => parseStyle('Watercolor')).toThrow(ApiError);
    expect(parseMotif(undefined)).toBe('auto');
    expect(parseMotif('stars')).toBe('stars');
    expect(() => parseMotif('a cat')).toThrow(ApiError);
    expect(parseLayout(undefined)).toBe('left');
    expect(() => parseLayout('right')).toThrow(ApiError);
    expect(parsePalette(['#1D4ED8', '#abcdef'])).toEqual(['#1d4ed8', '#abcdef']);
    for (const bad of [['#12345'], ['#1234567'], ['rgb(0,0,0)'], ['#1d4ed8;text'], 'red', [1], ['#a', '#b', '#c', '#d']]) {
      expect(() => parsePalette(bad), JSON.stringify(bad)).toThrow(ApiError);
    }
  });

  it('names colours in plain words', () => {
    expect(colourName('#000000')).toBe('black');
    expect(colourName('#ffffff')).toBe('white');
    expect(colourName('#808080')).toBe('grey');
    expect(colourName('#1d4ed8')).toBe('blue');
    expect(colourName('#14532d')).toBe('dark green');
    expect(colourName('#fde68a')).toBe('light yellow');
    expect(colourName('#dc2626')).toBe('red');
  });

  it('motif "auto" maps title words to a motif id, never passing the title on', () => {
    expect(resolveMotif('auto', 'Our favourite coffee shops in Lisbon')).toBe('coffee-beans');
    expect(resolveMotif('auto', 'Ten ways to plan a garden')).toBe('leaves');
    expect(resolveMotif('auto', 'Shipping an API in a weekend')).toBe('circuits');
    // A short stem must be the whole word: "aid" is not "ai".
    expect(resolveMotif('auto', 'First aid basics')).toBe(AI.defaultMotif);
    expect(resolveMotif('auto', '')).toBe(AI.defaultMotif);
    expect(resolveMotif('waves', 'coffee')).toBe('waves');
    const prompt = buildPrompt({ kind: 'cover', style: 'bold-flat', motif: resolveMotif('auto', 'Our favourite coffee shops'), layout: 'left', palette: [] });
    expect(prompt).not.toMatch(/favourite|shops/i);
  });
});

describe('no request text reaches the model', () => {
  beforeEach(() => {
    resetAi();
    mockOutbound();
  });
  afterEach(() => vi.restoreAllMocks());

  it('through every AI route that generates', async () => {
    const canaries = {
      title: 'Zqxtitle canary',
      description: 'Zqxdescription canary',
      site: 'Zqxsite canary',
      host: 'zqxhost.example.com',
      checkTitle: 'Zqxchecktitle',
      checkDescription: 'Zqxcheckdescription',
      checkSite: 'Zqxchecksite',
      file: 'zqxfile-name.png',
      qrPath: 'zqxqrpath',
    };
    const check = await storeCheck({ url: `https://${canaries.host}/zqxcheckpage`, title: canaries.checkTitle, description: canaries.checkDescription, siteName: canaries.checkSite });

    // Free previews: typed text, and text from a stored check.
    expect((await postTool(COVER_PREVIEW, { title: canaries.title, description: canaries.description, site_name: canaries.site, url: `https://${canaries.host}/a`, style: 'geometric', turnstile_token: 't' })).status).toBe(200);
    expect((await postTool(COVER_PREVIEW, { check_id: check, style: 'watercolor', motif: 'auto', turnstile_token: 't' })).status).toBe(200);
    expect((await postTool(QR_PREVIEW, { url: `https://${canaries.host}/${canaries.qrPath}`, style: 'neon-night', turnstile_token: 't' })).status).toBe(200);

    // The account routes: a logo with a telling file name, then a cover and a QR code.
    const user = await createUser('starter');
    const cookie = await sessionCookieFor(user.id);
    await addTopup(user.id, 5);
    const png = await encodePng({ data: new Uint8Array(64 * 32 * 4).fill(200), width: 64, height: 32 });
    const form = new FormData();
    form.append('file', new File([png], canaries.file, { type: 'image/png' }));
    form.append('purpose', 'logo');
    form.append('rights_confirmed', 'true');
    const upload = await call('/api/ai/uploads', { method: 'POST', headers: { cookie, origin: ORIGIN }, body: form });
    expect(upload.status).toBe(200);
    const logoId = ((await upload.json()) as { id: string }).id;
    const cover = await postAccount({ cookie }, 'covers', { title: canaries.title, description: canaries.description, site_name: canaries.site, style: 'paper-cut', logo_id: logoId, size: 'header' });
    expect(cover.status).toBe(200);
    expect((await postAccount({ cookie }, 'qr', { url: `https://${canaries.host}/${canaries.qrPath}`, style: 'bold-flat' })).status).toBe(200);

    expect(mockAi.prompts.length).toBe(5);
    const sent = mockAi.prompts.join('\n').toLowerCase();
    for (const canary of Object.values(canaries)) expect(sent, canary).not.toContain(canary.toLowerCase());
    expect(sent).not.toContain('zqx');
    // The stored file name is not kept either.
    const row = await env.DB.prepare('SELECT meta FROM ai_assets WHERE id = ?1').bind(logoId).first<{ meta: string }>();
    expect(row?.meta).not.toContain('zqx');
  });
});
