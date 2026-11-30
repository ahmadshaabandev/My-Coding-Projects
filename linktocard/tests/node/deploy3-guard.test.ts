import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MIGRATION, OWNER_CONFIRMED, deploy3Headline, deploy3Problems, productionSiteFeatures, tomlSectionString, tomlTableName, unreadVarProblems } from '../../scripts/deploy3-guard';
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

  it('reads a single-quoted switch, and refuses a switch written in a form it cannot read (OPS-4)', () => {
    /** `text` with the AI_ENABLED line of [env.production.vars] replaced by `line`. */
    const productionLine = (text: string, line: string): string => text.replace(/(\[env\.production\.vars\][\s\S]*?)AI_ENABLED = "true"/, (_, before: string) => `${before}${line}`);
    expect(unreadVarProblems(toml)).toEqual([]);
    // A TOML literal string is a string to wrangler: 'true' is the switch on.
    const single = productionLine(toml, "AI_ENABLED = 'true'");
    expect(single).not.toBe(toml);
    expect(tomlSectionString(single, 'env.production.vars', 'AI_ENABLED')).toBe('true');
    expect(deploy3Problems(single, {}, DEPLOY_2_SCRIPTS)).toHaveLength(2);
    expect(deploy3Problems(single, BOTH, DEPLOY_2_SCRIPTS)).toEqual([]);
    // Headers with the spaces, quotes and comments TOML allows name the same table.
    expect(['[ env.production.vars ]', '[env."production".vars] # note', "[env . 'production' . vars]"].map(tomlTableName)).toEqual(['env.production.vars', 'env.production.vars', 'env.production.vars']);
    expect(tomlTableName('[[env.production.ratelimits]]')).toBe('[[env.production.ratelimits]]');
    const spaced = toml.replace('[env.production.vars]', '[ env.production.vars ] # production');
    expect(tomlSectionString(spaced, 'env.production.vars', 'AI_ENABLED')).toBe('true');
    expect(deploy3Problems(spaced, {}, DEPLOY_2_SCRIPTS)).toHaveLength(2);
    // Forms wrangler reads that these readers do not: refused, even with both confirmations set.
    const unread = ['AI_ENABLED = "tr\\u0075e"', 'AI_ENABLED = """true"""', "AI_ENABLED = '''true'''", '"AI_ENABLED" = "true"', 'AI_ENABLED = true', 'AI_ENABLED = "true" "x"'];
    for (const line of unread) {
      const problems = deploy3Problems(productionLine(toml, line), BOTH, DEPLOY_2_SCRIPTS);
      expect(problems, line).toHaveLength(1);
      expect(problems[0], line).toContain('names AI_ENABLED in a form the deploy checks do not read');
    }
    const twice = productionLine(toml, 'AI_ENABLED = "false"\nAI_ENABLED = "true"');
    expect(deploy3Problems(twice, BOTH, DEPLOY_2_SCRIPTS)).toEqual([expect.stringContaining('sets AI_ENABLED a second time under [env.production.vars]')]);
    const inline = `${toml}\n[env.other]\nvars = { AI_ENABLED = "true" }\n`;
    expect(deploy3Problems(inline, BOTH, DEPLOY_2_SCRIPTS)).toEqual([expect.stringContaining('names AI_ENABLED in a form the deploy checks do not read')]);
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
    expect(run(BOTH)).toBe(0);
  });
});
