// Deploy safety around deploy 3 of the owner's rollout (the AI image tools in production; prepared on 2026-11-30, held
// until the owner's confirmations, live since 2026-12-01, Worker 5584884f-60cf-4910-99d3-51617b908a95):
//   - Until deploy 3 went out, `npm run check:golive` also held it (goLiveDeploy3Problems: DS-1, OPS-1). The commit that
//     recorded deploy 3 took that hold and its tests out (GO-LIVE.md section 12, "After the deploy"); check:golive, which
//     deploy:production runs first, needs no DEPLOY3_ variable now.
//   - `npm run check:golive` refuses a Cloudflare Turnstile test site key under [env.production.vars] (goLiveTurnstileProblems, MONEY-3).
//   - wrangler.toml keeps the approved daily AI spend caps: production raises neither budget above the defaults of AI in
//     src/config.ts (200,000 and 20,000 estimated neurons a day, about $2.20), and staging keeps its lower 20,000 and
//     2,000 (DS-3). It reads them as the Worker does (src/ai/budget.ts neuronBudgets: a positive whole number, else the
//     default), and pins those lines of the Worker.
//   - Each of these reads wrangler.toml line by line, and refuses where wrangler itself reads another value of the variable
//     (wranglerVarProblems of scripts/deploy3-guard.ts: a quoted key with an escape, a header hidden in a string), so
//     the value checked is the value `wrangler deploy` uses (OPS4-ESCAPED-KEY). check:golive runs those readers on their
//     own (goLiveWranglerReadProblems), so they stayed when the commit that recorded deploy 3 took the hold out, as
//     GO-LIVE.md section 12 says (OPS-R4-1).
//   - The runbook's other fourth-review nits: one rule for the legal date (OPS-R4-2), and the paid check of step 9 says
//     the account needs images that pay first (OPS-R4-4; since deploy 3 the owner's account is on Pro). OPS-R4-3 (the
//     removal of deploy 2's copy) went with that copy's runbook: no deploy was made from deploy 2's state.
//   - No test here or in tests/node/deploy3-guard.test.ts called both the deploy 3 hold and a check that stays after it,
//     so "After the deploy" (GO-LIVE.md section 12) removed the hold's tests whole and kept the others whole (OPS-R5-1).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AI } from '../../src/config';
import { goLiveTurnstileProblems, goLiveWranglerReadProblems, wranglerVars } from '../../scripts/build-site';
import { unreadVarProblems, wranglerVarProblems } from '../../scripts/deploy3-guard';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');
const toml = read('wrangler.toml');
/** The body of checkGoLive in scripts/build-site.ts. */
function checkGoLiveBody(): string {
  const build = read('scripts/build-site.ts');
  return build.slice(build.indexOf('function checkGoLive(): number {'), build.indexOf('function main(argv: string[]): number {'));
}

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
    // Since 2026-12-01 also the privacy policy's own `updated` (its playground line, approved that day, is in every build).
    const date = flat(two).indexOf('Set `updated.ai` in the front matter of `site/content/terms.md` and `site/content/privacy.md`, and `updated` in that of `site/content/privacy.md`, to that day, update the pins "The legal date" lists, and commit');
    const suites = two.indexOf('npm test');
    expect(date).toBeGreaterThan(0);
    expect(suites).toBeGreaterThan(two.indexOf('(b) Then, on that commit'));
    expect(flat(two)).toContain('If the deploy slips to another UTC day before step 5, do (a) again with the new day, then (b) and step 3 on the new commit.');
    // "The legal date" says the same; no step before 2 changes the date, and step 9 accepts no other day.
    expect(flat(section('**The legal date.**', 'In this order'))).toContain('So the first part of step 2, (a), sets `updated.ai` on both pages, and `updated` on the privacy policy, to the deploy day (UTC)');
    // (Fourth review, OPS-R4-2: this pin read "with the deploy day, the day step 2 (a) set, exactly"; step 9 now checks
    // the step 2 (a) day alone, which step 2 keeps the day step 7 ran.)
    expect(flat(step(9))).toContain('both say "Last updated: " with the day step 2 (a) set, exactly, which step 2 keeps the day step 7 ran (UTC)');
    expect(step(9)).not.toContain('(or the deploy day');
  });

  it('has one rule for the legal date when a deploy runs late in the UTC day: step 2 and step 9 agree (OPS-R4-2)', () => {
    const two = flat(step(2));
    const nine = flat(step(9));
    // Step 2 keeps steps 5 to 7 on the day (a) set, and redoes (a) before step 5, never after it.
    expect(two).toContain('Steps 5 to 7 run on the day (a) set: start step 5 only with at least an hour left before 00:00 UTC; with less, stop before step 5, and on the next UTC day do (a), (b) and step 3 again first.');
    expect(two).toContain('From step 5 on, steps 6 and 7 follow at once and do not wait for a new date: if step 7 still ends after 00:00 UTC, the pages keep the day (a) set, and step 9 says what then.');
    // Step 9 checks that day only, and does not tell the owner to stop after a deploy that crossed midnight.
    expect(nine).not.toContain('only if deploy 3 went out that day');
    expect(nine).toContain('Another date: the deployed commit is not the one of step 2 (b), so stop and tell Ahmad.');
    expect(nine).toContain('If step 7 ended after 00:00 UTC (the one case step 2 leaves), the day (a) set is the day before the deploy day: the deploy stays, as its text is the approved one; tell Ahmad, who decides whether a later deploy moves the date.');
  });

  it("step 9's paid check says the owner's account needs images that pay for AI images, and that on Pro it needs no top-up (OPS-R4-4)", () => {
    const one = flat(step(1));
    const nine = flat(step(9));
    // The account step 1 (c) found on 2026-11-30, the two it found on 2026-12-01, and the approved rule that Free plan
    // images do not pay.
    expect(one).toContain('one row in `users`, the Free plan, no top-up, no render');
    expect(one).toContain('returned two rows, not one, and both are your own accounts: one created 2026-11-23 on the Free plan, one created 2026-11-30 on the Pro plan');
    expect(AI.freePlanAllowance).toBe(false);
    const paid = nine.slice(nine.indexOf('- Yours, with your account'));
    expect(paid.length).toBeGreaterThan(0);
    for (const words of [
      '- Yours, with your account (1 credit each), **still to do**.',
      'It needs images that pay for AI images: Free plan images do not (`AI.freePlanAllowance` is `false`).',
      'The account you sign in with is on the Pro plan now (step 1 (c), 2026-12-01), so no top-up is needed first',
      'Without images that pay, a cover answers 402 `ai_credits_required`: that is the approved rule, not a broken deploy, and no reason for step 10.',
    ]) {
      expect(paid, words).toContain(words);
    }
    expect(paid).not.toContain('So buy one top-up on it first');
    expect(paid.indexOf('Then one full-size cover and one QR code with credits')).toBeGreaterThan(paid.indexOf('so no top-up is needed first'));
    expect(nine).toMatch(/^9\. \*\*Live checks\*\* \(read only, no account, nothing charged, but for the last one, yours\):/);
  });

  it('records that no deploy was made from deploy 2\'s state, and that a later production deploy is a normal one with deploy 3 as its way back', () => {
    const another = flat(section('**Another production deploy before deploy 3 (history).**', 'The approved numbers'));
    expect(another).toContain('None was made: production ran deploy 2, `269d8f7f-bf0f-4d7c-9376-6b996659b5ea`, until deploy 3 replaced it.');
    expect(another).toContain('is a normal `npm run deploy:production` from the branch, after `npm test` and with your OK.');
    expect(another).toContain('The rollback target for the next production deploy is deploy 3\'s version, `5584884f-60cf-4910-99d3-51617b908a95`');
    expect(another).not.toContain('git worktree add');
    // The way back of step 10: the soft off with a plain deploy, the rollback to deploy 2 as written.
    const ten = flat(step(10));
    expect(ten).toContain('your OK; `npm run deploy:production` (GO-LIVE-AI.md, "Fast off"; since the hold is out it needs no variable)');
    expect(ten).not.toContain('DEPLOY3_MIGRATION');
    expect(ten).toContain('`npx wrangler rollback 269d8f7f-bf0f-4d7c-9376-6b996659b5ea --env production -m "<why>"` brings back deploy 2');
  });

  it('says the same in both places about what the commit that recorded deploy 3 took out and kept (OPS-R4-1)', () => {
    const guard = flat(section('**The deploy 3 guard', '**Another production deploy before deploy 3'));
    const after = flat(golive.slice(golive.indexOf('After the deploy (done on 2026-12-01')));
    expect(after.length).toBeGreaterThan(200);
    expect(guard).toContain('taken out on 2026-12-01, once deploy 3 was live.');
    expect(guard).toContain('`deploy:production` is now `npm run check:golive`, then the build and `wrangler deploy`, and needs no variable.');
    expect(guard).toContain('`goLiveWranglerReadProblems` (`unreadVarProblems` and `wranglerVarProblems` of `scripts/deploy3-guard.ts`) and `wranglerConfigFileProblems`.');
    // The closing record: the hold went, the readers stayed, with the budget test among their tests.
    expect(after).toContain('the same commit took the hold out and kept the checks of how `wrangler.toml` is read');
    expect(after).toContain('- Out: `tsx scripts/deploy3-guard.ts && ` at the start of `deploy:production`; the `goLiveDeploy3Problems` call and its output in `checkGoLive`');
    expect(after).toContain('- Kept, with their tests: `goLiveWranglerReadProblems` (`unreadVarProblems` and `wranglerVarProblems`) and `wranglerConfigFileProblems`, which `checkGoLive` runs on their own, `goLiveTurnstileProblems`');
    expect(after).toContain('the budget test of `tests/node/deploy3-golive.test.ts` (`budgetProblems`)');
    // And the code does what both say: deploy:production runs check:golive first and no guard, and checkGoLive runs the
    // readers and fails on what they find.
    const scripts = (JSON.parse(read('package.json')) as { scripts: Record<string, string> }).scripts;
    expect(scripts['deploy:production']!.startsWith('npm run check:golive && ')).toBe(true);
    expect(scripts['deploy:production']).not.toContain('deploy3-guard');
    const body = checkGoLiveBody();
    expect(body).toContain('const wranglerRead = goLiveWranglerReadProblems(toml);');
    expect(body).toContain('const configFile = wranglerConfigFileProblems(ROOT);');
    expect(body).toContain('wranglerRead.length === 0 && ');
    expect(body).toContain('for (const problem of wranglerRead) console.error(`  ${problem}`);');
    expect(body).not.toContain('deploy3');
  });

  it('steps 2 and 7 tell the guard and the hold as history, as steps 6 and 10 do (HOLD-0-1, RECORDS-0-1)', () => {
    const two = flat(step(2));
    const seven = flat(step(7));
    // The present-tense descriptions left from before deploy 3 are gone.
    expect(seven).not.toContain('It runs the guard');
    expect(seven).not.toContain('both pass now');
    expect(seven).not.toContain('Then close that shell');
    expect(two).not.toContain('Here it must fail');
    expect(two).not.toContain('It passes in step 7.');
    // What step 7 did on the day, and what deploy:production does now.
    expect(seven).toContain('On 2026-12-01 it ran the guard and `check:golive` (both passed with the two variables)');
    expect(seven).toContain('Since the commit that recorded deploy 3 there is no guard: `deploy:production` runs `check:golive` alone, then the build and `wrangler deploy`, and needs no variable.');
    expect(two).toContain('and held deploy 3 until the commit that recorded it. Here it had to fail on the deploy 3 hold alone');
    const scripts = (JSON.parse(read('package.json')) as { scripts: Record<string, string> }).scripts;
    expect(scripts['deploy:production']).not.toContain('deploy3-guard');
  });

  // OPS-R5-1: "After the deploy" took the hold's tests out whole and kept the readers' tests whole.
  it("the checks that stay after deploy 3 keep their tests whole (OPS-R5-1)", () => {
    const KEPT = /\b(?:goLiveWranglerReadProblems|unreadVarProblems|wranglerVarProblems|wranglerConfigFileProblems|goLiveTurnstileProblems|budgetProblems)\(/;
    let kept = 0;
    for (const file of ['tests/node/deploy3-guard.test.ts', 'tests/node/deploy3-golive.test.ts']) {
      const blocks = read(file).split(/\n(?=\s*it\()/).slice(1);
      expect(blocks.length, file).toBeGreaterThanOrEqual(5);
      for (const block of blocks) if (KEPT.test(block)) kept++;
    }
    expect(kept).toBeGreaterThanOrEqual(10);
    // The runbook says the same.
    const after = flat(golive.slice(golive.indexOf('After the deploy (done on 2026-12-01')));
    expect(after).toContain('No test called both kinds, so each test went or stayed whole; the check that said so stays, with the hold\'s names taken out of it.');
  });

  it('lists the accounts before step 4 and goes on only with the owner\'s own one (RUNBOOK-RECOUNT)', () => {
    const one = flat(step(1));
    expect(one).toContain('Before step 4, before anything that cannot be undone, you list the accounts again, read only, in your own terminal');
    expect(one).toContain('`npx wrangler d1 execute DB --env production --remote --command "SELECT id, email, created_at FROM users WHERE deletion_requested_at IS NULL"`');
    expect(one).toContain('Go on only if it prints exactly one row and that row is your own account');
    // What it printed on 2026-12-01, and why the owner's rule still held (no address is written down).
    expect(one).toContain('holds in substance, as no account belongs to anyone else, so no email went out.');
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
    expect(flat(twelve.slice(0, twelve.indexOf('**The deploy 3 guard')))).toContain("print their AI text with drafts 8 and 9, and the privacy policy with drafts 12 to 15 too (draft 15 since 2026-12-01 in draft 16's wording, step 1 (d))");
  });

  it("says draft 15's sentence was replaced by draft 16's, wherever it lists drafts 12 to 15 as in the page (LEGAL-0-1)", () => {
    // Draft 16 (approved 2026-12-01) replaced draft 15's "with your account ID if you were signed in" in privacy.md.
    const privacy = read('site/content/privacy.md');
    expect(privacy).not.toContain('with your account ID if you were signed in');
    expect(privacy).toContain('with your account ID if it came from a full-size QR code request, signed in or with an API key');
    expect(flat(step(1))).toContain("draft 15 (a refused QR link keeps the signed-in account's ID, removed when the account is deleted; since 2026-12-01 no longer in the page word for word: draft 16 below replaced its sentence)");
    expect(flat(read('GO-LIVE-AI.md'))).toContain("are in `site/content/privacy.md` word for word, draft 15 since 2026-12-01 in draft 16's wording (draft 16 replaced its sentence);");
    expect(flat(read('README.md'))).toContain("in the privacy policy drafts 12 to 15 too (changelog; draft 15 since 2026-12-01 in draft 16's wording)");
  });

  it("says draft 17b is in its corrected wording, and names the playground line, wherever drafts 16 to 19 are listed as worded in the recheck (TEXT-0-1, TEXT-0-2)", () => {
    // Approved on 2026-12-01: "the corrected 17b grammar ("…also counts")" and "privacy line 198 → "playground of the
    // share card builder"". The sentences are read from the pages, so the checklist quotes what they hold.
    const terms = read('site/content/terms.md');
    const privacy = read('site/content/privacy.md');
    const draft17b = /A request that answers with an error from our side after its image was counted[^.]*\./.exec(terms)?.[0];
    expect(draft17b).toBe('A request that answers with an error from our side after its image was counted also counts; that image is in the AI images tab too.');
    const playground = /^- \*\*(Previews from the playground[^*]*)\*\*( [^\n]*)$/m.exec(privacy);
    expect(playground).not.toBeNull();
    const playgroundLine = `${playground![1]}${playground![2]}`;
    expect(playgroundLine).toBe('Previews from the playground of the share card builder: about one day.');
    for (const file of ['GO-LIVE-AI.md', 'GO-LIVE.md', 'README.md']) expect(read(file), file).not.toContain('So does a request');

    const row = flat(read('GO-LIVE-AI.md').split('\n').find((line) => line.startsWith('| Legal drafts |'))!);
    expect(row).toContain('`site/content/terms.md` (17, 17b, 19) word for word, draft 17b since 2026-12-01 in its corrected wording');
    expect(row).toContain(`"${draft17b}"`);
    expect(row).toContain(`"${playgroundLine}" in place of "on the home page", so the privacy policy's own \`updated\` is 2026-12-01 too.`);
    expect(row).toContain("`updated.ai` of both pages and the privacy policy's `updated` (2026-12-01, the day of those approvals, provisional) become the day deploy 3 goes out (UTC)");

    expect(flat(step(1))).toContain('draft 17b (a request that answers with an error from our side after its image was counted; since 2026-12-01 in its corrected wording, below)');
    expect(flat(step(1))).toContain(`draft 17b now reads "${draft17b}"`);
    expect(flat(read('README.md'))).toContain('(the privacy policy 16 and 18, the terms 17, 17b and 19; changelog; draft 17b since 2026-12-01 in its corrected wording, "…also counts")');
  });

  it('"The legal date" names what each date pin of whop-site and charts-site covers (REGRESSION-0-3)', () => {
    const legalDate = flat(section('**The legal date.**', 'In this order'));
    // Since 2026-12-01 the privacy policy's own date (the playground line) is pinned in more builds too.
    expect(legalDate).toContain('`tests/node/whop-site.test.ts` ("Last updated" of the terms and the privacy policy, on staging, in production, in production\'s Paddle build and, for the privacy policy, in the plain build)');
    expect(legalDate).toContain('`tests/node/charts-site.test.ts` (the privacy policy\'s "Last updated", on staging, in production and in the build with the chart maker alone)');
    expect(legalDate).not.toContain('(the privacy policy\'s "Last updated" in production)');
    // What the two suites pin: whop-site the terms and the privacy policy on staging, production and the Paddle build;
    // charts-site the privacy policy on staging and production.
    const whop = read('tests/node/whop-site.test.ts');
    for (const file of ['terms', 'privacy']) expect(whop).toMatch(new RegExp(`\\['${file}', '[\\d-]+', '[^']+', '[^']+', '[^']+'\\]`));
    for (const build of ['staging', 'production', 'paddleProduction', 'plain']) expect(whop).toContain(`expect(text(mainOf(page(${build}, \`\${file}.html\`))), file).toContain(`);
    expect(read('tests/node/charts-site.test.ts')).toMatch(/for \(const site of \[staging, production\]\) \{\n\s+expect\(text\(page\(site, 'privacy\.html'\)\)\)\.toContain\(sentence\);\n\s+expect\(text\(page\(site, 'privacy\.html'\)\)\)\.toContain\('Last updated: [^']+'\);/);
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
    // Production's line, not staging's, which has the same key and comes first in the file (fourth review: a plain
    // replace changed staging's line, so production kept its plain key and the single-quote case passed without it).
    const production = withKey.indexOf('[env.production.vars]');
    const productionKey = (line: string): string => {
      const changed = `${withKey.slice(0, production)}${withKey.slice(production).replace(`TURNSTILE_SITE_KEY = "${key}"`, line)}`;
      expect(changed).not.toBe(withKey);
      expect(wranglerVars(changed, 'env.staging.vars').TURNSTILE_SITE_KEY).toBe(key);
      return changed;
    };
    const single = productionKey(`TURNSTILE_SITE_KEY = '${key}'`);
    expect(wranglerVars(single, 'env.production.vars').TURNSTILE_SITE_KEY).toBe(key);
    expect(goLiveTurnstileProblems(single)).toHaveLength(1);
    const escaped = productionKey(`TURNSTILE_SITE_KEY = "\\u0031${key.slice(1)}"`);
    expect(wranglerVars(escaped, 'env.production.vars').TURNSTILE_SITE_KEY).toBeUndefined();
    // check:golive refuses it on its own, without the hold (OPS-R4-1).
    expect(goLiveWranglerReadProblems(escaped)).toEqual([
      expect.stringContaining('names TURNSTILE_SITE_KEY in a form the deploy checks do not read'),
      expect.stringContaining(`wrangler reads TURNSTILE_SITE_KEY under [env.production.vars] as "${key}", but the deploy checks read no value`),
    ]);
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
    // check:golive refuses it on its own, without the hold, which the commit that recorded deploy 3 took out (OPS-R4-1):
    // the escaped line, and a key that only wrangler reads because the line reader takes a header in a string for a table.
    expect(goLiveWranglerReadProblems(escaped)).toEqual([
      expect.stringContaining('writes the key "TURNSTILE_SITE_KEY" as a quoted string with an escape'),
      `wrangler reads TURNSTILE_SITE_KEY under [env.production.vars] as "${key}", but the deploy checks read no value: write it as TURNSTILE_SITE_KEY = "value", on a line of its own under [env.production.vars].`,
    ]);
    // (At the end of [env.production.vars]: the line reader puts the key under [vars], which sets none; wrangler does not.)
    expect(toml.split('[env.production.ai]')).toHaveLength(2);
    const hidden = toml.replace('[env.production.ai]', `NOTE = '''\n[vars]\n'''\nTURNSTILE_SITE_KEY = "${key}"\n\n[env.production.ai]`);
    expect(goLiveTurnstileProblems(hidden)).toEqual([]);
    expect(unreadVarProblems(hidden)).toEqual([]);
    expect(goLiveWranglerReadProblems(hidden)).toEqual([expect.stringContaining(`wrangler reads TURNSTILE_SITE_KEY under [env.production.vars] as "${key}", but the deploy checks read no value`)]);
    // The repository's file passes.
    expect(goLiveWranglerReadProblems(toml)).toEqual([]);
  });

  it('lets a real widget key through, and no key at all (the free AI previews then fail closed)', () => {
    expect(goLiveTurnstileProblems(setVar(toml, 'env.production.vars', 'TURNSTILE_SITE_KEY', '0x4AAAAAAAproductionsitekey'))).toEqual([]);
    expect(wranglerVars(toml, 'env.production.vars').TURNSTILE_SITE_KEY).toBeUndefined();
    expect(goLiveTurnstileProblems(toml)).toEqual([]);
  });

  it('reads production only: staging keeps its always-pass test key', () => {
    expect(wranglerVars(toml, 'env.staging.vars').TURNSTILE_SITE_KEY).toBe('1x00000000000000000000AA');
    expect(goLiveTurnstileProblems(toml)).toEqual([]);
    // check:golive runs it on wrangler.toml (the check:golive runs of tests/node/site.test.ts, site-features.test.ts and
    // home-tools.test.ts pass only because it finds nothing).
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

describe("README's status list and configuration table say what production's checkout is (RECORDS-0-2)", () => {
  const readme = read('README.md');
  const flat = (text: string): string => text.replace(/\s+/g, ' ');
  const production = wranglerVars(toml, 'env.production.vars');

  it('says the Free top-up is in production and on sale there while production opens checkout', () => {
    const status = flat(readme.slice(readme.indexOf('## Status, stated plainly'), readme.indexOf('\n## ', readme.indexOf('## Status, stated plainly') + 1)));
    expect(status.length).toBeGreaterThan(1000);
    // Production sells through Whop with checkout open, so nothing in the list may say checkout is closed there.
    expect(production.CHECKOUT_ENABLED).toBe('true');
    expect(production.BILLING_PROVIDER).toBe('whop');
    expect(status).not.toContain('The top-up without a subscription is in the code, not deployed');
    expect(status).not.toContain('Production keeps checkout closed');
    expect(status).toContain('**The top-up without a subscription is in production, and on sale there since checkout opened through Whop on 2026-11-29**');
    expect(status).toContain('Not run with a real sandbox checkout yet');
  });

  it("the configuration table's CHECKOUT_ENABLED row names production's value", () => {
    const row = readme.split('\n').find((line) => line.startsWith('| `CHECKOUT_ENABLED` |'));
    expect(row).toBeDefined();
    expect(row).not.toContain('`"false"` on production');
    expect(row).toContain('`"true"` locally, on staging and, since 2026-11-29 (GO-LIVE-WHOP.md), on production');
  });
});

describe('the README status and the State lines of GO-LIVE.md sections 14 to 17 name the one release of section 18 (TEXT-0-1)', () => {
  const flat = (text: string): string => text.replace(/\s+/g, ' ');
  const readme = read('README.md');
  const goLive = read('GO-LIVE.md');

  it('the status names the release live in production (its version, commit and staging version), all four changes and section 18, and no longer one change on its own branch', () => {
    const status = flat(readme.slice(readme.indexOf('## Status, stated plainly'), readme.indexOf('\n## ', readme.indexOf('## Status, stated plainly') + 1)));
    // Since the production deploy of 2026-12-04 the bullet reads "Live in production since 2026-12-04"; before, "On
    // staging, not in production", and before that "Prepared, not deployed".
    const live = status.split(' - **').filter((bullet) => /^Live in production since 2026-12-04: one release of four changes/.test(bullet));
    expect(live).toHaveLength(1);
    expect(status.split(' - **').filter((bullet) => /(Prepared, not deployed|On staging, not in production): one release of four changes/.test(bullet.slice(0, 200)))).toHaveLength(0);
    const bullet = live[0]!;
    expect(bullet).toMatch(/version `[0-9a-f-]{36}` at 100%, deployed 2026-12-04 at \d\d:\d\d UTC with `npm run deploy:production` from commit `[0-9a-f]{7}` on `claude\/link-to-card-mvp-a5yy3s`, which staging ran first \(staging Worker version `[0-9a-f-]{36}`\)/);
    for (const words of [
      'one release of four changes, integrated on 2026-12-04',
      'PDF renders at once, at most 3 per Free account (top-up holders included) and 10 on Starter and Pro (GO-LIVE.md section 14)',
      'unpaid AI images deleted after 7 days, with the charge guard and drafts 20 and 21 (section 15)',
      'the Bulk preview clause in the Terms Top-up line, the privacy "Records of PDF renders" row and the print-size wording (section 16)',
      'the hourly PDF cost alarm with the top accounts and the approved Terms sentence (section 17)',
      'The four shipped in ONE staging deploy and ONE production deploy, both from the same commit, in the order of GO-LIVE.md section 18; none of them went out alone.',
    ]) expect(bullet, words).toContain(words);
    expect(status).not.toContain('On branch `ai-unpaid`');
    expect(status).not.toMatch(/Staging, then production with Ahmad's OK: GO-LIVE\.md section 1[4-7]\b/);
  });

  it('each State line of sections 14 to 17 says it is merged on `integrate-dec4` and goes out in the order of section 18', () => {
    for (const section of [14, 15, 16, 17]) {
      const start = goLive.indexOf(`\n## ${section}. `);
      expect(start, `section ${section}`).toBeGreaterThan(0);
      const stateAt = goLive.indexOf('**State:', start);
      const state = flat(goLive.slice(stateAt, goLive.indexOf('**', stateAt + 2) + 2));
      expect(stateAt).toBeLessThan(goLive.indexOf('\n## ', start + 1));
      expect(state, `section ${section}`).toContain('on branch `integrate-dec4`');
      expect(state, `section ${section}`).toContain('in the order of section 18');
    }
  });
});
