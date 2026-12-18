import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  escapedTomlKey,
  tomlSectionString,
  tomlTableName,
  unreadVarProblems,
  wranglerConfigFileProblems,
  wranglerVarProblems,
} from '../../scripts/deploy3-guard';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const toml = readFileSync(`${ROOT}/wrangler.toml`, 'utf8');
/** `toml` with production's AI_ENABLED set to `value`. */
const withProductionAi = (text: string, value: string): string => {
  const start = text.indexOf('[env.production.vars]');
  const at = text.indexOf('AI_ENABLED = "', start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(at).toBeGreaterThan(start);
  return `${text.slice(0, at)}AI_ENABLED = "${value}"${text.slice(text.indexOf('\n', at))}`;
};
/** `text` with the AI_ENABLED line of [env.production.vars] replaced by `line`. */
const withProductionLine = (text: string, line: string): string => {
  const changed = text.replace(/(\[env\.production\.vars\][\s\S]*?)AI_ENABLED = "true"/, (_, before: string) => `${before}${line}`);
  expect(changed).not.toBe(text);
  return changed;
};
/** A module that is not installed: wrangler as it is when `npm ci` has not run. */
const NO_WRANGLER = 'wrangler-not-installed-for-this-test';
/** `text` with the AI_ENABLED line of [env.production.vars] replaced by `line` (unchanged when it has none). */
const productionLine = (text: string, line: string): string => text.replace(/(\[env\.production\.vars\][\s\S]*?)AI_ENABLED = "true"/, (_, before: string) => `${before}${line}`);
/** Forms of the switch that wrangler reads and the line readers do not. */
const UNREAD_FORMS = ['AI_ENABLED = "tr\\u0075e"', 'AI_ENABLED = """true"""', "AI_ENABLED = '''true'''", '"AI_ENABLED" = "true"', 'AI_ENABLED = true', 'AI_ENABLED = "true" "x"'];
/** The switch as a quoted key with an escape: AI_ENABLED = "true" to wrangler. */
const ESCAPED_SWITCH = '"AI_\\u0045NABLED" = "true"';
/** The switch after a table header hidden in a multi-line string: under [env.production.vars] to wrangler, under [vars] to the line reader. */
const HIDDEN_SWITCH = `[vars]\nX = "1"\n\n[env.staging.vars]\nAI_ENABLED = "true"\n\n[env.production.vars]\nNOTE = '''\n[vars]\n'''\nAI_ENABLED = "true"\n\n[env.production.ai]\nbinding = "AI"\n`;
const HIDDEN_REFUSAL = 'wrangler reads AI_ENABLED under [env.production.vars] as "true", but the deploy checks read no value: write it as AI_ENABLED = "value", on a line of its own under [env.production.vars].';

describe('the readers of wrangler.toml that check:golive runs (scripts/deploy3-guard.ts)', () => {
  // Until deploy 3 went out (2026-12-01), this file also tested the deploy 3 hold. The commit that recorded deploy 3
  // took the hold and its tests out whole and kept these, the checks of how wrangler.toml is read (unreadVarProblems,
  // wranglerVarProblems, wranglerConfigFileProblems; GO-LIVE.md section 12, "After the deploy"; OPS-R5-1).
  it('reads a single-quoted switch, and refuses a switch written in a form it cannot read (OPS-4)', () => {
    expect(unreadVarProblems(toml)).toEqual([]);
    // A TOML literal string is a string to wrangler: 'true' is the switch on.
    const single = productionLine(toml, "AI_ENABLED = 'true'");
    expect(single).not.toBe(toml);
    expect(tomlSectionString(single, 'env.production.vars', 'AI_ENABLED')).toBe('true');
    expect(unreadVarProblems(single)).toEqual([]);
    expect(wranglerVarProblems(single)).toEqual([]);
    // Headers with the spaces, quotes and comments TOML allows name the same table.
    expect(['[ env.production.vars ]', '[env."production".vars] # note', "[env . 'production' . vars]"].map(tomlTableName)).toEqual(['env.production.vars', 'env.production.vars', 'env.production.vars']);
    expect(tomlTableName('[[env.production.ratelimits]]')).toBe('[[env.production.ratelimits]]');
    const spaced = toml.replace('[env.production.vars]', '[ env.production.vars ] # production');
    expect(tomlSectionString(spaced, 'env.production.vars', 'AI_ENABLED')).toBe('true');
    expect(unreadVarProblems(spaced)).toEqual([]);
    expect(wranglerVarProblems(spaced)).toEqual([]);
    // Forms wrangler reads that these readers do not: refused.
    for (const line of UNREAD_FORMS) {
      const problems = unreadVarProblems(productionLine(toml, line));
      expect(problems, line).toHaveLength(1);
      expect(problems[0], line).toContain('names AI_ENABLED in a form the deploy checks do not read');
    }
    expect(unreadVarProblems(productionLine(toml, 'AI_ENABLED = "false"\nAI_ENABLED = "true"'))).toEqual([expect.stringContaining('sets AI_ENABLED a second time under [env.production.vars]')]);
    expect(unreadVarProblems(`${toml}\n[env.other]\nvars = { AI_ENABLED = "true" }\n`)).toEqual([expect.stringContaining('names AI_ENABLED in a form the deploy checks do not read')]);
  });

  it('reads the watched variables as wrangler does, and refuses a quoted key with an escape (OPS4-ESCAPED-KEY)', () => {
    // TOML decodes escapes in a quoted key, and so does wrangler: this line is AI_ENABLED = "true" to `wrangler deploy`,
    // though the name is not on the line and the line reader sees no switch.
    const escaped = withProductionLine(toml, ESCAPED_SWITCH);
    expect(tomlSectionString(escaped, 'env.production.vars', 'AI_ENABLED')).toBeNull();
    expect(escapedTomlKey(ESCAPED_SWITCH)).toBe('AI_ENABLED');
    // Each reader refuses it on its own: the line check, and wrangler's own reading of the file.
    expect(unreadVarProblems(escaped)).toEqual([expect.stringMatching(/^wrangler\.toml line \d+ writes the key "AI_ENABLED" as a quoted string with an escape/)]);
    expect(wranglerVarProblems(escaped)).toEqual([
      'wrangler reads AI_ENABLED under [env.production.vars] as "true", but the deploy checks read no value: write it as AI_ENABLED = "value", on a line of its own under [env.production.vars].',
    ]);
    // Other escapes, an escaped table name, an inline table and a key the checks do not watch: all refused.
    for (const line of ['"AI_\\U00000045NABLED" = "true"', '"AI\\x5fENABLED" = "true"', 'NOTE = { "AI_\\u0045NABLED" = "true" }', '"OTHER_\\u0041" = "x"']) {
      expect(unreadVarProblems(withProductionLine(toml, line)), line).toEqual([expect.stringContaining('as a quoted string with an escape')]);
    }
    // (The lines under that header then belong to no table the checks know, so they are refused as well.)
    const header = unreadVarProblems(toml.replace('[env.production.vars]', '[env."produc\\u0074ion".vars]'));
    expect(header[0]).toContain('writes the key "production" as a quoted string with an escape');
    // A backslash in a value, or in a string that is not a key, is not a key.
    for (const line of ['PATTERN = "a\\\\.b"', 'LIST = ["a\\\\b", "c"]', 'X = "a\\" = b"', "Y = 'c:\\dir'"]) expect(escapedTomlKey(line), line).toBeNull();
    // The real wrangler.toml passes.
    expect(unreadVarProblems(toml)).toEqual([]);
    expect(wranglerVarProblems(toml)).toEqual([]);
    expect(wranglerVarProblems(toml, ['production', 'staging'])).toEqual([]);
  });

  it('refuses a switch that only wrangler reads, a table header hidden in a multi-line string (OPS4-ESCAPED-KEY)', () => {
    // The line reader takes the header inside the string for a table, so it puts the switch under [vars]; wrangler reads
    // the string as a string and the switch under [env.production.vars]. No line check sees anything wrong.
    expect(tomlSectionString(HIDDEN_SWITCH, 'env.production.vars', 'AI_ENABLED')).toBeNull();
    expect(unreadVarProblems(HIDDEN_SWITCH)).toEqual([]);
    expect(wranglerVarProblems(HIDDEN_SWITCH)).toEqual([HIDDEN_REFUSAL]);
    // Without the hidden header, the same file is deploy 3's switch, read by both.
    const plain = HIDDEN_SWITCH.replace("NOTE = '''\n[vars]\n'''\n", '');
    expect(tomlSectionString(plain, 'env.production.vars', 'AI_ENABLED')).toBe('true');
    expect(unreadVarProblems(plain)).toEqual([]);
    expect(wranglerVarProblems(plain)).toEqual([]);
  });

  it('refuses when wrangler cannot be loaded or cannot read wrangler.toml', () => {
    expect(wranglerConfigFileProblems(ROOT, NO_WRANGLER)).toEqual([expect.stringContaining('wrangler could not be loaded')]);
    expect(wranglerVarProblems(toml, ['production'], NO_WRANGLER)).toEqual([expect.stringContaining('wrangler could not be loaded')]);
    // A file wrangler cannot parse: wrangler deploy would fail on it, and the checks do not take it for deploy 2.
    expect(wranglerVarProblems(`${withProductionAi(toml, 'false')}\nBROKEN =\n`)).toEqual([expect.stringContaining('wrangler cannot read wrangler.toml (Invalid TOML document')]);
    // Offline: wrangler asks the network for a newer version only when it shows its warnings (logWarningsWithUpgradeHint).
    expect(readFileSync(`${ROOT}/scripts/deploy3-guard.ts`, 'utf8')).toContain("wrangler.unstable_readConfig({ config: file, env: environment }, { hideWarnings: true })");
  });

  it('refuses when wrangler deploy would read another file than wrangler.toml: a wrangler.json or .jsonc, or a redirect', () => {
    expect(wranglerConfigFileProblems(ROOT)).toEqual([]);
    const dir = mkdtempSync(join(tmpdir(), 'ltc-guard-test-'));
    try {
      const app = join(dir, 'app');
      mkdirSync(app);
      writeFileSync(join(app, 'wrangler.toml'), toml);
      expect(wranglerConfigFileProblems(app)).toEqual([]);
      // Wrangler prefers wrangler.jsonc to wrangler.toml in the same directory.
      writeFileSync(join(app, 'wrangler.jsonc'), '{ "name": "x", "env": { "production": { "vars": { "AI_ENABLED": "true" } } } }');
      expect(wranglerConfigFileProblems(app)).toEqual([expect.stringContaining(`wrangler deploy would read ${join(app, 'wrangler.jsonc')}, not ${join(app, 'wrangler.toml')}`)]);
      rmSync(join(app, 'wrangler.jsonc'));
      // And a wrangler.json in any directory above to a wrangler.toml here.
      writeFileSync(join(dir, 'wrangler.json'), '{}');
      expect(wranglerConfigFileProblems(app)).toEqual([expect.stringContaining(`wrangler deploy would read ${join(dir, 'wrangler.json')}`)]);
      rmSync(join(dir, 'wrangler.json'));
      // A deploy redirect, as a build tool writes it.
      mkdirSync(join(app, '.wrangler', 'deploy'), { recursive: true });
      mkdirSync(join(app, 'dist'));
      writeFileSync(join(app, 'dist', 'wrangler.json'), '{}');
      writeFileSync(join(app, '.wrangler', 'deploy', 'config.json'), '{ "configPath": "../../dist/wrangler.json" }');
      expect(wranglerConfigFileProblems(app)).toEqual([expect.stringContaining(`wrangler deploy would read ${join(app, 'dist', 'wrangler.json')}`)]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    // check:golive, which deploy:production runs first, asks it, for this repository.
    expect(readFileSync(`${ROOT}/scripts/build-site.ts`, 'utf8')).toContain('const configFile = wranglerConfigFileProblems(ROOT);');
  });
});
