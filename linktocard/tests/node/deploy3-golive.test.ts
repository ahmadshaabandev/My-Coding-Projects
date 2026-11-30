// Deploy safety around deploy 3 of the owner's rollout (the AI image tools in production; prepared on 2026-11-30 and
// held: "Do not deploy 3 until I confirm Whop's rules on AI images and do the phone QR scan."):
//   - `npm run check:golive`, which deploy:production runs right after scripts/deploy3-guard.ts, holds deploy 3 too:
//     while [env.production.vars] has AI_ENABLED = "true" it fails unless the shell says the owner confirmed and
//     0009_ai.sql is applied (goLiveDeploy3Problems), and it says how to deploy deploy 2's state instead (DS-1).
//     While deploy:production builds the site feature "ai" with the switch off, it is still deploy 3's site (the AI
//     pages, indexed, and the AI legal text), and it fails unless the shell says 0009_ai.sql is applied (OPS-1).
//   - It refuses a Cloudflare Turnstile test site key under [env.production.vars] (goLiveTurnstileProblems, MONEY-3).
//   - wrangler.toml keeps the approved daily AI spend caps: production raises neither budget above the defaults of AI in
//     src/config.ts (200,000 and 20,000 estimated neurons a day, about $2.20), and staging keeps its lower 20,000 and
//     2,000 (DS-3). It reads them as the Worker does (src/ai/budget.ts neuronBudgets: a positive whole number, else the
//     default), and pins those lines of the Worker.
//   - Each of these reads wrangler.toml line by line, and refuses where wrangler itself reads another value of the variable
//     (wranglerVarProblems of scripts/deploy3-guard.ts: a quoted key with an escape, a header hidden in a string), so
//     the value checked is the value `wrangler deploy` uses (OPS4-ESCAPED-KEY).
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AI } from '../../src/config';
import { DEPLOY3_HOLD_HELP, goLiveDeploy3Problems, goLiveTurnstileProblems, wranglerVars } from '../../scripts/build-site';
import { MIGRATION, OWNER_CONFIRMED, unreadVarProblems, wranglerVarProblems } from '../../scripts/deploy3-guard';
import { DEPLOY_2_BUILD_ENV } from './helpers/production-switches';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');
const toml = read('wrangler.toml');
const scripts = (JSON.parse(read('package.json')) as { scripts: Record<string, string> }).scripts;
const BOTH = { [OWNER_CONFIRMED.name]: OWNER_CONFIRMED.value, [MIGRATION.name]: MIGRATION.value };
/** package.json's scripts as deploy 2 deployed them: a deploy:production that builds no "ai". */
const DEPLOY_2_SCRIPTS = { 'deploy:production': `SITE_FEATURES=${DEPLOY_2_BUILD_ENV.SITE_FEATURES} SITE_PDF=${DEPLOY_2_BUILD_ENV.SITE_PDF} npm run build:site && wrangler deploy --env production` };

/** `text` with `NAME = "value"` in the table `[table]`: replaced where the table has it, else added as its first line; null removes it. */
function setVar(text: string, table: string, name: string, value: string | null): string {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => line.trim() === `[${table}]`);
  expect(start, `[${table}]`).toBeGreaterThanOrEqual(0);
  const next = lines.findIndex((line, index) => index > start && line.trim().startsWith('['));
  const end = next < 0 ? lines.length : next;
  const at = lines.findIndex((line, index) => index > start && index < end && line.trim().startsWith(`${name} =`));
  if (at >= 0) {
    if (value === null) lines.splice(at, 1);
    else lines[at] = `${name} = "${value}"`;
  } else if (value !== null) {
    lines.splice(start + 1, 0, `${name} = "${value}"`);
  }
  return lines.join('\n');
}

/** `npm run check:golive` on this repository, with the shell's deploy 3 variables, site settings and legal overrides cleared first. */
function checkGoLive(env: Record<string, string>): { status: number | null; output: string } {
  const result = spawnSync(process.execPath, [join(ROOT, 'node_modules/tsx/dist/cli.mjs'), 'scripts/build-site.ts', '--check-golive'], {
    cwd: ROOT,
    encoding: 'utf8',
    env: {
      ...process.env,
      SITE_LEGAL_NAME: '',
      SITE_LEGAL_ADDRESS: '',
      SITE_LEGAL_LOCALITY: '',
      SITE_URL: '',
      SITE_PDF: '',
      SITE_FEATURES: '',
      [OWNER_CONFIRMED.name]: '',
      [MIGRATION.name]: '',
      ...env,
    },
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

describe('check:golive holds deploy 3 until the owner confirms and 0009_ai.sql is applied (DS-1)', () => {
  it('refuses this repository\'s production deploy without both, says why and what to deploy instead, and passes with both', () => {
    // The repository holds deploy 3: production's switch is on.
    expect(wranglerVars(toml, 'env.production.vars').AI_ENABLED).toBe('true');

    const refused = checkGoLive({});
    expect(refused.status).toBe(1);
    expect(refused.output.match(/Go-live check FAILED/g)).toHaveLength(1);
    for (const words of [
      'Go-live check FAILED: this deploy:production would ship deploy 3, the AI image tools (AI_ENABLED = "true" under [env.production.vars])',
      `${OWNER_CONFIRMED.name} is not "${OWNER_CONFIRMED.value}"`,
      `${MIGRATION.name} is not "${MIGRATION.value}"`,
      'GO-LIVE.md section 12',
      'apply 0009_ai.sql to production\'s D1 once, first',
      "Whop's rules on AI images and the phone QR scan",
      'a git worktree at 6779ffa (the last deploy-2 commit) plus the one change',
      '`npx wrangler rollback` where that is enough',
    ]) {
      expect(refused.output, words).toContain(words);
    }
    expect(refused.output).not.toContain('Go-live check passed');

    // The owner's confirmation alone is not enough: the migration comes first.
    const confirmedOnly = checkGoLive({ [OWNER_CONFIRMED.name]: OWNER_CONFIRMED.value });
    expect(confirmedOnly.status).toBe(1);
    expect(confirmedOnly.output).toContain(`${MIGRATION.name} is not "${MIGRATION.value}"`);
    expect(confirmedOnly.output).not.toContain(`${OWNER_CONFIRMED.name} is not`);

    const passed = checkGoLive(BOTH);
    expect(passed.output).toContain('Go-live check passed');
    expect(passed.status).toBe(0);
  });

  it('reads production\'s switch from the text it is given, and needs each variable exactly', () => {
    const minimal = (production: string, staging = 'true'): string =>
      `[vars]\nAI_ENABLED = "true"\n\n[env.staging.vars]\nAI_ENABLED = "${staging}"\n\n[env.production.vars]\nAI_ENABLED = "${production}"\n\n[env.production.ai]\nbinding = "AI"\n`;
    // Deploy 2's state: production's switch off and a site build without "ai". Nothing to hold, whatever staging and
    // the top-level table say.
    expect(goLiveDeploy3Problems(minimal('false'), {}, DEPLOY_2_SCRIPTS)).toEqual([]);
    expect(goLiveDeploy3Problems(setVar(toml, 'env.production.vars', 'AI_ENABLED', 'false'), {}, DEPLOY_2_SCRIPTS)).toEqual([]);
    // This branch with the switch off is not deploy 2: its site still has "ai" (OPS-1). Held until 0009_ai.sql is
    // applied; then it is the soft off of step 10 and passes.
    const branchOff = setVar(toml, 'env.production.vars', 'AI_ENABLED', 'false');
    expect(goLiveDeploy3Problems(branchOff, {}, scripts)).toEqual([
      `${MIGRATION.name} is not "${MIGRATION.value}": the site with "ai" (the AI pages, indexed, and the AI text of the terms and the privacy policy) goes out only with deploy 3, once 0009_ai.sql is applied, or later as its soft off (GO-LIVE.md section 12, steps 5 and 10).`,
    ]);
    expect(goLiveDeploy3Problems(branchOff, { [MIGRATION.name]: MIGRATION.value }, scripts)).toEqual([]);
    // Deploy 3's state.
    expect(goLiveDeploy3Problems(minimal('true', 'false'), {}, scripts)).toHaveLength(2);
    expect(goLiveDeploy3Problems(minimal('true'), { [OWNER_CONFIRMED.name]: OWNER_CONFIRMED.value }, scripts)).toEqual([
      `${MIGRATION.name} is not "${MIGRATION.value}": apply 0009_ai.sql to production's D1 once, first (GO-LIVE.md section 12).`,
    ]);
    expect(goLiveDeploy3Problems(minimal('true'), { [MIGRATION.name]: MIGRATION.value }, scripts)).toHaveLength(1);
    for (const wrong of ['', '1', 'yes', 'true', '0009', '0009_ai', ' 0009_ai.sql']) {
      expect(goLiveDeploy3Problems(minimal('true'), { ...BOTH, [MIGRATION.name]: wrong }, scripts), wrong).toHaveLength(1);
      expect(goLiveDeploy3Problems(minimal('true'), { ...BOTH, [OWNER_CONFIRMED.name]: wrong }, scripts), wrong).toHaveLength(1);
      expect(goLiveDeploy3Problems(branchOff, { [MIGRATION.name]: wrong }, scripts), wrong).toHaveLength(1);
    }
    expect(goLiveDeploy3Problems(minimal('true'), BOTH, scripts)).toEqual([]);
    expect(goLiveDeploy3Problems(toml, BOTH, scripts)).toEqual([]);
    // A wrangler.toml whose production table cannot be found is refused, not waved through.
    expect(goLiveDeploy3Problems('[vars]\nAI_ENABLED = "false"\n', BOTH, scripts)).toHaveLength(1);
  });

  it('points at runbook steps that exist: GO-LIVE.md section 12 steps 1, 5 and 7, and the way to deploy deploy 2\'s state', () => {
    const golive = read('GO-LIVE.md');
    const section = golive.slice(golive.indexOf('## 12. '));
    expect(section.length).toBeGreaterThan(1000);
    expect(section).toMatch(/^1\. \*\*Your decisions\*\*/m);
    expect(section).toMatch(/^5\. \*\*Apply `0009_ai\.sql`, once\.\*\*/m);
    expect(section).toMatch(/^6\. \*\*The guard's two variables\*\*/m);
    expect(section).toMatch(/^7\. \*\*Production\*\*, at once/m);
    expect(section).toContain('**Another production deploy before deploy 3.**');
    expect(section).toContain('git worktree add --detach /tmp/ltc-deploy2 6779ffa');
    const help = DEPLOY3_HOLD_HELP.join('\n');
    for (const words of ['(step 1)', '(step 5)', '(step 7)', '"Another production deploy before deploy 3"', '6779ffa']) expect(help, words).toContain(words);
  });
});

describe("the runbook keeps the owner's deploy 3 decisions in its numbered order (third review)", () => {
  const golive = read('GO-LIVE.md');
  const flat = (text: string): string => text.replace(/\s+/g, ' ');
  const section = (start: string, end: string): string => {
    const from = golive.indexOf(start);
    const to = golive.indexOf(end, from + 1);
    expect(from, start).toBeGreaterThanOrEqual(0);
    expect(to, end).toBeGreaterThan(from);
    return golive.slice(from, to);
  };
  const twelve = golive.slice(golive.indexOf('## 12. '));
  /** Step `n` of section 12's numbered order, up to the next step. */
  const step = (n: number): string => {
    const from = twelve.search(new RegExp(`^${n}\\. \\*\\*`, 'm'));
    const to = twelve.slice(from + 1).search(new RegExp(`^${n + 1}\\. \\*\\*`, 'm'));
    expect(from, `step ${n}`).toBeGreaterThanOrEqual(0);
    return twelve.slice(from, to < 0 ? undefined : from + 1 + to);
  };

  it('deletes the AI abuse reports from the support mailbox every week, which keeps draft 14 true (RUNBOOK-MAILBOX-90D)', () => {
    // The subject reportAbuse sends, read from the code, so the runbook's search finds what the Worker sends.
    const subject = /subject: '(Link To Card: AI image abuse report)'/.exec(read('src/ai/service.ts'))?.[1];
    expect(subject).toBe('Link To Card: AI image abuse report');
    const seven = section('## 7. After launch', '## 8. ');
    const weekly = flat(seven.slice(seven.indexOf('- [ ] Every week, with the AI image tools'), seven.indexOf('- [ ] Changing a price id')));
    for (const words of [`\`${subject}\``, 'Staging sends them already', 'section 12, step 5 on', 'once its matter is handled', 'every report older than 80 days', 'any reply or forward that quotes one', "empty the mailbox's Trash", '"Abuse reports in our support mailbox: deleted once the matter is handled, and at the latest 90 days after the report"', 'Nothing in the code deletes mail', '`AI.abuse.retentionDays`']) {
      expect(weekly, words).toContain(words);
    }
    // Section 12 step 1 (d) and GO-LIVE-AI.md point at it.
    expect(flat(step(1))).toContain("the mailbox copy is deleted by section 7's weekly step for the abuse reports");
    const wrong = flat(read('GO-LIVE-AI.md').split('## If something is wrong')[1]!.split('## ')[0]!);
    expect(wrong).toContain(`subject \`${subject}\`): delete it once its matter is handled, and any older than 80 days, with its replies and forwards, then empty the Trash (GO-LIVE.md section 7`);
  });

  it('sets the legal date to the deploy day in step 2, before the suites, and step 9 checks it exactly (RUNBOOK-LEGAL-DATE)', () => {
    const two = step(2);
    expect(two).toMatch(/^2\. \*\*The legal date, then the suites\*\*/);
    const words = '"Use the actual deploy day as the date."';
    expect(flat(two)).toContain(words);
    // (a) the date and its pins, committed, then (b) the suites on that commit.
    const date = flat(two).indexOf('Set `updated.ai` in the front matter of `site/content/terms.md` and `site/content/privacy.md` to that day, update the pins "The legal date" lists, and commit');
    const suites = two.indexOf('npm test');
    expect(date).toBeGreaterThan(0);
    expect(suites).toBeGreaterThan(two.indexOf('(b) Then, on that commit'));
    expect(flat(two)).toContain('If the deploy slips to another UTC day before step 5, do (a) again with the new day, then (b) and step 3 on the new commit.');
    // "The legal date" says the same; no step before 2 changes the date, and step 9 accepts no other day.
    expect(flat(section('**The legal date.**', 'In this order'))).toContain('So the first part of step 2, (a), sets `updated.ai` on both pages to the deploy day (UTC)');
    expect(flat(step(9))).toContain('both say "Last updated: " with the deploy day, the day step 2 (a) set, exactly');
    expect(step(9)).not.toContain('(or the deploy day');
  });

  it('lists the accounts before step 4 and goes on only with the owner\'s own one (RUNBOOK-RECOUNT)', () => {
    const one = flat(step(1));
    expect(one).toContain('Before step 4, before anything that cannot be undone, you list the accounts again, read only, in your own terminal');
    expect(one).toContain('`npx wrangler d1 execute DB --env production --remote --command "SELECT id, email, created_at FROM users WHERE deletion_requested_at IS NULL"`');
    expect(one).toContain('Go on only if it prints exactly one row and that row is your own account');
    expect(one).not.toContain('Before step 7');
    expect(one).not.toContain('SELECT COUNT(*) AS n FROM users WHERE deletion_requested_at IS NULL');
    // No email address in section 12 but the support mailbox's.
    expect([...twelve.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)].map((match) => match[0]).filter((address) => address !== 'support@linktocard.com')).toEqual([]);
  });

  it('says drafts 12 to 15 are approved and in the privacy policy, in section 9 and in section 12 (RUNBOOK-SEC9-STALE)', () => {
    const nine = flat(section('## 9. Privacy policy upkeep', '## 9b. '));
    expect(nine).not.toContain('open before deploy 3');
    expect(nine).not.toContain('does not yet say');
    expect(nine).toContain('are drafts 13 and 14: approved by Ahmad on 2026-11-30 and in `site/content/privacy.md`');
    expect(nine).toContain("deleted by section 7's weekly step for the abuse reports, which keeps draft 14 true");
    expect(flat(twelve.slice(0, twelve.indexOf('**The deploy 3 guard')))).toContain('print their AI text with drafts 8 and 9, and the privacy policy with drafts 12 to 15 too (step 1 (d))');
  });
});

describe('check:golive refuses a Turnstile test site key in production (MONEY-3)', () => {
  // Cloudflare's documented test site keys: always pass (visible, invisible), always block (visible, invisible), always ask.
  const TEST_KEYS = ['1x00000000000000000000AA', '1x00000000000000000000BB', '2x00000000000000000000AB', '2x00000000000000000000BB', '3x00000000000000000000FF'];

  it('refuses each test key under [env.production.vars], and names the key and the runbook', () => {
    for (const key of TEST_KEYS) {
      const problems = goLiveTurnstileProblems(setVar(toml, 'env.production.vars', 'TURNSTILE_SITE_KEY', key));
      expect(problems, key).toHaveLength(1);
      expect(problems[0], key).toContain(`TURNSTILE_SITE_KEY in [env.production.vars] is "${key}", one of Cloudflare's Turnstile test site keys`);
      expect(problems[0], key).toContain('GO-LIVE.md section 9b');
    }
  });

  it('reads a single-quoted key too, and check:golive refuses a key written in a form it cannot read (OPS-4)', () => {
    const key = TEST_KEYS[0]!;
    const withKey = setVar(toml, 'env.production.vars', 'TURNSTILE_SITE_KEY', key);
    expect(goLiveTurnstileProblems(withKey.replace(`TURNSTILE_SITE_KEY = "${key}"`, `TURNSTILE_SITE_KEY = '${key}'`))).toHaveLength(1);
    const escaped = withKey.replace(`TURNSTILE_SITE_KEY = "${key}"`, `TURNSTILE_SITE_KEY = "\\u0031${key.slice(1)}"`);
    expect(goLiveDeploy3Problems(escaped, BOTH, scripts)).toEqual([expect.stringContaining('names TURNSTILE_SITE_KEY in a form the deploy checks do not read')]);
  });

  it('check:golive refuses a test key that only wrangler reads: a quoted key with an escape (OPS4-ESCAPED-KEY)', () => {
    const key = TEST_KEYS[0]!;
    const escaped = setVar(toml, 'env.production.vars', 'AI_ENABLED', 'true').replace('[env.production.vars]', `[env.production.vars]\n"TURNSTILE_SITE_\\u004BEY" = "${key}"`);
    // The line reader sees no key, so the Turnstile check alone would let it through; wrangler deploys it.
    expect(wranglerVars(escaped, 'env.production.vars').TURNSTILE_SITE_KEY).toBeUndefined();
    expect(goLiveTurnstileProblems(escaped)).toEqual([]);
    expect(wranglerVarProblems(escaped)).toEqual([
      `wrangler reads TURNSTILE_SITE_KEY under [env.production.vars] as "${key}", but the deploy checks read no value: write it as TURNSTILE_SITE_KEY = "value", on a line of its own under [env.production.vars].`,
    ]);
    // check:golive runs goLiveDeploy3Problems, which refuses it with both deploy 3 variables set, and on deploy 2's build.
    for (const build of [scripts, DEPLOY_2_SCRIPTS]) {
      expect(goLiveDeploy3Problems(escaped, BOTH, build)).toEqual([expect.stringContaining('writes the key "TURNSTILE_SITE_KEY" as a quoted string with an escape')]);
    }
  });

  it('lets a real widget key through, and no key at all (the free AI previews then fail closed)', () => {
    expect(goLiveTurnstileProblems(setVar(toml, 'env.production.vars', 'TURNSTILE_SITE_KEY', '0x4AAAAAAAproductionsitekey'))).toEqual([]);
    expect(wranglerVars(toml, 'env.production.vars').TURNSTILE_SITE_KEY).toBeUndefined();
    expect(goLiveTurnstileProblems(toml)).toEqual([]);
  });

  it('reads production only: staging keeps its always-pass test key', () => {
    expect(wranglerVars(toml, 'env.staging.vars').TURNSTILE_SITE_KEY).toBe('1x00000000000000000000AA');
    expect(goLiveTurnstileProblems(toml)).toEqual([]);
    // check:golive runs it on wrangler.toml (the CLI test above passes only because it finds nothing).
    expect(read('scripts/build-site.ts')).toContain('const turnstile = goLiveTurnstileProblems(toml);');
  });
});

describe("wrangler.toml keeps the approved daily AI spend caps (DS-3; Ahmad's numbers of 2026-11-30)", () => {
  const BUDGETS = [
    ['AI_DAILY_NEURON_BUDGET', 'all', 'AI.dailyNeuronBudget', '20000'],
    ['AI_FREE_DAILY_NEURON_BUDGET', 'free', 'AI.freeDailyNeuronBudget', '2000'],
  ] as const;

  /** One budget as the Worker reads it (src/ai/budget.ts positiveInteger, then the default of AI). */
  const effective = (raw: string | undefined, fallback: number): number => {
    const value = raw?.trim() ?? '';
    return /^\d+$/.test(value) && Number(value) > 0 ? Number(value) : fallback;
  };

  /**
   * What is wrong with the budgets of `text`: production's must not rise above the defaults of AI in src/config.ts
   * (unset is the default; lower is the documented way to spend less, GO-LIVE-AI.md "Spending"), and a value the
   * Worker would ignore is wrong too; staging's are exactly the lower 20,000 and 2,000.
   */
  function budgetProblems(text: string): string[] {
    // A budget written in a form wranglerVars does not read is refused, not taken as unset (OPS-4), and so is one that
    // wrangler reads otherwise, in production or on staging (OPS4-ESCAPED-KEY).
    const problems: string[] = [...unreadVarProblems(text), ...wranglerVarProblems(text, ['production', 'staging'])].filter((problem) => problem.includes('NEURON_BUDGET'));
    const production = wranglerVars(text, 'env.production.vars');
    const staging = wranglerVars(text, 'env.staging.vars');
    const defaults = { all: AI.dailyNeuronBudget, free: AI.freeDailyNeuronBudget };
    for (const [name, key, field, stagingValue] of BUDGETS) {
      const value = production[name];
      if (value !== undefined && effective(value, 0) === 0) problems.push(`production ${name} "${value}" is not a positive whole number, so the Worker ignores it`);
      if (effective(value, defaults[key]) > defaults[key]) problems.push(`production ${name} "${value}" is above ${field} (${defaults[key]})`);
      if (staging[name] !== stagingValue) problems.push(`staging ${name} is ${staging[name] === undefined ? 'not set' : `"${staging[name]}"`}, not "${stagingValue}"`);
    }
    return problems;
  }

  it('reads the budgets as the Worker does', () => {
    const budget = read('src/ai/budget.ts');
    expect(budget).toContain('all: positiveInteger(env.AI_DAILY_NEURON_BUDGET) ?? AI.dailyNeuronBudget,');
    expect(budget).toContain('free: positiveInteger(env.AI_FREE_DAILY_NEURON_BUDGET) ?? AI.freeDailyNeuronBudget,');
    expect(budget).toContain("return /^\\d+$/.test(value) && Number(value) > 0 ? Number(value) : null;");
    expect([effective(undefined, 7), effective('', 7), effective('0', 7), effective('50,000', 7), effective(' 12 ', 7), effective('2000000', 7)]).toEqual([7, 7, 7, 7, 12, 2_000_000]);
  });

  it('production raises neither budget, staging keeps 20,000 and 2,000, and the defaults are the approved 200,000 and 20,000', () => {
    expect(budgetProblems(toml)).toEqual([]);
    expect(wranglerVars(toml, 'env.staging.vars')).toMatchObject({ AI_DAILY_NEURON_BUDGET: '20000', AI_FREE_DAILY_NEURON_BUDGET: '2000' });
    expect([AI.dailyNeuronBudget, AI.freeDailyNeuronBudget]).toEqual([200_000, 20_000]);
    // $0.011 per 1,000 neurons: the global cap is about $2.20 a day, staging's about $0.22.
    expect((AI.dailyNeuronBudget / 1000) * 0.011).toBeCloseTo(2.2, 10);
    expect((Number(wranglerVars(toml, 'env.staging.vars').AI_DAILY_NEURON_BUDGET) / 1000) * 0.011).toBeCloseTo(0.22, 10);
  });

  it("catches the review's mutation: production's budgets raised tenfold, staging's put back up", () => {
    const production = (name: string, value: string | null, text = toml): string => setVar(text, 'env.production.vars', name, value);
    const staging = (name: string, value: string | null, text = toml): string => setVar(text, 'env.staging.vars', name, value);
    expect(budgetProblems(production('AI_DAILY_NEURON_BUDGET', '2000000'))).toEqual(['production AI_DAILY_NEURON_BUDGET "2000000" is above AI.dailyNeuronBudget (200000)']);
    expect(budgetProblems(production('AI_FREE_DAILY_NEURON_BUDGET', '200000'))).toEqual(['production AI_FREE_DAILY_NEURON_BUDGET "200000" is above AI.freeDailyNeuronBudget (20000)']);
    expect(budgetProblems(staging('AI_DAILY_NEURON_BUDGET', '200000'))).toEqual(['staging AI_DAILY_NEURON_BUDGET is "200000", not "20000"']);
    expect(budgetProblems(staging('AI_FREE_DAILY_NEURON_BUDGET', null))).toEqual(['staging AI_FREE_DAILY_NEURON_BUDGET is not set, not "2000"']);
    // The review's exact mutation, all four at once.
    const mutated = staging('AI_FREE_DAILY_NEURON_BUDGET', '20000', staging('AI_DAILY_NEURON_BUDGET', '200000', production('AI_FREE_DAILY_NEURON_BUDGET', '200000', production('AI_DAILY_NEURON_BUDGET', '2000000'))));
    expect(budgetProblems(mutated)).toHaveLength(4);
    // One neuron above the cap is above it; a value the Worker ignores is refused rather than read as the default.
    expect(budgetProblems(production('AI_DAILY_NEURON_BUDGET', '200001'))).toHaveLength(1);
    expect(budgetProblems(production('AI_DAILY_NEURON_BUDGET', '50,000'))).toEqual(['production AI_DAILY_NEURON_BUDGET "50,000" is not a positive whole number, so the Worker ignores it']);
    // A TOML literal string is read as the Worker reads it; a basic string with an escape is refused (OPS-4).
    const raised = production('AI_DAILY_NEURON_BUDGET', '2000000');
    expect(budgetProblems(raised.replace('AI_DAILY_NEURON_BUDGET = "2000000"', "AI_DAILY_NEURON_BUDGET = '2000000'"))).toEqual(['production AI_DAILY_NEURON_BUDGET "2000000" is above AI.dailyNeuronBudget (200000)']);
    // Since OPS4-ESCAPED-KEY wrangler's own reading says it too: the escape hides 2,000,000 from the line reader only.
    expect(budgetProblems(raised.replace('AI_DAILY_NEURON_BUDGET = "2000000"', 'AI_DAILY_NEURON_BUDGET = "\\u0032000000"'))).toEqual([
      expect.stringContaining('names AI_DAILY_NEURON_BUDGET in a form the deploy checks do not read'),
      expect.stringContaining('wrangler reads AI_DAILY_NEURON_BUDGET under [env.production.vars] as "2000000", but the deploy checks read no value'),
    ]);
    // A raised budget that only wrangler reads: a quoted key with an escape, or a header hidden in a multi-line string,
    // which puts the line reader under [vars] while wrangler stays in [env.production.vars] (OPS4-ESCAPED-KEY).
    const escaped = toml.replace('[env.production.vars]', '[env.production.vars]\n"AI_\\u0044AILY_NEURON_BUDGET" = "2000000"');
    expect(wranglerVars(escaped, 'env.production.vars').AI_DAILY_NEURON_BUDGET).toBeUndefined();
    expect(budgetProblems(escaped)).toEqual([
      expect.stringContaining('writes the key "AI_DAILY_NEURON_BUDGET" as a quoted string with an escape'),
      'wrangler reads AI_DAILY_NEURON_BUDGET under [env.production.vars] as "2000000", but the deploy checks read no value: write it as AI_DAILY_NEURON_BUDGET = "value", on a line of its own under [env.production.vars].',
    ]);
    const hidden = toml.replace('[env.production.vars]', "[env.production.vars]\nNOTE = '''\n[vars]\n'''\nAI_FREE_DAILY_NEURON_BUDGET = \"200000\"\n[env.production.vars.unused]");
    expect(unreadVarProblems(hidden).filter((problem) => problem.includes('NEURON_BUDGET'))).toEqual([]);
    expect(budgetProblems(hidden)).toEqual([expect.stringContaining('wrangler reads AI_FREE_DAILY_NEURON_BUDGET under [env.production.vars] as "200000", but the deploy checks read no value')]);
    // Lowering production's budgets, or setting them to the defaults, is allowed.
    expect(budgetProblems(production('AI_FREE_DAILY_NEURON_BUDGET', '5000', production('AI_DAILY_NEURON_BUDGET', '100000')))).toEqual([]);
    expect(budgetProblems(production('AI_FREE_DAILY_NEURON_BUDGET', '20000', production('AI_DAILY_NEURON_BUDGET', '200000')))).toEqual([]);
  });
});
