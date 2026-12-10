// The game pages (round 1 of 2026-12-10, owner-approved: a Roblox game icon and thumbnail maker and Fortnite island
// thumbnails on the cover's pipeline; "Credits as you proposed: icon 1, 1080p 2"; "Original art only, block brand and
// character names"). What this file holds them to:
//   - they are built only with the site feature "ai", listed in the tools hub and the home page's AI images column, and
//     in sitemap.xml where the AI pages are indexed (production since deploy 3), with "Not affiliated with ..." and no
//     logo or other picture of their own;
//   - every number they print comes from AI_GAME_SIZES in src/config.ts (sizes and credits), through the ai tokens;
//   - their script's sentences are the cover page's (ai-cover.js), built the same way with the image's noun: for the
//     noun "cover" and one credit they are the cover page's word for word; the paid button's labels are the exception,
//     as "Make the thumbnail (2 credits)" did not fit the form card at 320 px (review of round 1): each label is
//     measured against the card;
//   - the script drives the form on the fake DOM: the labels of each size, the body it sends to POST /api/ai/game-images
//     with a request_ref, the made image in a frame of its shape, the server's sentence for a block that cannot be paid
//     and for a blocked name;
//   - the dashboard's AI tab names a game image by its size and says what each size costs.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { textWidth } from '../../src/charts/text';
import { AI, AI_GAME_SIZES, AI_GAMES } from '../../src/config';
import { aiSiteTokens } from '../../scripts/ai-site-tokens';
import { renderSite, type RenderedSite } from '../../scripts/build-site';
import { type FakeElement, type FetchAnswer, FakePage, settle } from './helpers/fake-dom';
import { DEPLOY_2_BUILD_ENV, PRODUCTION_BUILD_ENV } from './helpers/production-switches';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const JS = join(ROOT, 'site/public/assets/js');
const NOW = new Date('2026-12-10T12:00:00Z');
const APP = 'https://linktocard.com';

interface Problem {
  title: string;
  message: string;
  action?: { text: string; href: string };
}
interface GameScript {
  PAGES: Record<string, string>;
  chargeNote(count: number, noun: string, made?: { count: number; noun: string } | null): string;
  readyStatus(count: number, noun: string): string;
  submitLabel(count: number, signedIn: boolean, made: boolean): string;
  LOOKING_LABEL: string;
  MAKING_LABEL: string;
  lookingNote(until: string | null, why: string | null, noun: string): string;
  foundNote(count: number, noun: string): string;
  earlierFoundNote(count: number, noun: string): string;
  lostProblem(count: number, noun: string, shown?: string | null): Problem;
  severalProblem(images: Array<{ credits_used: number }>, noun: string, shown?: string | null): Problem;
  withoutStyleAdvice<T>(problem: T): T;
  start(main: FakeElement): Promise<void>;
}
interface CoverScript {
  chargeNote(count: number, made: boolean): string;
  readyStatus(count: number): string;
  submitLabel(count: number, signedIn: boolean, made: boolean): string;
  lookingNote(until: string | null, why: string | null): string;
  foundNote(count: number): string;
  earlierFoundNote(count: number): string;
  lostProblem(count: number, earlier?: boolean): Problem;
  severalProblem(images: Array<{ credits_used: number }>, earlier?: boolean): Problem;
}

const gameScript = (await import(join(JS, 'ai-game.js'))) as GameScript;
const coverScript = (await import(join(JS, 'ai-cover.js'))) as CoverScript;
const tools = (await import(join(JS, 'ai-tools.js'))) as {
  gameRequest(values: Record<string, unknown>, game: string, max: number): Record<string, unknown>;
  describeAiError(status: number, body: unknown): Problem & { code: string | null; field?: string };
  heldUntilText(heldUntil: unknown): string;
  RUNNING_HOLD_TEXT: string;
};
const dashboard = (await import(join(JS, 'dashboard/ai.js'))) as {
  costLine(ai: unknown): string;
  kindLabel(asset: unknown): string;
  creditLine(asset: unknown): string | null;
};

const production = renderSite({ env: { ...PRODUCTION_BUILD_ENV }, now: NOW });
const stagingNoIndex = renderSite({ env: { ...PRODUCTION_BUILD_ENV, SITE_AI_INDEX: 'off' }, now: NOW });
const withPreviews = renderSite({ env: { ...PRODUCTION_BUILD_ENV, SITE_AI_FREE_PREVIEWS: 'on' }, now: NOW });
const beforeDeploy3 = renderSite({ env: { ...DEPLOY_2_BUILD_ENV }, now: NOW });
const plain = renderSite({ env: {}, now: NOW });

const PAGES = { roblox: 'tools/roblox-thumbnail-maker.html', fortnite: 'tools/fortnite-thumbnail-maker.html' } as const;
const DISCLAIMER = { roblox: 'Not affiliated with Roblox.', fortnite: 'Not affiliated with Epic Games.' } as const;
type Game = keyof typeof PAGES;

const htmlOf = (site: RenderedSite, outPath: string): string => {
  const found = site.pages.find((entry) => entry.outPath === outPath);
  if (!found) throw new Error(`${outPath} is not built`);
  return found.html;
};
const ENTITIES: Record<string, string> = { times: '×', nbsp: ' ', rsquo: '’', hellip: '…' };
const text = (html: string): string =>
  html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(times|nbsp|rsquo|hellip);/g, (_match, name: string) => ENTITIES[name] ?? '')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
const mainOf = (html: string): string => html.slice(html.indexOf('<main'), html.indexOf('</main>'));
const credits = (count: number): string => `${count} ${count === 1 ? 'credit' : 'credits'}`;

describe('the game pages are AI pages, built only with "ai"', () => {
  it('are built in production (indexed, in sitemap.xml), noindex and out of the sitemap without SITE_AI_INDEX, and absent without "ai"', () => {
    for (const [game, outPath] of Object.entries(PAGES) as Array<[Game, string]>) {
      const url = `/${outPath.replace(/\.html$/, '')}`;
      expect(htmlOf(production, outPath), game).not.toContain('noindex');
      expect(production.sitemap, game).toContain(`${url}</loc>`);
      expect(htmlOf(stagingNoIndex, outPath), game).toContain('noindex');
      expect(stagingNoIndex.sitemap, game).not.toContain(`${url}</loc>`);
      for (const site of [beforeDeploy3, plain]) {
        expect(site.pages.some((entry) => entry.outPath === outPath), game).toBe(false);
        expect(site.sitemap, game).not.toContain(url);
      }
      expect(gameScript.PAGES[game]).toBe(url);
    }
    // Their script is published with "ai" only.
    expect(production.pages.some((entry) => entry.html.includes('/assets/js/ai-game.js'))).toBe(true);
    for (const site of [beforeDeploy3, plain]) expect(site.pages.some((entry) => entry.html.includes('ai-game.js'))).toBe(false);
  });

  it('are listed in the tool hub (the home page\'s AI images column, from site/tools.catalog.ts) with the other AI tools', () => {
    const html = htmlOf(production, 'index.html');
    const column = /<section class="tool-col" data-col="ai"[^>]*>([\s\S]*?)<\/section>/.exec(html)?.[1] ?? '';
    for (const id of ['roblox-thumbnail-maker', 'fortnite-thumbnail-maker']) expect(column, id).toContain(`href="/tools/${id}" data-tool="${id}" data-chip="ai"`);
    // /tools has an AI images block only in a build with free previews, and its intro says "Free previews", which the
    // game pages do not have: they are not added to it (see the report of round 1).
    expect(htmlOf(production, 'tools.html')).not.toContain('thumbnail-maker');
  });

  it('say they are not affiliated, and show no logo or picture of their own (the only image is the made one, empty until then)', () => {
    for (const [game, outPath] of Object.entries(PAGES) as Array<[Game, string]>) {
      const html = htmlOf(production, outPath);
      const main = mainOf(html);
      expect(text(main), game).toContain(DISCLAIMER[game]);
      expect(html, game).toMatch(new RegExp(`<meta name="description" content="[^"]*${DISCLAIMER[game].replace('.', '\\.')}"`));
      expect([...main.matchAll(/<img\b[^>]*>/g)].map((tag) => tag[0]), game).toEqual(['<img id="ai-image" alt="" hidden>']);
      expect(main, game).not.toMatch(/<svg\b|<picture\b|background-image|url\(/i);
    }
  });
});

describe('/docs/ai-images speaks of the game images too (review of round 1; each changed sentence not approved yet)', () => {
  for (const [name, site] of [['production', production], ['with free previews', withPreviews]] as const) {
    it(`${name}: the kinds of picture, the game pages among the ways, the composition of a game icon and of an untitled game image, and what is kept`, () => {
      // text() leaves a space where a link ends: taken out before a comma or semicolon.
      const docs = text(mainOf(htmlOf(site, 'docs/ai-images.html'))).replace(/ ([,;])/g, '$1');
      expect(docs).not.toContain('three kinds of picture');
      // Round 2 of 2026-12-10 adds the Roblox clothing templates to these sentences (tests/node/roblox-clothing-site.test.ts).
      expect(docs).toContain('The AI image tools make an Open Graph cover for a page, a newsletter header, a QR code for a link, game icons and thumbnails, and Roblox shirt and pants templates.');
      expect(docs).toContain('There are six ways to use them:');
      expect(docs).toContain('the Roblox thumbnail maker and the Fortnite thumbnail maker, signed in, for game icons and thumbnails (only on these pages);');
      const html = htmlOf(site, 'docs/ai-images.html');
      for (const path of Object.values(gameScript.PAGES)) expect(html, path).toContain(`href="${path}"`);
      expect(docs).toContain(
        "It is asked for a calm, empty area where the text goes (for a game icon or a game image without a title, for a picture that fills the whole image: an icon’s text reads by a soft shadow behind it; for a clothing template, for an even, all-over print that our renderer cuts into the template’s regions), and for no text, letters, numbers, logos, watermarks, people, faces, hands, bodies, documents, forms or screens.",
      );
      expect(docs).toContain('Full-size covers, headers, QR codes, game icons, game thumbnails and clothing templates: until you delete them');
    });
  }

  it('what the sentences rest on: a game icon and an untitled game image are asked for one scene that fills the frame, an icon\'s text has a soft shadow, and a game image is kept like a cover', () => {
    expect(AI.gamePrompt.full).toContain('the scene fills the whole frame');
    for (const layout of ['left', 'center'] as const) expect(AI.gamePrompt.icon[layout], layout).toContain('one continuous scene fills the whole frame');
    const compose = readFileSync(join(ROOT, 'src/ai/compose.ts'), 'utf8');
    expect(compose).toContain("return size !== 'icon';");
    expect(compose).toContain('hasScrim(input.size) ? {} : { textShadow: ICON_TEXT_SHADOW }');
    const service = readFileSync(join(ROOT, 'src/ai/service.ts'), 'utf8');
    expect(service).toContain('{ tool: size, scenes: resolveGameScenes(title), untitled: title === null,');
    expect(readFileSync(join(ROOT, 'src/ai/prompt.ts'), 'utf8')).toContain('if (spec.untitled) return AI.gamePrompt.full;');
  });
});

describe('every number comes from AI_GAME_SIZES', () => {
  const tokens = aiSiteTokens();
  const { icon, thumbnail } = AI_GAME_SIZES;

  it('the ai tokens are the sizes and credits of src/config.ts', () => {
    expect([tokens['ai.iconWidth'], tokens['ai.iconHeight'], tokens['ai.iconCreditsText']]).toEqual([String(icon.width), String(icon.height), credits(icon.credits)]);
    expect([tokens['ai.thumbnailWidth'], tokens['ai.thumbnailHeight'], tokens['ai.thumbnailCreditsText']]).toEqual([String(thumbnail.width), String(thumbnail.height), credits(thumbnail.credits)]);
    expect(AI_GAMES).toEqual({ roblox: ['icon', 'thumbnail'], fortnite: ['thumbnail'] });
  });

  it('the Roblox page: both sizes with their credits, the thumbnail chosen first', () => {
    const main = text(mainOf(htmlOf(production, PAGES.roblox)));
    expect(main).toContain(`${credits(icon.credits)} per icon, ${credits(thumbnail.credits)} per thumbnail`);
    expect(main).toContain(
      `Making the image needs an account: the ${icon.width} × ${icon.height} game icon costs ${credits(icon.credits)}, the ${thumbnail.width} × ${thumbnail.height} thumbnail ${credits(thumbnail.credits)}. ${tokens['ai.paidByText']}`,
    );
    expect(main).toContain(`Thumbnail, ${thumbnail.width} × ${thumbnail.height} (${credits(thumbnail.credits)})`);
    expect(main).toContain(`Game icon, ${icon.width} × ${icon.height} (${credits(icon.credits)})`);
    expect(main).toContain(`Make one (${credits(thumbnail.credits)})`);
    expect(main).toContain('Optional. Some names of games, brands and characters are refused.');
    expect(htmlOf(production, PAGES.roblox)).toMatch(/<input type="radio" name="size" value="thumbnail" checked autocomplete="off">/);
  });

  it('no style or motif control, and no words for one (a game image has its own prompt: AI.gamePrompt)', () => {
    for (const outPath of Object.values(PAGES)) {
      const html = htmlOf(production, outPath);
      const main = mainOf(html);
      expect(main, outPath).not.toMatch(/name="(?:style|motif)"/);
      expect(text(main), outPath).not.toMatch(/\b(?:style|motif)\b/i);
      expect(html, outPath).toMatch(/<meta name="description" content="[^"]*An AI model draws original art in the colours you choose, /);
      for (const name of ['title', 'palette', 'layout']) expect(main, `${outPath} ${name}`).toContain(name === 'palette' ? 'id="ai-palette"' : `name="${name}"`);
    }
    expect(text(mainOf(htmlOf(production, PAGES.roblox)))).toContain(`Choose a size and up to ${AI.maxPaletteColours} colours. An AI model draws original art,`);
    expect(text(mainOf(htmlOf(production, PAGES.fortnite)))).toContain(`Choose up to ${AI.maxPaletteColours} colours. An AI model draws original art,`);
  });

  it('the Fortnite page: the thumbnail only, as a hidden size', () => {
    const html = mainOf(htmlOf(production, PAGES.fortnite));
    const main = text(html);
    expect(main).toContain(`${credits(thumbnail.credits)} per thumbnail`);
    expect(main).toContain(`Making the image needs an account: the ${thumbnail.width} × ${thumbnail.height} thumbnail costs ${credits(thumbnail.credits)}. ${tokens['ai.paidByText']}`);
    expect(main).toContain(`Make one (${credits(thumbnail.credits)})`);
    expect(main).not.toMatch(/\bicon\b/i);
    expect(html).toContain('<input type="hidden" name="size" value="thumbnail">');
  });
});

describe('the script\'s sentences are the cover page\'s, with the image\'s noun', () => {
  it('for the noun "cover" they are the cover page\'s word for word', () => {
    for (const count of [1, 2]) {
      expect(gameScript.chargeNote(count, 'cover')).toBe(coverScript.chargeNote(count, false));
      expect(gameScript.chargeNote(count, 'cover', { count, noun: 'cover' })).toBe(coverScript.chargeNote(count, true));
      expect(gameScript.readyStatus(count, 'cover')).toBe(coverScript.readyStatus(count));
      expect(gameScript.foundNote(count, 'cover')).toBe(coverScript.foundNote(count));
      expect(gameScript.earlierFoundNote(count, 'cover')).toBe(coverScript.earlierFoundNote(count));
      expect(gameScript.lostProblem(count, 'cover')).toEqual(coverScript.lostProblem(count));
      expect(gameScript.lostProblem(count, 'cover', 'cover')).toEqual(coverScript.lostProblem(count, true));
    }
    for (const why of [null, 'open', 'refused']) {
      expect(gameScript.lookingNote(null, why, 'cover')).toBe(coverScript.lookingNote(null, why));
      expect(gameScript.lookingNote('12:05 PM', why, 'cover')).toBe(coverScript.lookingNote('12:05 PM', why));
    }
    const two = [{ credits_used: 1 }, { credits_used: 1 }];
    expect(gameScript.severalProblem(two, 'cover')).toEqual(coverScript.severalProblem(two));
    expect(gameScript.severalProblem(two, 'cover', 'cover')).toEqual(coverScript.severalProblem(two, true));
  });

  it('for a thumbnail and an icon (each sentence verbatim: not approved yet)', () => {
    expect(gameScript.chargeNote(2, 'thumbnail')).toBe('2 credits are used once the thumbnail is made. Opening or downloading it is free.');
    expect(gameScript.chargeNote(1, 'icon', { count: 2, noun: 'thumbnail' })).toBe('Your thumbnail is made and 2 credits were used. Opening or downloading it is free. Each new icon uses 1 more credit.');
    expect(gameScript.submitLabel(2, true, false)).toBe('Make one (2 credits)');
    expect(gameScript.submitLabel(1, true, false)).toBe('Make one (1 credit)');
    expect(gameScript.submitLabel(1, true, true)).toBe('Make another (1 credit)');
    expect(gameScript.submitLabel(2, false, false)).toBe('Sign in to make one');
    expect(gameScript.MAKING_LABEL).toBe('Making it…');
    expect(gameScript.readyStatus(2, 'thumbnail')).toBe('The thumbnail is ready. 2 credits were used.');
    expect(gameScript.lookingNote(null, null, 'icon')).toBe('Looking in your account for an icon from your last request.');
    expect(gameScript.lookingNote(null, 'open', 'icon')).toBe('An icon you asked for earlier may still be in progress. Looking in your account for it.');
    expect(gameScript.lookingNote(null, 'refused', 'thumbnail')).toBe('A thumbnail you asked for earlier may still be in progress, so nothing was made or charged just now. Looking in your account for that thumbnail.');
    expect(gameScript.foundNote(2, 'thumbnail')).toBe('We looked in your account for the thumbnail of your last request: it was made and charged once (2 credits).');
    expect(gameScript.lostProblem(2, 'thumbnail', 'icon')).toEqual({
      title: 'We could not tell whether your thumbnail was made.',
      message: 'If it was, 2 credits were used and it is listed under Recent AI images in your dashboard. Look there before you try again. The icon shown on this page is from an earlier request.',
      action: { text: 'Open Recent AI images', href: '/dashboard#ai' },
    });
  });

  it('every label of the paid button fits the form card on a 320 px phone (review of round 1)', () => {
    // Measured in Chromium at 320 px (production build, review of round 1): the form card spans x 16 to 304, and its
    // content box is 236 px (320 - 2 x 16 page gutter - 2 x 24 card padding - 2 x 2 border). A .btn does not wrap, and a
    // wider one widens .ai-actions and both .ai-fields grids past the card's border: "Make the thumbnail (2 credits)"
    // (276 px) and "Sign in to make the thumbnail" (268 px) did, on both pages. A .btn is its text (Inter 600 at 16 px)
    // plus 2 x 1.15rem padding and 2 x 2 px border, and 24 px for the spinner while it is busy. textWidth (src/charts/
    // text.ts) sums Inter's advance widths, up to 1.5 px wider than Chromium's: "Make the cover (1 credit)" 232.3 (231),
    // "Make one (2 credits)" 200.0 (199), "Make another (2 credits)" 231.0 (230), "Making the cover..." busy 214.4 (213).
    const css = readFileSync(join(ROOT, 'site/public/assets/css/site.css'), 'utf8');
    for (const rule of ['--text-md: 1rem;', '--space-5: 1.5rem;', 'padding: 0.5rem 1.15rem;', 'font: 600 var(--text-md)/1.2 var(--font-sans);', 'white-space: nowrap;', 'border: 2px solid var(--line);']) expect(css, rule).toContain(rule);
    expect(css).toMatch(/\.card \{\n {2}padding: var\(--space-5\);/);
    const BOX = 320 - 2 * 16 - 2 * 24 - 2 * 2;
    const width = (label: string, busy = false): number => textWidth(label, 16, 600) + 2 * 1.15 * 16 + 2 * 2 + (busy ? 24 : 0);
    const labels = new Set<string>();
    for (const { credits: count } of Object.values(AI_GAME_SIZES)) for (const signedIn of [true, false]) for (const made of [true, false]) labels.add(gameScript.submitLabel(count, signedIn, made));
    // The label printed in each page, before the script runs.
    for (const outPath of Object.values(PAGES)) labels.add(text(/<button class="btn btn-primary" id="ai-submit"[^>]*>([^<]*)<\/button>/.exec(htmlOf(production, outPath))?.[1] ?? 'missing').trim());
    expect([...labels].sort()).toEqual(['Make another (1 credit)', 'Make another (2 credits)', 'Make one (1 credit)', 'Make one (2 credits)', 'Sign in to make one']);
    for (const label of labels) expect(width(label), label).toBeLessThanOrEqual(BOX);
    // While busy: every label the script gives the button through the lock is one of these two.
    const source = readFileSync(join(JS, 'ai-game.js'), 'utf8');
    expect([...source.matchAll(/lock\.(?:take|say)\(([^)]*)\)/g)].map((match) => match[1]!.replace(/^[^,]*, /, ''))).toEqual(['LOOKING_LABEL', 'MAKING_LABEL', 'LOOKING_LABEL']);
    for (const label of [gameScript.LOOKING_LABEL, gameScript.MAKING_LABEL]) expect(width(label, true), label).toBeLessThanOrEqual(BOX);
  });

  it('the request body has the fields of the route only (no style or motif: a game image has its own prompt)', () => {
    expect(tools.gameRequest({ size: 'icon', title: '  ', style: 'bold-flat', layout: 'center', motif: 'waves', palette: [] }, 'roblox', 3)).toEqual({ game: 'roblox', size: 'icon', layout: 'center' });
    expect(tools.gameRequest({ size: 'thumbnail', title: 'Sky Arena', style: 'neon-night', layout: 'left', palette: ['#112233'] }, 'fortnite', 3)).toEqual({
      game: 'fortnite',
      size: 'thumbnail',
      title: 'Sky Arena',
      palette: ['#112233'],
      layout: 'left',
    });
  });

  it('the advice to try another style or motif is taken out of a problem (a game page has neither control); nothing else changes', () => {
    const flagged = tools.describeAiError(422, { error: { code: 'content_flagged', message: 'The image model refused this combination. Try another style or motif. Nothing was charged.' } });
    expect(gameScript.withoutStyleAdvice(flagged)).toEqual({ ...flagged, message: 'The image model refused this combination. Nothing was charged.' });
    const unclean = tools.describeAiError(422, { error: { code: 'unclean_output', message: 'The generated image did not pass our image check twice. Nothing was charged; try another style or motif.' } });
    expect(gameScript.withoutStyleAdvice(unclean).message).toBe('The generated image did not pass our image check twice. Nothing was charged.');
    // The page's own fallbacks (no server message).
    for (const code of ['content_flagged', 'unclean_output', 'render_failed']) {
      const fallback = gameScript.withoutStyleAdvice(tools.describeAiError(422, { error: { code } }));
      expect(fallback.message, code).toBe('Nothing was charged.');
      expect(fallback.title, code).toBe(tools.describeAiError(422, { error: { code } }).title);
    }
    const other = tools.describeAiError(503, { error: { code: 'ai_unavailable', message: 'The image service did not answer.' } });
    expect(gameScript.withoutStyleAdvice(other)).toBe(other);
    expect(readFileSync(join(JS, 'ai-game.js'), 'utf8')).toContain('if (!answer.ok) throw withoutStyleAdvice(problemOf(answer));');
  });

  it('a block the account cannot pay, and a blocked name: the server\'s sentence (both not approved yet)', () => {
    const block = 'This image costs 2 credits, paid together from one top-up, and none of your top-ups has 2 left. Nothing was charged.';
    const shortOf = tools.describeAiError(402, { error: { code: 'ai_credits_required', message: block, details: { credits_needed: 2 } } });
    expect([shortOf.title, shortOf.message]).toEqual(['', block]);
    expect(shortOf.action).toEqual({ text: 'See top-ups and plans', href: '/pricing' });
    // One credit: the page's own words, as before.
    const one = tools.describeAiError(402, { error: { code: 'ai_credits_required', message: 'x', details: {} } });
    expect(one.message).not.toBe('x');
    const name = 'The title contains a game, brand or character name that is not allowed here (Roblox), so nothing was made or charged.';
    const blocked = tools.describeAiError(400, { error: { code: 'invalid_request', message: name, details: { field: 'title', reason: 'blocked_name', name: 'Roblox' } } });
    expect([blocked.message, blocked.field]).toEqual([name, 'title']);
  });
});

describe('a thumbnail refused while only part of the credits that pay for it is held (review of round 1)', () => {
  const PARTLY = 'This image costs 2 credits, and only 1 of your credits that pay for AI images is not held.';
  const held = (details: Record<string, unknown>) =>
    tools.describeAiError(503, { error: { code: 'ai_busy', message: 'The server\'s words.', details: { reason: 'credits_held', retry_after_seconds: 10, running: [], ...details } } });

  it('the page\'s own words with no title: how many are not held, then the owner\'s sentence for the others (not approved yet)', () => {
    const running = held({ holds: 1, stopped_requests: 0, credits_needed: 2, free_credits: 1 });
    expect([running.title, running.message]).toEqual(['', `${PARTLY} The others are held by another AI image request that may still be in progress. Nothing was charged.`]);
    const heldUntil = '2026-12-10T12:04:30.000Z';
    const one = held({ holds: 1, stopped_requests: 1, credits_needed: 2, free_credits: 1, held_until: heldUntil });
    expect(tools.heldUntilText(heldUntil)).toMatch(/^Held until .+ \(your time\) at the latest\.$/);
    expect([one.title, one.message]).toEqual(['', `${PARTLY} The others are held by an AI image request that stopped before it finished. Nothing was charged. ${tools.heldUntilText(heldUntil)}`]);
    const two = held({ holds: 2, stopped_requests: 2, credits_needed: 3, free_credits: 2, held_until: heldUntil });
    expect(two.message).toBe(
      `This image costs 3 credits, and only 2 of your credits that pay for AI images are not held. The others are held by AI image requests that stopped before they finished. Nothing was charged. ${tools.heldUntilText(heldUntil)}`,
    );
  });

  it('every credit held, or details that do not say part: the owner\'s sentences of before', () => {
    expect(held({ holds: 1, stopped_requests: 0 }).message).toBe(tools.RUNNING_HOLD_TEXT);
    for (const odd of [{ credits_needed: 2, free_credits: 0 }, { credits_needed: 2, free_credits: 2 }, { credits_needed: 2, free_credits: '1' }, { credits_needed: 2 }, { free_credits: 1 }]) {
      expect(held({ holds: 1, stopped_requests: 0, ...odd }).message, JSON.stringify(odd)).toBe(tools.RUNNING_HOLD_TEXT);
    }
  });
});

describe('the dashboard names a game image by its size and says what each size costs', () => {
  const ai = { credits_per_image: AI.creditsPerImage, game_sizes: Object.entries(AI_GAME_SIZES).map(([id, size]) => ({ id, width: size.width, height: size.height, credits: size.credits })) };

  it('costLine: the thumbnail is the one exception (not approved yet)', () => {
    expect(dashboard.costLine(ai)).toBe('Each image costs 1 credit, except a 1920 × 1080 thumbnail, which costs 2 credits.');
    // A server without game sizes: the sentence of before.
    expect(dashboard.costLine({ credits_per_image: 1 })).toBe('Each image costs 1 credit.');
  });

  it('kindLabel and creditLine', () => {
    expect(dashboard.kindLabel({ kind: 'cover', tool: 'thumbnail' })).toBe('Thumbnail');
    expect(dashboard.kindLabel({ kind: 'cover', tool: 'icon' })).toBe('Icon');
    expect(dashboard.kindLabel({ kind: 'cover', tool: 'cover' })).toBe('Cover');
    expect(dashboard.kindLabel({ kind: 'qr', tool: 'qr' })).toBe('QR code');
    expect(dashboard.creditLine({ kind: 'cover', tool: 'thumbnail', credits_used: 2, charged_to: 'topup' })).toMatch(/^2 credits used, from /);
  });
});

/* ------------------------------------------------------------------ the page on the fake DOM */

const ME = { user: { plan: 'starter' }, usage: { remaining: 100, topup_remaining: 0 } };
const config = (): Record<string, unknown> => ({
  enabled: true,
  turnstile_site_key: null,
  free_previews: false,
  credits_per_image: 1,
  free_plan_allowance: false,
  game_sizes: Object.entries(AI_GAME_SIZES).map(([id, size]) => ({ id, width: size.width, height: size.height, credits: size.credits })),
  games: { roblox: ['icon', 'thumbnail'], fortnite: ['thumbnail'] },
});
const hexId = (char: string): string => char.repeat(64);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

async function open(game: Game, { signedIn = true, answer }: { signedIn?: boolean; answer?: FetchAnswer } = {}) {
  await settle();
  vi.clearAllTimers();
  const page = new FakePage(htmlOf(production, PAGES[game]), `${APP}/${PAGES[game].replace(/\.html$/, '')}`);
  page.answers.set('/api/config', { status: 200, body: { ai: config() } });
  page.answers.set('/api/me', signedIn ? { status: 200, body: ME } : { status: 401, body: { error: { code: 'unauthorized', message: 'Sign in.' } } });
  page.answers.set('/api/ai/assets?limit=100', { status: 200, body: { assets: [] } });
  if (answer) page.answers.set('/api/ai/game-images', answer);
  Object.assign(globalThis, { document: page.document, location: page.location, fetch: page.fetch, window: page.window, history: page.history, sessionStorage: page.sessionStorage });
  const main = page.document.querySelector('main[data-ai-tool="game"]');
  if (!main) throw new Error('no game main');
  await gameScript.start(main);
  const $ = (id: string): FakeElement => {
    const found = page.document.getElementById(id);
    if (!found) throw new Error(`no #${id}`);
    return found;
  };
  return { page, $, posts: () => page.fetchCalls.filter((call) => call.url === '/api/ai/game-images') };
}

const made = (size: 'icon' | 'thumbnail', game: Game): FetchAnswer => {
  const { width, height, credits: used } = AI_GAME_SIZES[size];
  const id = hexId(size === 'icon' ? 'a' : 'b');
  return { status: 200, body: { id, url: `${APP}/i/ai/${id}.png`, preview_url: `${APP}/i/ai/${id}-display.jpg`, width, height, game, size, credits_used: used, created_at: NOW.toISOString(), usage: { remaining: 100 - used, topup_remaining: 0 } } };
};

describe('the game page on the fake DOM', () => {
  it('Roblox, signed in: the button and note follow the size; an icon is made and shown in a square frame', async () => {
    const { page, $, posts } = await open('roblox', { answer: made('icon', 'roblox') });
    const form = $('ai-form');
    expect(form.elements.title.disabled).toBe(false);
    expect($('ai-submit').disabled).toBe(false);
    expect($('ai-submit').textContent).toBe('Make one (2 credits)');
    expect($('ai-charge-note').textContent).toBe('2 credits are used once the thumbnail is made. Opening or downloading it is free.');
    const radios = page.document.querySelectorAll('input[name="size"]');
    for (const radio of radios) radio.checked = radio.value === 'icon';
    await radios.find((radio) => radio.value === 'icon')!.fire('change');
    expect($('ai-submit').textContent).toBe('Make one (1 credit)');
    expect($('ai-charge-note').textContent).toBe('1 credit is used once the icon is made. Opening or downloading it is free.');
    form.elements.title.value = 'Obby of the Lost Lanterns';
    void $('ai-submit').click();
    for (let step = 0; step < 6; step++) await settle();
    expect(posts()).toHaveLength(1);
    const body = JSON.parse(String(posts()[0]!.init?.body)) as Record<string, unknown>;
    expect(body).toMatchObject({ game: 'roblox', size: 'icon', title: 'Obby of the Lost Lanterns', layout: 'left' });
    expect(body.request_ref).toMatch(/^[0-9a-f]{32}$/);
    expect($('ai-result').hidden).toBe(false);
    expect($('ai-result-title').textContent).toBe('Your icon');
    expect($('ai-frame').className).toBe('ai-frame ai-frame-square');
    expect($('ai-status').textContent).toBe('The icon is ready. 1 credit was used.');
    expect($('ai-expires').textContent).toBe('512 × 512 PNG. It is kept until you delete it in the dashboard.');
    expect($('ai-open').href).toBe(`${APP}/i/ai/${hexId('a')}.png`);
    expect($('ai-submit').textContent).toBe('Make another (1 credit)');
    expect($('ai-charge-note').textContent).toBe('Your icon is made and 1 credit was used. Opening or downloading it is free. Each new icon uses 1 more credit.');
  });

  it('Fortnite, signed in: a thumbnail in a 16:9 frame; signed out, the button leads to the sign-in', async () => {
    const signedIn = await open('fortnite', { answer: made('thumbnail', 'fortnite') });
    expect(signedIn.$('ai-submit').textContent).toBe('Make one (2 credits)');
    void signedIn.$('ai-submit').click();
    for (let step = 0; step < 6; step++) await settle();
    expect(JSON.parse(String(signedIn.posts()[0]!.init?.body))).toMatchObject({ game: 'fortnite', size: 'thumbnail' });
    expect(signedIn.$('ai-frame').className).toBe('ai-frame ai-frame-wide');
    expect(signedIn.$('ai-result-title').textContent).toBe('Your thumbnail');
    expect(signedIn.$('ai-status').textContent).toBe('The thumbnail is ready. 2 credits were used.');
    const out = await open('fortnite', { signedIn: false });
    expect(out.$('ai-submit').textContent).toBe('Sign in to make one');
    expect(out.$('ai-charge-note').hidden).toBe(true);
  });

  it('a refused title: the server\'s sentence, the focus on the title, nothing shown as made', async () => {
    const sentence = 'The title contains a game, brand or character name that is not allowed here (Roblox), so nothing was made or charged.';
    const { $ } = await open('roblox', { answer: { status: 400, body: { error: { code: 'invalid_request', message: sentence, details: { field: 'title', reason: 'blocked_name', name: 'Roblox' } } } } });
    $('ai-form').elements.title.value = 'My Roblox obby';
    void $('ai-submit').click();
    for (let step = 0; step < 6; step++) await settle();
    expect($('ai-error').hidden).toBe(false);
    expect($('ai-error').textContent).toBe(`Check the form. ${sentence}`);
    expect($('ai-result').hidden).toBe(true);
    expect($('ai-submit').textContent).toBe('Make one (2 credits)');
  });
});

it('the Safari 15 check covers ai-game.js (tests/node/page-scripts-safari15.test.ts reads every page script)', () => {
  expect(readFileSync(join(ROOT, 'tests/node/page-scripts-safari15.test.ts'), 'utf8')).toContain("'ai-game.js'");
});
