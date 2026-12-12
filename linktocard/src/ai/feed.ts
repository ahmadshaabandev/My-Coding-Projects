/**
 * Bulk covers from an RSS or Atom feed (AI-SPEC.md section 5): the feed is fetched once with the
 * OG checker's guarded fetcher (src/inspect/fetch.ts: https only, public addresses only, every
 * redirect hop checked, one time budget, a byte cap), and the first AI.maxFeedItems items give a
 * title, a description and a link each. Nothing of the feed reaches the model: the title and
 * description are drawn on the cover by our renderer, the link is only shown with the cover.
 *
 * The parser is a small, forgiving reader of the two formats, not a full XML parser: it finds
 * <item> (RSS 0.9x, 1.0 and 2.0) or <entry> (Atom) elements and their unprefixed children, reads
 * CDATA sections as they are, decodes the five XML entities and numeric references, and turns
 * the HTML that descriptions usually carry into plain text.
 */
import { AI, INSPECT } from '../config';
import { ApiError } from '../lib/errors';
import { normaliseInputUrl } from '../inspect/check';
import { BLOCKED_MESSAGE, FetchFailure, defaultFetchDeps, discard, guardedFetch, mediaType, readBody, withBudget, type FetchDeps } from '../inspect/fetch';
import { decodeHtml } from '../inspect/parse';
import type { Env } from '../types';
import { cut } from './service';

export interface FeedItem {
  title: string;
  description: string | null;
  url: string | null;
}

export interface ParsedFeed {
  format: 'rss' | 'atom';
  /** The channel's or feed's own title: the default site name of the covers. */
  title: string | null;
  items: FeedItem[];
  /** Items left out because they have no title. */
  untitled: number;
}

const FEED_TYPES: readonly string[] = [
  'application/rss+xml',
  'application/atom+xml',
  'application/rdf+xml',
  'application/xml',
  'text/xml',
  'text/plain',
];
const FEED_ACCEPT = 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.9, */*;q=0.1';

/* ------------------------------------------------------------------ */
/* Parsing                                                             */
/* ------------------------------------------------------------------ */

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '...', mdash: '-', ndash: '-', rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"' };

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,8});/gi, (whole, name: string) => {
    if (name[0] === '#') {
      const code = name[1] === 'x' || name[1] === 'X' ? Number.parseInt(name.slice(2), 16) : Number.parseInt(name.slice(1), 10);
      return Number.isInteger(code) && code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : ' ';
    }
    return NAMED[name.toLowerCase()] ?? whole;
  });
}

/** Control characters and the two Unicode line separators (built from a string: the bundler refuses them literally). */
const CONTROL_OR_SEPARATOR = new RegExp('[\\u0000-\\u001f\\u007f-\\u009f\\u2028\\u2029]+', 'g');

/** The text of an element's content: CDATA as written, the rest entity-decoded; then HTML to plain text. */
function plainText(content: string): string {
  let html = '';
  const cdata = /<!\[CDATA\[([\s\S]*?)\]\]>/g;
  let at = 0;
  for (let match = cdata.exec(content); match; match = cdata.exec(content)) {
    html += decodeEntities(content.slice(at, match.index)) + match[1]!;
    at = match.index + match[0].length;
  }
  html += decodeEntities(content.slice(at));
  // Escaped HTML is now markup: drop scripts, styles and tags, then decode what the HTML escaped.
  const text = html
    .replace(/<(script|style)[\s\S]*?<\/\1\s*>/gi, ' ')
    // Inline tags join the words around them; every other tag separates them.
    .replace(/<\/?(a|abbr|b|code|em|i|mark|s|small|span|strong|sub|sup|u)(\s[^>]*)?>/gi, '')
    .replace(/<[^>]*>/g, ' ');
  return decodeEntities(text).replace(CONTROL_OR_SEPARATOR, ' ').replace(/\s+/g, ' ').trim();
}

/** The raw content of the first unprefixed child element `name` of `block`, or null. */
function child(block: string, name: string): string | null {
  const match = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}\\s*>`, 'i').exec(block);
  return match ? match[1]! : null;
}

function firstText(block: string, names: readonly string[]): string | null {
  for (const name of names) {
    const raw = child(block, name);
    if (raw === null) continue;
    const text = plainText(raw);
    if (text !== '') return text;
  }
  return null;
}

function attribute(tag: string, name: string): string | null {
  const match = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(tag);
  return match ? decodeEntities(match[2] ?? match[3] ?? '') : null;
}

/** An absolute http(s) link, or null. */
function httpLink(raw: string | null): string | null {
  if (!raw) return null;
  const text = raw.trim();
  if (text === '' || text.length > AI.maxItemUrlChars) return null;
  try {
    const url = new URL(text);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function rssLink(block: string): string | null {
  const link = httpLink(firstText(block, ['link']));
  if (link) return link;
  const guid = /<guid(\s[^>]*)?>([\s\S]*?)<\/guid\s*>/i.exec(block);
  if (guid && attribute(guid[1] ?? '', 'isPermaLink') !== 'false') return httpLink(plainText(guid[2]!));
  return null;
}

function atomLink(block: string): string | null {
  const links = block.match(/<link\b[^>]*>/gi) ?? [];
  const alternate = links.find((tag) => (attribute(tag, 'rel') ?? 'alternate') === 'alternate') ?? links[0];
  return alternate ? httpLink(attribute(alternate, 'href')) : null;
}

/**
 * The items of an RSS or Atom document, the first `maxItems` with a title, or null when the text
 * is neither. Titles and descriptions are cut to what a cover draws (AI.maxChars).
 */
export function parseFeed(xml: string, maxItems: number = AI.maxFeedItems): ParsedFeed | null {
  // Comments could hide or fake elements; CDATA may contain "<!--", so only comments outside it go.
  const text = xml.replace(/<!\[CDATA\[[\s\S]*?\]\]>|<!--[\s\S]*?-->/g, (part) => (part.startsWith('<!--') ? ' ' : part));
  const atom = /<feed[\s>]/i.test(text) && !/<(rss|rdf:RDF)[\s>]/i.test(text);
  const rss = /<(rss|rdf:RDF)[\s>]/i.test(text) || /<channel[\s>]/i.test(text);
  if (!atom && !rss) return null;
  const tag = atom ? 'entry' : 'item';
  const blocks = text.match(new RegExp(`<${tag}(?:\\s[^>]*)?>[\\s\\S]*?</${tag}\\s*>`, 'gi')) ?? [];
  const firstItem = text.search(new RegExp(`<${tag}[\\s>]`, 'i'));
  const head = firstItem >= 0 ? text.slice(0, firstItem) : text;
  const items: FeedItem[] = [];
  let untitled = 0;
  for (const block of blocks) {
    if (items.length >= maxItems) break;
    const title = cut(firstText(block, ['title']), AI.maxChars.title);
    if (!title) {
      untitled++;
      continue;
    }
    const description = cut(firstText(block, atom ? ['summary', 'content'] : ['description', 'summary']), AI.maxChars.description);
    items.push({ title, description, url: atom ? atomLink(block) : rssLink(block) });
  }
  return { format: atom ? 'atom' : 'rss', title: cut(firstText(head, ['title']), AI.maxChars.siteName), items, untitled };
}

/* ------------------------------------------------------------------ */
/* Fetching                                                            */
/* ------------------------------------------------------------------ */

function feedError(message: string, reason: string, status?: number): ApiError {
  return new ApiError('page_fetch_failed', `The feed could not be read. ${message}`, { details: { field: 'source.rss_url', reason, ...(status !== undefined ? { status } : {}) } });
}

export interface FetchedFeed extends ParsedFeed {
  /** The address the feed was read from, after redirects. */
  url: string;
}

/**
 * Fetches and parses the feed at `rawUrl` (https only). 400 for an address that cannot be
 * fetched, 403 for one that is not on the public internet, 422 page_fetch_failed (details.reason)
 * for a fetch that failed, a document that is not a feed, or a feed without one titled item.
 */
export async function fetchFeed(env: Pick<Env, 'ASSETS' | 'APP_URL'>, rawUrl: unknown, deps: FetchDeps = defaultFetchDeps(env)): Promise<FetchedFeed> {
  if (typeof rawUrl !== 'string') throw new ApiError('invalid_request', '"source.rss_url" must be the https:// address of an RSS or Atom feed.', { details: { field: 'source.rss_url' } });
  const start = normaliseInputUrl(rawUrl);
  let fetched: { url: URL; bytes: Uint8Array; contentType: string | null };
  try {
    fetched = await withBudget(
      AI.feed.timeoutMs,
      async (signal) => {
        const { response, url } = await guardedFetch(start.href, { method: 'GET', accept: FEED_ACCEPT, httpsOnly: true, maxRedirects: INSPECT.maxRedirects, signal }, deps);
        if (!response.ok) {
          await discard(response);
          throw new FetchFailure('http_error', `The site answered HTTP ${response.status}.`, response.status);
        }
        const contentType = response.headers.get('content-type');
        const type = mediaType(contentType);
        if (type !== null && !FEED_TYPES.includes(type)) {
          await discard(response);
          throw new FetchFailure('not_html', `The address returned ${type}, not an RSS or Atom feed.`, response.status);
        }
        // A feed longer than the cap is read up to it: its first items are what is used.
        const { kept } = await readBody(response, { maxBytes: AI.feed.maxBytes });
        return { url, bytes: kept, contentType };
      },
      () => new FetchFailure('timeout', `The feed did not load within ${AI.feed.timeoutMs / 1000} s.`),
    );
  } catch (error) {
    if (!(error instanceof FetchFailure)) throw error;
    if (error.reason === 'blocked') throw new ApiError('forbidden', BLOCKED_MESSAGE, { details: { field: 'source.rss_url' } });
    throw feedError(error.message, error.reason === 'not_html' ? 'not_feed' : error.reason, error.status);
  }
  const feed = parseFeed(decodeHtml(fetched.bytes, fetched.contentType));
  if (!feed) throw feedError('The address did not return an RSS or Atom feed.', 'not_feed');
  if (feed.items.length === 0) throw feedError('The feed has no item with a title.', 'feed_empty');
  return { ...feed, url: fetched.url.href };
}
