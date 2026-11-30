import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  MIGRATION,
  OWNER_CONFIRMED,
  deploy3Headline,
  deploy3Problems,
  escapedTomlKey,
  productionSiteFeatures,
  tomlSectionString,
  tomlTableName,
  unreadVarProblems,
  wranglerConfigFileProblems,
  wranglerVarProblems,
} from '../../scripts/deploy3-guard';
import { DEPLOY_2_BUILD_ENV } from './helpers/production-switches';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const toml = readFileSync(`${ROOT}/wrangler.toml`, 'utf8');
const pkg = JSON.parse(readFileSync(`${ROOT}/package.json`, 'utf8')) as { scripts: Record<string, string> };
const BOTH = { [OWNER_CONFIRMED.name]: OWNER_CONFIRMED.value, [MIGRATION.name]: MIGRATION.value };
/** package.json's scripts as deploy 2 deployed them: a deploy:production that builds no "ai" and runs no guard. */
const DEPLOY_2_SCRIPTS = { 'deploy:production': `SITE_FEATURES=${DEPLOY_2_BUILD_ENV.SITE_FEATURES} SITE_PDF=${DEPLOY_2_BUILD_ENV.SITE_PDF} npm run build:site && wrangler deploy --env production` };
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

describe('deploy 3 guard (owner: "npm run deploy:production refuses deploy 3 until I confirm")', () => {
  it('deploy:production runs the guard before anything else', () => {
    expect(pkg.scripts['deploy:production']!.startsWith('tsx scripts/deploy3-guard.ts && ')).toBe(true);
  });

  it('reads production\'s AI switch, not the top-level or staging one', () => {
    const text = '[vars]\nAI_ENABLED = "true"\n[env.staging.vars]\nAI_ENABLED = "true"\n[env.production.vars]\nAI_ENABLED = "false"\n[env.production.ai]\nbinding = "AI"\n';
    expect(tomlSectionString(text, 'env.production.vars', 'AI_ENABLED')).toBe('false');
    expect(deploy3Problems(text, {}, DEPLOY_2_SCRIPTS)).toEqual([]);
  });

  it('refuses this repository\'s production deploy without both confirmations', () => {
    expect(tomlSectionString(toml, 'env.production.vars', 'AI_ENABLED')).toBe('true');
    expect(deploy3Problems(toml, {}, pkg.scripts)).toHaveLength(2);
    expect(deploy3Problems(toml, { [OWNER_CONFIRMED.name]: OWNER_CONFIRMED.value }, pkg.scripts)).toHaveLength(1);
    expect(deploy3Problems(toml, { [MIGRATION.name]: MIGRATION.value }, pkg.scripts)).toHaveLength(1);
    expect(deploy3Problems(toml, { ...BOTH, [OWNER_CONFIRMED.name]: 'yes' }, pkg.scripts)).toHaveLength(1);
    expect(deploy3Problems(toml, BOTH, pkg.scripts)).toEqual([]);
  });

  it('AI_ENABLED "false" on this branch is still deploy 3\'s site: refused until 0009_ai.sql is applied, then passes (the soft off)', () => {
    expect(productionSiteFeatures(pkg.scripts)).toContain('ai');
    const off = withProductionAi(toml, 'false');
    expect(tomlSectionString(off, 'env.production.vars', 'AI_ENABLED')).toBe('false');
    const problems = deploy3Problems(off, {}, pkg.scripts);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(`${MIGRATION.name} is not "${MIGRATION.value}"`);
    expect(problems[0]).toContain('the AI pages, indexed, and the AI text of the terms and the privacy policy');
    expect(deploy3Headline(off, pkg.scripts)).toContain('AI_ENABLED = "false" on this branch does not make it deploy 2');
    // The owner's confirmation alone does not let the AI site out; the migration does (step 10, after deploy 3).
    expect(deploy3Problems(off, { [OWNER_CONFIRMED.name]: OWNER_CONFIRMED.value }, pkg.scripts)).toHaveLength(1);
    expect(deploy3Problems(off, { [MIGRATION.name]: MIGRATION.value }, pkg.scripts)).toEqual([]);
    // Deploy 2's state, switch off and no "ai" in the build: nothing to hold.
    expect(deploy3Problems(off, {}, DEPLOY_2_SCRIPTS)).toEqual([]);
    // Deploy 2's build with the switch on is still the switch of deploy 3.
    expect(deploy3Problems(toml, {}, DEPLOY_2_SCRIPTS)).toHaveLength(2);
  });

  // Each test below calls either the deploy 3 hold (deploy3Problems, deploy3Headline) or the checks of how
  // wrangler.toml is read that stay after deploy 3 (unreadVarProblems, wranglerVarProblems, wranglerConfigFileProblems),
  // never both, so the commit that records deploy 3 removes the hold's tests whole and keeps the others (GO-LIVE.md
  // section 12, "After the deploy"; OPS-R5-1). tests/node/deploy3-golive.test.ts checks that no test calls both.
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

  it('the deploy 3 hold reads a single-quoted switch, and refuses a switch written in a form it cannot read, even with both confirmations (OPS-4)', () => {
    const single = productionLine(toml, "AI_ENABLED = 'true'");
    expect(deploy3Problems(single, {}, DEPLOY_2_SCRIPTS)).toHaveLength(2);
    expect(deploy3Problems(single, BOTH, DEPLOY_2_SCRIPTS)).toEqual([]);
    const spaced = toml.replace('[env.production.vars]', '[ env.production.vars ] # production');
    expect(deploy3Problems(spaced, {}, DEPLOY_2_SCRIPTS)).toHaveLength(2);
    for (const line of UNREAD_FORMS) {
      const problems = deploy3Problems(productionLine(toml, line), BOTH, DEPLOY_2_SCRIPTS);
      expect(problems, line).toHaveLength(1);
      expect(problems[0], line).toContain('names AI_ENABLED in a form the deploy checks do not read');
    }
    const twice = productionLine(toml, 'AI_ENABLED = "false"\nAI_ENABLED = "true"');
    expect(deploy3Problems(twice, BOTH, DEPLOY_2_SCRIPTS)).toEqual([expect.stringContaining('sets AI_ENABLED a second time under [env.production.vars]')]);
    const inline = `${toml}\n[env.other]\nvars = { AI_ENABLED = "true" }\n`;
    expect(deploy3Problems(inline, BOTH, DEPLOY_2_SCRIPTS)).toEqual([expect.stringContaining('names AI_ENABLED in a form the deploy checks do not read')]);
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

  it('the deploy 3 hold refuses a quoted key with an escape whatever the shell says, and passes the real wrangler.toml and deploy 2\'s state (OPS4-ESCAPED-KEY)', () => {
    const escaped = withProductionLine(toml, ESCAPED_SWITCH);
    // Refused whatever the shell says and whichever site deploy:production builds (deploy 2's state passed before).
    for (const scripts of [pkg.scripts, DEPLOY_2_SCRIPTS]) {
      for (const env of [{}, { [MIGRATION.name]: MIGRATION.value }, BOTH]) {
        expect(deploy3Problems(escaped, env, scripts), JSON.stringify(env)).toEqual([expect.stringContaining('writes the key "AI_ENABLED" as a quoted string with an escape')]);
      }
    }
    // The real wrangler.toml passes, and so does deploy 2's state (its switch off, a site without "ai").
    expect(deploy3Problems(toml, BOTH, pkg.scripts)).toEqual([]);
    expect(deploy3Problems(withProductionAi(toml, 'false'), {}, DEPLOY_2_SCRIPTS)).toEqual([]);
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

  it('the deploy 3 hold refuses a switch hidden after a table header in a multi-line string, and holds the same file without it (OPS4-ESCAPED-KEY)', () => {
    expect(deploy3Problems(HIDDEN_SWITCH, {}, DEPLOY_2_SCRIPTS)).toEqual([HIDDEN_REFUSAL]);
    expect(deploy3Problems(HIDDEN_SWITCH, BOTH, pkg.scripts)).toEqual([HIDDEN_REFUSAL]);
    const plain = HIDDEN_SWITCH.replace("NOTE = '''\n[vars]\n'''\n", '');
    expect(deploy3Problems(plain, {}, DEPLOY_2_SCRIPTS)).toHaveLength(2);
    expect(deploy3Problems(plain, BOTH, DEPLOY_2_SCRIPTS)).toEqual([]);
  });

  it('refuses when wrangler cannot be loaded or cannot read wrangler.toml', () => {
    expect(wranglerConfigFileProblems(ROOT, NO_WRANGLER)).toEqual([expect.stringContaining('wrangler could not be loaded')]);
    expect(wranglerVarProblems(toml, ['production'], NO_WRANGLER)).toEqual([expect.stringContaining('wrangler could not be loaded')]);
    // A file wrangler cannot parse: wrangler deploy would fail on it, and the checks do not take it for deploy 2.
    expect(wranglerVarProblems(`${withProductionAi(toml, 'false')}\nBROKEN =\n`)).toEqual([expect.stringContaining('wrangler cannot read wrangler.toml (Invalid TOML document')]);
    // Offline: wrangler asks the network for a newer version only when it shows its warnings (logWarningsWithUpgradeHint).
    expect(readFileSync(`${ROOT}/scripts/deploy3-guard.ts`, 'utf8')).toContain("wrangler.unstable_readConfig({ config: file, env: environment }, { hideWarnings: true })");
  });

  it('the deploy 3 hold refuses when wrangler cannot be loaded or cannot read wrangler.toml', () => {
    expect(deploy3Problems(toml, BOTH, pkg.scripts, NO_WRANGLER)).toEqual([expect.stringContaining('wrangler could not be loaded')]);
    expect(deploy3Problems(withProductionAi(toml, 'false'), {}, DEPLOY_2_SCRIPTS, NO_WRANGLER)).toEqual([expect.stringContaining('wrangler could not be loaded')]);
    expect(deploy3Problems(`${withProductionAi(toml, 'false')}\nBROKEN =\n`, {}, DEPLOY_2_SCRIPTS)).toEqual([expect.stringContaining('wrangler cannot read wrangler.toml (Invalid TOML document')]);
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
    // Both commands that deploy:production runs first ask it, for this repository.
    expect(readFileSync(`${ROOT}/scripts/deploy3-guard.ts`, 'utf8')).toContain('const configFile = wranglerConfigFileProblems(root);');
    expect(readFileSync(`${ROOT}/scripts/build-site.ts`, 'utf8')).toContain('const configFile = wranglerConfigFileProblems(ROOT);');
  });

  it('refuses when the production section or the site build cannot be found', () => {
    expect(deploy3Problems('[vars]\nAI_ENABLED = "false"\n', BOTH, pkg.scripts)).toHaveLength(1);
    expect(deploy3Problems(toml, BOTH, { 'deploy:production': 'wrangler deploy --env production' })).toHaveLength(1);
    expect(productionSiteFeatures({})).toBeNull();
  });

  it('the script exits 1 without the confirmations and 0 with them', () => {
    const run = (env: Record<string, string>): number => {
      try {
        execFileSync(process.execPath, ['--import', 'tsx', 'scripts/deploy3-guard.ts'], { cwd: ROOT, env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', ...env }, stdio: 'pipe' });
        return 0;
      } catch (error) {
        return (error as { status?: number }).status ?? -1;
      }
    };
    expect(run({})).toBe(1);
    // It loads wrangler and reads wrangler.toml through it, offline; about 1.5 s on its own (OPS4-ESCAPED-KEY).
    const started = Date.now();
    expect(run(BOTH)).toBe(0);
    expect(Date.now() - started).toBeLessThan(15_000);
  });
});
