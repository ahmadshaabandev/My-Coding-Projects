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
 * Deploy 3 is also its site: while package.json's deploy:production builds the site feature `ai` (the AI
 * pages, indexed, and the AI text of the terms and the privacy policy), it refuses unless the shell sets
 * DEPLOY3_MIGRATION, whatever AI_ENABLED says. So `AI_ENABLED = "false"` on this branch does not turn it
 * into deploy 2; the soft off of GO-LIVE.md section 12 step 10, after deploy 3, still passes (the
 * migration is applied by then). With neither the switch nor `ai`, as at deploy 2, it passes.
 * GO-LIVE.md section 12 says when to set the variables.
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

/**
 * The site features package.json's deploy:production builds: its SITE_FEATURES in front of `npm run build:site`
 * (as deployBuildEnv of scripts/build-site.ts reads it), [] without one, null when it runs no such step.
 */
export function productionSiteFeatures(scripts: Readonly<Record<string, string>>): string[] | null {
  const step = (scripts['deploy:production'] ?? '')
    .split('&&')
    .map((part) => part.trim())
    .find((part) => part.endsWith('npm run build:site'));
  if (!step) return null;
  const assignment = step.split(/\s+/).find((part) => part.startsWith('SITE_FEATURES='));
  return assignment ? assignment.slice('SITE_FEATURES='.length).split(',').map((feature) => feature.trim()).filter(Boolean) : [];
}

/** What deploy:production would ship of deploy 3: its switch (and its site), its site with the switch off, or nothing. */
export function deploy3Part(toml: string, scripts: Readonly<Record<string, string>>): 'switch' | 'site' | null {
  if (tomlSectionString(toml, 'env.production.vars', 'AI_ENABLED') === 'true') return 'switch';
  return productionSiteFeatures(scripts)?.includes('ai') ? 'site' : null;
}

/** The first line of a refusal, after "Refused: " or "Go-live check FAILED: ". */
export function deploy3Headline(toml: string, scripts: Readonly<Record<string, string>>): string {
  return deploy3Part(toml, scripts) === 'switch'
    ? 'this deploy:production would ship deploy 3, the AI image tools (AI_ENABLED = "true" under [env.production.vars])'
    : 'this deploy:production would publish deploy 3\'s site (package.json deploy:production builds the site feature "ai") with AI_ENABLED off; AI_ENABLED = "false" on this branch does not make it deploy 2';
}

/** Why deploy:production must not run now (empty: it may). */
export function deploy3Problems(toml: string, env: Record<string, string | undefined>, scripts: Readonly<Record<string, string>>): string[] {
  if (!/^\s*\[env\.production\.vars\]\s*$/m.test(toml)) return ['wrangler.toml has no [env.production.vars] section, so the deploy 3 switch cannot be read.'];
  if (productionSiteFeatures(scripts) === null) return ['package.json "deploy:production" runs no `npm run build:site`, so the site it would publish cannot be read.'];
  const part = deploy3Part(toml, scripts);
  if (part === null) return [];
  const problems: string[] = [];
  if (part === 'switch' && env[OWNER_CONFIRMED.name] !== OWNER_CONFIRMED.value) {
    problems.push(
      `${OWNER_CONFIRMED.name} is not "${OWNER_CONFIRMED.value}": the owner has not confirmed Whop's rules on AI images and the phone QR scan (GO-LIVE.md section 12, step 1).`,
    );
  }
  if (env[MIGRATION.name] !== MIGRATION.value) {
    problems.push(
      part === 'switch'
        ? `${MIGRATION.name} is not "${MIGRATION.value}": apply 0009_ai.sql to production's D1 once, first (GO-LIVE.md section 12).`
        : `${MIGRATION.name} is not "${MIGRATION.value}": the site with "ai" (the AI pages, indexed, and the AI text of the terms and the privacy policy) goes out only with deploy 3, once 0009_ai.sql is applied, or later as its soft off (GO-LIVE.md section 12, steps 5 and 10).`,
    );
  }
  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const toml = readFileSync(fileURLToPath(new URL('../wrangler.toml', import.meta.url)), 'utf8');
  const scripts = (JSON.parse(readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8')) as { scripts?: Record<string, string> }).scripts ?? {};
  const problems = deploy3Problems(toml, process.env, scripts);
  if (problems.length > 0) {
    console.error(`Refused: ${deploy3Headline(toml, scripts)}.`);
    for (const problem of problems) console.error(`- ${problem}`);
    console.error(
      'Until deploy 3 is out, another production deploy is built from deploy 2\'s state (a git worktree at 6779ffa plus the one change), or uses wrangler rollback where that is enough. See GO-LIVE.md section 12.',
    );
    process.exit(1);
  }
  console.log('Deploy 3 guard passed.');
}
