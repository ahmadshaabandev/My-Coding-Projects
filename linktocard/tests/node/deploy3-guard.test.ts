import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MIGRATION, OWNER_CONFIRMED, deploy3Problems, tomlSectionString } from '../../scripts/deploy3-guard';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const toml = readFileSync(`${ROOT}/wrangler.toml`, 'utf8');
const pkg = JSON.parse(readFileSync(`${ROOT}/package.json`, 'utf8')) as { scripts: Record<string, string> };
const BOTH = { [OWNER_CONFIRMED.name]: OWNER_CONFIRMED.value, [MIGRATION.name]: MIGRATION.value };

describe('deploy 3 guard (owner: "npm run deploy:production refuses deploy 3 until I confirm")', () => {
  it('deploy:production runs the guard before anything else', () => {
    expect(pkg.scripts['deploy:production']!.startsWith('tsx scripts/deploy3-guard.ts && ')).toBe(true);
  });

  it('reads production\'s AI switch, not the top-level or staging one', () => {
    const text = '[vars]\nAI_ENABLED = "true"\n[env.staging.vars]\nAI_ENABLED = "true"\n[env.production.vars]\nAI_ENABLED = "false"\n[env.production.ai]\nbinding = "AI"\n';
    expect(tomlSectionString(text, 'env.production.vars', 'AI_ENABLED')).toBe('false');
    expect(deploy3Problems(text, {})).toEqual([]);
  });

  it('refuses this repository\'s production deploy without both confirmations', () => {
    expect(tomlSectionString(toml, 'env.production.vars', 'AI_ENABLED')).toBe('true');
    expect(deploy3Problems(toml, {})).toHaveLength(2);
    expect(deploy3Problems(toml, { [OWNER_CONFIRMED.name]: OWNER_CONFIRMED.value })).toHaveLength(1);
    expect(deploy3Problems(toml, { [MIGRATION.name]: MIGRATION.value })).toHaveLength(1);
    expect(deploy3Problems(toml, { ...BOTH, [OWNER_CONFIRMED.name]: 'yes' })).toHaveLength(1);
    expect(deploy3Problems(toml, BOTH)).toEqual([]);
  });

  it('refuses when the production section cannot be found', () => {
    expect(deploy3Problems('[vars]\nAI_ENABLED = "false"\n', BOTH)).toHaveLength(1);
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
