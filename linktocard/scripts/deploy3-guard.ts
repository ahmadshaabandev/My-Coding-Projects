/**
 * The deploy 3 hold. Owner's words of 2026-11-30: "I allow migration 0009_ai.sql to be applied once,
 * at deploy 3 only. Do not deploy 3 until I confirm Whop's rules on AI images and do the phone QR scan."
 * And: "land the pre-deploy guard first, so npm run deploy:production refuses deploy 3 until I confirm."
 *
 * `npm run deploy:production` runs this script first. While `[env.production.vars]` in wrangler.toml
 * sets `AI_ENABLED = "true"` (deploy 3's switch), it refuses (exit 1) unless the shell sets both:
 *
 *   DEPLOY3_OWNER_CONFIRMED=whop-ai-rules,phone-qr-scan   the owner confirmed both, in writing
 *   DEPLOY3_MIGRATION=0009_ai.sql                         0009_ai.sql is applied to production's D1
 *
 * GO-LIVE.md section 12 says when to set them. With `AI_ENABLED` anything but "true", it passes.
 * It guards the npm script only: a bare `wrangler deploy --env production` does not run it.
 * Once deploy 3 is live, the commit that records it removes this script from deploy:production.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const OWNER_CONFIRMED = { name: 'DEPLOY3_OWNER_CONFIRMED', value: 'whop-ai-rules,phone-qr-scan' } as const;
export const MIGRATION = { name: 'DEPLOY3_MIGRATION', value: '0009_ai.sql' } as const;

/** The string value of `key` in the TOML section `[section]`, or null when the section or the key is missing. */
export function tomlSectionString(toml: string, section: string, key: string): string | null {
  let inSection = false;
  for (const raw of toml.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('[')) {
      inSection = line === `[${section}]`;
      continue;
    }
    if (!inSection) continue;
    const match = /^([A-Za-z0-9_]+)\s*=\s*"([^"]*)"/.exec(line);
    if (match && match[1] === key) return match[2]!;
  }
  return null;
}

/** Why deploy:production must not run now (empty: it may). */
export function deploy3Problems(toml: string, env: Record<string, string | undefined>): string[] {
  if (!/^\s*\[env\.production\.vars\]\s*$/m.test(toml)) return ['wrangler.toml has no [env.production.vars] section, so the deploy 3 switch cannot be read.'];
  if (tomlSectionString(toml, 'env.production.vars', 'AI_ENABLED') !== 'true') return [];
  const problems: string[] = [];
  if (env[OWNER_CONFIRMED.name] !== OWNER_CONFIRMED.value) {
    problems.push(
      `${OWNER_CONFIRMED.name} is not "${OWNER_CONFIRMED.value}": the owner has not confirmed Whop's rules on AI images and the phone QR scan (GO-LIVE.md section 12, step 1).`,
    );
  }
  if (env[MIGRATION.name] !== MIGRATION.value) {
    problems.push(`${MIGRATION.name} is not "${MIGRATION.value}": apply 0009_ai.sql to production's D1 once, first (GO-LIVE.md section 12).`);
  }
  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const toml = readFileSync(fileURLToPath(new URL('../wrangler.toml', import.meta.url)), 'utf8');
  const problems = deploy3Problems(toml, process.env);
  if (problems.length > 0) {
    console.error('Refused: this deploy:production would ship deploy 3 (AI_ENABLED = "true" under [env.production.vars]).');
    for (const problem of problems) console.error(`- ${problem}`);
    console.error(
      'Until deploy 3 is out, another production deploy is built from deploy 2\'s state (a git worktree at 6779ffa plus the one change), or uses wrangler rollback where that is enough. See GO-LIVE.md section 12.',
    );
    process.exit(1);
  }
  console.log('Deploy 3 guard passed.');
}
