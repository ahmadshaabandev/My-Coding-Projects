/**
 * The readers of wrangler.toml that `npm run check:golive` runs (scripts/build-site.ts checkGoLive), so the values it
 * checks are the values `wrangler deploy --env production` uses. Until deploy 3 of the owner's rollout went out
 * (2026-12-01, Worker 5584884f-60cf-4910-99d3-51617b908a95) this file was also the deploy 3 guard that
 * `npm run deploy:production` ran first; the commit that recorded deploy 3 took that hold out and kept these checks
 * (GO-LIVE.md section 12, "After the deploy"). The file keeps its name.
 * It reads wrangler.toml twice: line by line (tomlSectionString), and as wrangler itself reads it for
 * `--env production` (wranglerVarProblems, wrangler's own unstable_readConfig: local, no network, no login).
 * Where the two disagree on a variable it checks (WATCHED_VARS), or wrangler cannot be loaded or cannot read the file,
 * check:golive refuses (goLiveWranglerReadProblems). It also refuses when `wrangler deploy` would read another file
 * than wrangler.toml (wranglerConfigFileProblems: a wrangler.json or wrangler.jsonc, which wrangler prefers, or a
 * redirect). These checks guard the npm script only: a bare `wrangler deploy --env production` does not run them.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

/**
 * The wrangler.toml variables the deploy checks read: AI_ENABLED (production's AI switch, on since deploy 3),
 * TURNSTILE_SITE_KEY (check:golive) and the daily AI budgets (the budget test of tests/node/deploy3-golive.test.ts). Each must be written in a form these readers read
 * (see unreadVarProblems), or the checks refuse: a value they cannot read must not pass as unset.
 */
export const WATCHED_VARS = ['AI_ENABLED', 'TURNSTILE_SITE_KEY', 'AI_DAILY_NEURON_BUDGET', 'AI_FREE_DAILY_NEURON_BUDGET'] as const;

/** The tables wrangler reads variables from. */
const VAR_TABLES: readonly string[] = ['vars', 'env.staging.vars', 'env.production.vars'];

/**
 * The table a TOML header line opens, without brackets and with the spaces and quotes TOML allows around its
 * parts removed (`[ env . "production".vars ] # note` is "env.production.vars"); an array of tables
 * (`[[rules]]`) comes back as "[[rules]]", so it never matches a table name. Null for any other line.
 */
export function tomlTableName(line: string): string | null {
  const match = /^(\[\[?)\s*([^\]]*?)\s*(\]\]?)\s*(?:#.*)?$/.exec(line.trim());
  if (!match) return null;
  const name = match[2]!.split('.').map((part) => part.trim().replace(/^"(.*)"$|^'(.*)'$/, '$1$2')).join('.');
  return match[1] === '[[' ? `[[${name}]]` : name;
}

/**
 * `KEY = "value"` or `KEY = 'value'` on one line, with an optional comment after it. A basic string with a
 * backslash (an escape such as \u0075, which TOML decodes), a multi-line string, a quoted or dotted key, and a
 * value that is not a string are not read (null).
 */
export function tomlStringAssignment(line: string): { key: string; value: string } | null {
  const match = /^([A-Za-z0-9_]+)\s*=\s*(?:"([^"\\]*)"|'([^']*)')\s*(?:#.*)?$/.exec(line.trim());
  if (!match || match[2]?.startsWith('""') || match[3]?.startsWith("''")) return null;
  return { key: match[1]!, value: match[2] ?? match[3]! };
}

/** The string value of `key` in the TOML section `[section]`, or null when the section or the key is missing. */
export function tomlSectionString(toml: string, section: string, key: string): string | null {
  let inSection = false;
  for (const raw of toml.split(/\r?\n/)) {
    const line = raw.trim();
    const table = tomlTableName(line);
    if (table !== null) {
      inSection = table === section;
      continue;
    }
    if (!inSection) continue;
    const assignment = tomlStringAssignment(line);
    if (assignment && assignment.key === key) return assignment.value;
  }
  return null;
}

/** TOML's escapes in a basic string (\uXXXX, \UXXXXXXXX, \xHH, \n and the like) decoded, for messages; an unknown one is kept as written. */
function decodeTomlEscapes(text: string): string {
  const simple: Readonly<Record<string, string>> = { b: '\b', t: '\t', n: '\n', f: '\f', r: '\r', e: '\u001b', '"': '"', '\\': '\\' };
  return text.replace(/\\(?:u([0-9A-Fa-f]{4})|U([0-9A-Fa-f]{8})|x([0-9A-Fa-f]{2})|([\s\S]))/g, (whole, u?: string, big?: string, x?: string, other?: string) => {
    const hex = u ?? big ?? x;
    if (hex === undefined) return simple[other!] ?? whole;
    const code = Number.parseInt(hex, 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

/**
 * The first key of `line`, or part of a key or of a table header, written as a "basic string" with a backslash, decoded
 * (`"AI_ENABLED" = "true"` gives AI_ENABLED, which wrangler reads as that variable); null when there is none. A
 * string followed by `=` or `.` is a key or a key part, in an inline table too; in a header line any backslash counts.
 */
export function escapedTomlKey(line: string): string | null {
  const trimmed = line.trim();
  if (tomlTableName(trimmed) !== null) {
    const match = /"((?:[^"\\]|\\.)*\\(?:[^"\\]|\\.)*)"/.exec(trimmed);
    return match ? decodeTomlEscapes(match[1]!) : null;
  }
  for (const match of trimmed.matchAll(/"((?:[^"\\]|\\.)*)"\s*[.=]/g)) {
    if (match[1]!.includes('\\')) return decodeTomlEscapes(match[1]!);
  }
  return null;
}

/**
 * Lines of wrangler.toml that set one of WATCHED_VARS in a form tomlSectionString and wranglerVars (scripts/build-site.ts)
 * do not read, or set it twice in one table: wrangler would see a value these checks miss (OPS-4 of the second deploy 3
 * review). Comment lines are skipped; any other line naming a watched variable must be its one plain assignment
 * under [vars], [env.staging.vars] or [env.production.vars]. Any line with a quoted key that has an escape is refused
 * too, whatever it decodes to (OPS4-ESCAPED-KEY of the third review): the name it hides is not on the line.
 */
export function unreadVarProblems(toml: string): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  let table = '';
  toml.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) return;
    const escaped = escapedTomlKey(line);
    if (escaped !== null) {
      problems.push(`wrangler.toml line ${index + 1} writes the key ${JSON.stringify(escaped)} as a quoted string with an escape, which the deploy checks do not read: write it without quotes or escapes, as NAME = "value".`);
      return;
    }
    const header = tomlTableName(line);
    if (header !== null) {
      table = header;
      return;
    }
    for (const name of WATCHED_VARS) {
      if (!new RegExp(`(^|[^A-Za-z0-9_])${name}([^A-Za-z0-9_]|$)`).test(line)) continue;
      const assignment = tomlStringAssignment(line);
      if (!VAR_TABLES.includes(table) || assignment?.key !== name) {
        problems.push(`wrangler.toml line ${index + 1} names ${name} in a form the deploy checks do not read: write it as ${name} = "value", on a line of its own under [vars], [env.staging.vars] or [env.production.vars].`);
      } else if (seen.has(`${table} ${name}`)) {
        problems.push(`wrangler.toml line ${index + 1} sets ${name} a second time under [${table}].`);
      } else {
        seen.add(`${table} ${name}`);
      }
    }
  });
  return problems;
}

/** What these checks use of wrangler (wrangler-dist/cli.d.ts of wrangler 4): its own readers of a config file. */
type WranglerReaders = {
  unstable_readConfig: (args: { config?: string; script?: string; env?: string }, options?: { hideWarnings?: boolean }) => { vars?: Record<string, unknown> };
  experimental_readRawConfig: (args: { config?: string; script?: string }, options?: { useRedirectIfAvailable?: boolean }) => { configPath: string | undefined };
};

const wranglerModules = new Map<string, WranglerReaders | Error>();

/** The wrangler package of this repository (`specifier` for the tests), loaded once per process, or why it cannot be. */
function loadWrangler(specifier: string): WranglerReaders | Error {
  const cached = wranglerModules.get(specifier);
  if (cached !== undefined) return cached;
  // Loading wrangler prints a notice when the shell has proxy variables; it is not this check's to show.
  const level = process.env.WRANGLER_LOG;
  process.env.WRANGLER_LOG = 'error';
  let loaded: WranglerReaders | Error;
  try {
    const module = createRequire(import.meta.url)(specifier) as Partial<WranglerReaders>;
    loaded = typeof module.unstable_readConfig === 'function' && typeof module.experimental_readRawConfig === 'function'
      ? (module as WranglerReaders)
      : new Error(`${specifier} has no unstable_readConfig or experimental_readRawConfig`);
  } catch (error) {
    loaded = error instanceof Error ? error : new Error(String(error));
  } finally {
    if (level === undefined) delete process.env.WRANGLER_LOG;
    else process.env.WRANGLER_LOG = level;
  }
  wranglerModules.set(specifier, loaded);
  return loaded;
}

/** The first line of an error's message, for a one-line problem. */
const firstLine = (error: Error): string => error.message.split('\n').map((line) => line.trim()).find(Boolean) ?? error.name;

/** How a value wrangler read is shown in a problem: strings quoted, anything else (a number, a table) as JSON. */
const shown = (value: unknown): string => (value === undefined ? 'no value' : JSON.stringify(value) ?? String(value));

/**
 * Where wrangler, reading `toml` as `wrangler deploy --env <environment>` does, sees another value of one of WATCHED_VARS
 * under [env.<environment>.vars] than tomlSectionString does (a string the line reader reads, or none): a form these
 * checks do not read that unreadVarProblems did not catch, such as a quoted key with an escape (OPS4-ESCAPED-KEY) or a
 * table header inside a multi-line string. Also a problem: wrangler cannot be loaded, or cannot read `toml`. It uses
 * wrangler's own unstable_readConfig on a copy of `toml` in a temporary directory: local, no network, no login
 * (hideWarnings: without it, wrangler may ask the network for a newer version when it finds an unknown field).
 * `environments` is ["production"] for check:golive; the budget test of tests/node/deploy3-golive.test.ts adds "staging".
 */
export function wranglerVarProblems(toml: string, environments: readonly string[] = ['production'], specifier = 'wrangler'): string[] {
  const wrangler = loadWrangler(specifier);
  if (wrangler instanceof Error) return [`wrangler could not be loaded (${firstLine(wrangler)}), so the deploy checks cannot read wrangler.toml as wrangler deploy does: run npm ci first.`];
  let dir: string | undefined;
  try {
    dir = mkdtempSync(join(tmpdir(), 'ltc-deploy3-'));
    const file = join(dir, 'wrangler.toml');
    writeFileSync(file, toml);
    const problems: string[] = [];
    for (const environment of environments) {
      const vars = wrangler.unstable_readConfig({ config: file, env: environment }, { hideWarnings: true }).vars ?? {};
      for (const name of WATCHED_VARS) {
        const ours = tomlSectionString(toml, `env.${environment}.vars`, name);
        const theirs = vars[name];
        if (theirs === (ours ?? undefined)) continue;
        problems.push(`wrangler reads ${name} under [env.${environment}.vars] as ${shown(theirs)}, but the deploy checks read ${ours === null ? 'no value' : JSON.stringify(ours)}: write it as ${name} = "value", on a line of its own under [env.${environment}.vars].`);
      }
    }
    return problems;
  } catch (error) {
    return [`wrangler cannot read wrangler.toml (${firstLine(error instanceof Error ? error : new Error(String(error)))}), so neither the deploy checks nor wrangler deploy can use it.`];
  } finally {
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Why `wrangler deploy` run in `root` would not read `root`/wrangler.toml, the file these checks read (empty: it would).
 * Wrangler finds its file as it does for a deploy: wrangler.json, then wrangler.jsonc, then wrangler.toml, each looked
 * for in `root` and then in the directories above it, and a redirect in .wrangler/deploy/config.json. It is asked with
 * `script` in `root`, as it would be with the Worker's entry point there, so it searches from `root`.
 */
export function wranglerConfigFileProblems(root: string, specifier = 'wrangler'): string[] {
  const wrangler = loadWrangler(specifier);
  if (wrangler instanceof Error) return [`wrangler could not be loaded (${firstLine(wrangler)}), so the deploy checks cannot tell which file wrangler deploy would read: run npm ci first.`];
  const expected = resolve(root, 'wrangler.toml');
  try {
    const { configPath } = wrangler.experimental_readRawConfig({ script: expected }, { useRedirectIfAvailable: true });
    if (configPath !== undefined && resolve(configPath) === expected) return [];
    return [`wrangler deploy would read ${configPath ?? 'no configuration file'}, not ${expected}, which the deploy checks read: remove that file, or the redirect in .wrangler/deploy/config.json.`];
  } catch (error) {
    return [`wrangler cannot tell which file it would deploy (${firstLine(error instanceof Error ? error : new Error(String(error)))}).`];
  }
}
