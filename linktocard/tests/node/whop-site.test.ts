// The site of a deployment that sells through Whop (site feature "whop", spec §4 and §5).
//   - Which build names which provider: wrangler.toml's BILLING_PROVIDER of each environment and the
//     site features of its build agree (top level and `npm run build:site`, staging and deploy:staging,
//     production and deploy:production), and `--check-golive` refuses a production deploy where they
//     would not (goLiveBillingProblems).
//   - The staging build names Whop as the payment processor on the pricing page, home page, footer,
//     terms, privacy and refund policies, in the wording that is true of Whop (Whop's seller and buyer
//     terms: merchant of record only as payment processor; we are the seller, decide refunds and are
//     named on the receipt), and says nothing that is only true of Paddle.
//   - The production build sells through Whop since go-live (GO-LIVE-WHOP.md step 4): the same Whop
//     wording and checkout scripts as staging, and still none of staging's other features.
//   - A build without "whop" (the default build, and the production build of a switch back to Paddle)
//     carries no trace of Whop, in any page or script; its scripts are the repository copies without
//     their `// feature:whop` lines, which only add lines (scripts/build-site.ts), so they are published
//     byte for byte as before.
//   - The browser's Whop rules (checkout.js, pricing.js, site.js, dashboard/helpers.js and
//     dashboard/billing.js), run as the repository copy (every block in it), against fake pages:
//     checkoutAction, the answer of POST /api/billing/checkout, billingActions, the return page's status
//     mapping and its wording. The Paddle rules keep their own tests (site.test.ts, dashboard.test.ts,
//     topup-site.test.ts, coming-soon.test.ts), which run against the same copies with no `whop` block
//     in GET /api/config.
//   - The Content-Security-Policy is the same in every build: a Whop checkout is a top-level navigation
//     to whop.com, which the policy does not govern; no frame, no script, no connection to Whop.
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { transformSync } from 'esbuild';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { PLANS, PLAN_ORDER, TOPUP } from '../../src/billing/plans';
import {
  FEATURES,
  applyFeatureBlocks,
  buildSite,
  deployBuildEnv,
  goLiveBillingProblems,
  hasScriptBlocks,
  publishedPublicFile,
  rateLimitScope,
  renderSite,
  SETTINGS,
  siteFeatures,
  WHOP_CHECKOUT_RATE_LIMIT_SCOPE,
  wranglerVars,
  type Feature,
  type RenderedSite,
} from '../../scripts/build-site';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const NOW = new Date('2026-11-29T12:00:00Z');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');
/** The Api-Version-Date every Whop call sends, read from the source (src/billing/whop.ts needs the Workers types). */
const WHOP_API_VERSION_DATE = /^export const WHOP_API_VERSION_DATE = '([^']+)';$/m.exec(read('src/billing/whop.ts'))?.[1];
const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
const temp = mkdtempSync(join(tmpdir(), 'ltc-whop-site-'));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

const stagingEnv = deployBuildEnv(pkg.scripts, 'deploy:staging');
const productionEnv = deployBuildEnv(pkg.scripts, 'deploy:production');
/** What deploy:production builds after a switch back to Paddle (GO-LIVE-WHOP.md stage B): its features without "whop". */
const paddleProductionEnv = { ...productionEnv, SITE_FEATURES: (productionEnv.SITE_FEATURES ?? '').split(',').filter((feature) => feature !== 'whop').join(',') };
/**
 * The features staging published before production. Deploy 1 of the owner's rollout (2026-11-30) moved linkcards,
 * charts and integrations to production (DEPLOY_1), deploy 2 (2026-11-30) pdf, batch, toolkit and email (DEPLOY_2),
 * deploy 3 (2026-12-01) ai (DEPLOY_3), and the ship of 2026-12-12 office files to PDF (office, round 3 of 2026-12-10,
 * staging's only feature until then: SHIP_1212; GO-LIVE.md section 21), and the ship of 2026-12-18 the free email
 * signature tool (signature, staging's only from 2026-12-16: SHIP_1218; GO-LIVE.md section 22). None is staging's only
 * now.
 */
const STAGING_ONLY: readonly Feature[] = [];
const DEPLOY_1 = ['linkcards', 'charts', 'integrations'] as const;
const DEPLOY_2 = ['pdf', 'batch', 'toolkit', 'email'] as const;
const DEPLOY_3 = ['ai'] as const;
const SHIP_1212 = ['office'] as const;
const SHIP_1218 = ['signature'] as const;

const page = (site: RenderedSite, outPath: string): string => {
  const found = site.pages.find((entry) => entry.outPath === outPath);
  if (!found) throw new Error(`no page ${outPath}`);
  return found.html;
};
const mainOf = (html: string): string => html.slice(html.indexOf('<main'), html.indexOf('</main>'));
const footerOf = (html: string): string => html.slice(html.indexOf('<footer'), html.indexOf('</footer>'));
const text = (html: string): string =>
  html
    // A heading's "#" link to itself (the legal layout's anchors) is not part of the wording.
    .replace(/<a class="anchor"[^>]*>#<\/a>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .replace(/ ([.,;:])/g, '$1');

/* ------------------------------------------------------------------ */
/* The wording (spec §5), as each page prints it                       */
/* ------------------------------------------------------------------ */

const SELLER =
  "Payments are processed by Whop (whop.com). Whop acts as merchant of record solely in its capacity as payment processor (and, where Whop is responsible for the sales tax or VAT on your purchase, for that tax) and appears on your card or bank statement; Ahmad Shaaban, trading as Link To Card, is the seller and supplier of the service and is named on your receipt. Your payment is also covered by Whop's buyer terms.";
// Only the tax Whop calculates: Whop adds none outside its supported jurisdictions, or where the seller has no
// registration (seller terms section 6A, help centre "Sales Tax and VAT"), so no sentence may promise more.
const TAX_USD = 'Prices are in USD and exclude tax. Any sales tax or VAT that Whop calculates for your location is added at checkout, and you see the total before you pay.';
const TAX_TERMS = 'Prices are in US dollars and exclude tax. Any sales tax or VAT that Whop calculates for your location is added at checkout, and you see the total before you pay.';
/** The tax sentence that promised tax "where sales tax or VAT applies", which Whop does not add everywhere. */
const UNCONDITIONAL_TAX = /Where sales tax or VAT applies, Whop|Whop adds it at checkout/;
const CANCEL = 'You can cancel at any time from your dashboard (Manage subscription) or from Orders in your Whop account.';
const CHANGING_PLAN =
  "Changing plan. To upgrade from Starter to Pro, buy Pro from your dashboard: Pro starts at once and is billed in full from that day, and we set your Starter membership to end at the end of its current period, so that it doesn't renew. If a Starter renewal is charged anyway, we cancel the membership and refund that renewal. The unused part of the Starter period isn't refunded automatically; ask us if you want it back. To move from Pro to Starter, cancel Pro; when it ends, choose Starter. Your account has one plan at a time: a second plan paid for while one is active (through an old checkout link, say) does not change it, and you can ask us to refund it.";
/** The upgrade's outcome stated as done, which a failed period-end cancel would make false. */
const STARTER_SET_TO_END = /Your Starter membership is set to end/;
const UPGRADE_NOTICE =
  "Pro starts today at $29 a month. We set your Starter membership to end at the end of its current period, so it won't renew; if a Starter renewal is charged anyway, we cancel it and refund that renewal. The unused part of the Starter period isn't refunded automatically: ask us if you want it back.";
const REFUND_RETURN = 'We decide refund requests under this policy. When we approve one, Whop returns the money to your original payment method; Whop says this typically takes 3–5 business days.';
const PADDLE_MOR = 'Our order process is conducted by our online reseller Paddle.com. Paddle.com is the Merchant of Record for all our orders.';
/** Privacy section 2: what of the payment reaches us (Whop's payment notifications) and what we keep of it (nothing). */
const PAYMENT_DETAILS =
  "We never receive your full card number. Whop's payment notifications to us can include some payment details, such as the card type, its last four digits and expiry date, and the billing address you gave Whop; we do not store them. Your payment details are held by Whop and the payment processors it uses.";
/** Privacy section 4, Resend's row (Whop text since 2026-11-30): the owner's alert on a Whop payment or membership not applied (src/billing/whop.ts "Alerts"). */
const WHOP_ALERT_SENTENCE =
  "If a Whop payment or membership cannot be applied to an account, an alert with its Whop references, the account ID if there is one, and the buyer's email address if known also passes through Resend to our support mailbox. It never contains card details.";
/** Privacy section 5 (Whop text, approved by Ahmad on 2026-11-30): how long those alerts, and the pending-cancel alarm, stay in the support mailbox (GO-LIVE.md section 7). */
const WHOP_ALERT_RETENTION =
  'Our alerts about Whop payments and memberships: deleted from our support mailbox once the matter is handled or an account it names is deleted, and at the latest 90 days after the alert was sent.';

/** What Whop is not (spec §0 F11): none of it may be said of Whop anywhere. */
const UNTRUE_OF_WHOP: readonly RegExp[] = [
  /reseller/i,
  /Merchant of Record for all/i,
  /purchase is made from Whop/i,
  /Whop (?:provides|handles|answers)/i,
  /Whop[^.]{0,80}\bremits?\b/i,
  /Whop decides/i,
  /Billed by Paddle/,
  /Paddle/,
];

let staging: RenderedSite;
let production: RenderedSite;
let paddleProduction: RenderedSite;
let plain: RenderedSite;
beforeAll(() => {
  staging = renderSite({ env: stagingEnv, now: NOW });
  production = renderSite({ env: productionEnv, now: NOW });
  paddleProduction = renderSite({ env: paddleProductionEnv, now: NOW });
  plain = renderSite({ env: {}, now: NOW });
});

describe('which build names which provider', () => {
  it('is the "whop" site feature, published by deploy:staging and deploy:production', () => {
    expect(FEATURES).toContain('whop');
    expect(stagingEnv.SITE_FEATURES?.split(',')).toContain('whop');
    expect(productionEnv).toEqual({ SITE_FEATURES: 'previews,localpdf,apidocs,whop,linkcards,charts,integrations,pdf,batch,toolkit,email,ai,office,signature', SITE_PDF: 'on', SITE_AI_INDEX: 'on', SITE_WEB_RISK: 'off', SITE_AI_FREE_PREVIEWS: 'off' });
    expect(paddleProductionEnv).toEqual({ SITE_FEATURES: 'previews,localpdf,apidocs,linkcards,charts,integrations,pdf,batch,toolkit,email,ai,office,signature', SITE_PDF: 'on', SITE_AI_INDEX: 'on', SITE_WEB_RISK: 'off', SITE_AI_FREE_PREVIEWS: 'off' });
    expect(pkg.scripts['build:site']).not.toContain('SITE_FEATURES');
    expect(staging.features.whop).toBe(true);
    expect(production.features.whop).toBe(true);
    expect(paddleProduction.features.whop).toBe(false);
    expect(plain.features.whop).toBe(false);
  });

  it("follows BILLING_PROVIDER of wrangler.toml in every environment: \"whop\" there if and only if the environment's build has \"whop\"", () => {
    const toml = read('wrangler.toml');
    const environments: ReadonlyArray<[table: string, build: string, env: Record<string, string>]> = [
      // Local development (npm run dev) and the tests build the site with `npm run build:site` alone.
      ['vars', 'npm run build:site', {}],
      ['env.staging.vars', 'deploy:staging', stagingEnv],
      ['env.production.vars', 'deploy:production', productionEnv],
    ];
    for (const [table, build, env] of environments) {
      const provider = wranglerVars(toml, table).BILLING_PROVIDER;
      expect(provider, `[${table}] BILLING_PROVIDER`).toMatch(/^(paddle|whop)$/);
      expect(siteFeatures(env).whop, `[${table}] BILLING_PROVIDER is "${provider}"; ${build} ${siteFeatures(env).whop ? 'has' : 'lacks'} "whop"`).toBe(provider === 'whop');
    }
    // As the owner set it (spec §2, then "Whop approved, go live"): staging and production sell through Whop.
    expect(wranglerVars(toml, 'vars').BILLING_PROVIDER).toBe('paddle');
    expect(wranglerVars(toml, 'env.staging.vars').BILLING_PROVIDER).toBe('whop');
    expect(wranglerVars(toml, 'env.production.vars').BILLING_PROVIDER).toBe('whop');
  });

  it('lets --check-golive pass as the repository stands, and stops a production deploy whose provider and site disagree', () => {
    const toml = read('wrangler.toml');
    expect(goLiveBillingProblems(toml, pkg.scripts)).toEqual([]);

    const productionToml = (vars: string): string => `[vars]\nBILLING_PROVIDER = "paddle"\n\n[env.production.vars]\n${vars}\n\n[env.production.ai]\nbinding = "AI"\n`;
    const ids = 'WHOP_COMPANY_ID = "biz_kZgTcCliAOoJkw"\nWHOP_PLAN_STARTER = "plan_Lk1MvNFGloloP"\nWHOP_PLAN_PRO = "plan_dMDlc8AjTqZVy"\nWHOP_PLAN_TOPUP = "plan_CtgYCRCoxCUgw"';
    const scripts = (features: string): Record<string, string> => ({ 'deploy:production': `npm run check:golive && SITE_FEATURES=${features} SITE_PDF=off npm run build:site && wrangler deploy --env production` });

    // Go-live done right: the provider, the ids and the site feature together.
    expect(goLiveBillingProblems(productionToml(`BILLING_PROVIDER = "whop"\n${ids}`), scripts('previews,localpdf,apidocs,whop'))).toEqual([]);
    // Paddle, as today: no Whop wording allowed.
    expect(goLiveBillingProblems(productionToml(`BILLING_PROVIDER = "paddle"\n${ids}`), scripts('previews,localpdf,apidocs'))).toEqual([]);
    expect(goLiveBillingProblems(productionToml('BILLING_PROVIDER = "paddle"'), scripts('previews,localpdf,apidocs,whop'))).toEqual([
      'deploy:production publishes the "whop" site feature, but BILLING_PROVIDER in [env.production.vars] is not "whop": the site would name Whop while the Worker bills through Paddle.',
    ]);
    // Whop without the site feature: the site would still name Paddle as the Merchant of Record.
    expect(goLiveBillingProblems(productionToml(`BILLING_PROVIDER = "whop"\n${ids}`), scripts('previews,localpdf,apidocs'))).toEqual([
      'BILLING_PROVIDER is "whop" in [env.production.vars], but deploy:production does not publish the "whop" site feature (add it to its SITE_FEATURES): the site would still name Paddle.',
    ]);
    // Whop without its ids, or with something that is not a Whop id.
    const missing = goLiveBillingProblems(productionToml('BILLING_PROVIDER = "whop"\nWHOP_COMPANY_ID = ""\nWHOP_PLAN_STARTER = "plan_Lk1MvNFGloloP"\nWHOP_PLAN_PRO = "pri_paddle"'), scripts('previews,localpdf,apidocs,whop'));
    expect(missing).toEqual([
      'BILLING_PROVIDER is "whop" in [env.production.vars], but WHOP_COMPANY_ID is empty there.',
      'WHOP_PLAN_PRO in [env.production.vars] is "pri_paddle", which is not a Whop id (it starts with "plan_").',
      'BILLING_PROVIDER is "whop" in [env.production.vars], but WHOP_PLAN_TOPUP is empty there.',
    ]);
  });

  it('reads wrangler.toml tables and deploy scripts as the deploy sees them', () => {
    const toml = '[vars]\nA = "1"\n# B = "commented"\nC = "x" # note\n\n[env.staging.vars]\nA = "2"\n[next]\nA = "3"\n';
    expect(wranglerVars(toml, 'vars')).toEqual({ A: '1', C: 'x' });
    expect(wranglerVars(toml, 'env.staging.vars')).toEqual({ A: '2' });
    expect(() => wranglerVars(toml, 'env.production.vars')).toThrow(/no \[env\.production\.vars\] table/);
    expect(deployBuildEnv({ x: 'SITE_FEATURES=a,b SITE_PDF=on npm run build:site && wrangler deploy' }, 'x')).toEqual({ SITE_FEATURES: 'a,b', SITE_PDF: 'on' });
    expect(() => deployBuildEnv({ x: 'wrangler deploy' }, 'x')).toThrow(/does not run npm run build:site/);
  });
});

describe('the staging site names Whop, in words that are true of Whop', () => {
  it('pricing: who processes the payment, who sells, the tax, and how each card is billed', () => {
    const html = page(staging, 'pricing.html');
    const main = text(mainOf(html));
    expect(main).toContain(SELLER);
    expect(main).toContain(TAX_USD);
    expect(mainOf(html)).toContain('<a href="https://whop.com/buyer-terms/">Whop\'s buyer terms</a>');
    expect(html).toContain('<meta name="description" content="Link To Card pricing: Free (100 images a month), Starter at $9 and Pro at $29 a month, plus manual top-ups. Payments processed by Whop.">');
    for (const id of PLAN_ORDER) {
      const card = html.slice(html.indexOf(`data-plan="${id}"`), html.indexOf('</article>', html.indexOf(`data-plan="${id}"`)));
      expect(card, id).toContain(PLANS[id].paddleProductName === null ? '<p class="plan-billing">No card required.</p>' : '<p class="plan-billing">Billed monthly through Whop.</p>');
    }
    const topUp = html.slice(html.indexOf('<div class="topup" id="top-up">'), html.indexOf('data-checkout="topup"'));
    expect(topUp).toContain('<p class="plan-billing">One-time payment through Whop.</p>');
    // No Whop product name: the names of the Whop products are not known (spec §5).
    expect(html).not.toContain(TOPUP.paddleProductName);
  });

  it('home page: the tax sentence under the pricing cards and the refund answer', () => {
    const main = text(mainOf(page(staging, 'index.html')));
    expect(main).toContain(TAX_USD);
    expect(main).toContain('Yes. You can ask us for a refund within 30 days of a payment; payments are processed by Whop, which returns the money once we approve. The refund policy has the details.');
    expect(page(staging, 'index.html')).toContain('<p class="plan-billing">Billed monthly through Whop.</p>');
  });

  it('footer: "Payments processed by Whop." on every page and in the footer published for the Worker\'s pages', () => {
    for (const entry of staging.pages) {
      const footer = footerOf(entry.html);
      expect(footer, entry.outPath).toContain('<p>Payments processed by Whop.</p>');
      expect(footer, entry.outPath).not.toContain('Paddle');
    }
    expect(staging.footer).toContain('<p>Payments processed by Whop.</p>');
    expect(staging.footer).not.toContain('Paddle');
  });

  it('terms: section 6 tax, section 7 seller, section 8 cancelling and changing plan, and refunds through Whop', () => {
    const terms = text(mainOf(page(staging, 'terms.html')));
    expect(terms).toContain(TAX_TERMS);
    expect(terms).toContain(`7. Payment ${SELLER}`);
    expect(terms).toContain('These terms cover the service and your purchase of it. Questions about the service, your orders and refunds go to us at support@linktocard.com. Refunds are described in our refund policy.');
    expect(terms).toContain(`${CANCEL} When you cancel:`);
    expect(terms).toContain('you keep your paid plan until the end of the period you have already paid for;');
    expect(terms).toContain(CHANGING_PLAN);
    expect(terms).toContain('the unused part of the current paid period will be refunded through Whop.');
    expect(mainOf(page(staging, 'terms.html'))).toContain('<a href="https://whop.com/buyer-terms/">Whop&#39;s buyer terms</a>');
  });

  it('privacy: no claim that payment details never reach us, as Whop\'s payment notifications carry some (2026-11-25)', () => {
    // payment.succeeded at 2026-11-25 (the version the webhook is pinned to) names the card's brand, last four digits and
    // expiry, and has billing_address, customer_phone and ip_address fields: the Worker receives them with every payment.
    const payment = JSON.parse(read('tests/fixtures/whop/payment.succeeded.2026-11-25.json')) as { data: Record<string, unknown> & { payment_instrument: { card: Record<string, unknown> } } };
    expect(payment.data.payment_instrument.card).toMatchObject({ brand: 'visa', last4: '4242' });
    for (const field of ['exp_month', 'exp_year']) expect(payment.data.payment_instrument.card).toHaveProperty(field);
    expect(payment.data).toHaveProperty('billing_address');
    for (const site of [staging, production]) {
      const privacy = text(mainOf(page(site, 'privacy.html')));
      expect(privacy).toContain(PAYMENT_DETAILS);
      expect(privacy).not.toContain('never to us');
      expect(privacy).not.toMatch(/do not receive [^.]*payment details/);
    }
    // "We do not store them": no code reads those fields, and webhook_events keeps no payload.
    for (const file of readdirSync(join(ROOT, 'src'), { recursive: true }).map(String).filter((name) => name.endsWith('.ts'))) {
      expect(read(`src/${file}`), file).not.toMatch(/payment_instrument|last4|billing_address|customer_phone/);
    }
    const migrations = readdirSync(join(ROOT, 'src/db/migrations')).map((name) => read(`src/db/migrations/${name}`)).join('\n');
    const webhookEvents = /CREATE TABLE(?: IF NOT EXISTS)? webhook_events \(([^;]*)\);/.exec(migrations)?.[1];
    expect(webhookEvents).toBeDefined();
    expect(webhookEvents).not.toMatch(/payload|body|raw/i);
  });

  it('privacy: what Whop sends us and gets from us, its row among the outside companies, its cookies and where it works', () => {
    const privacy = text(mainOf(page(staging, 'privacy.html')));
    expect(privacy).toContain('Billing status: which plan you are on, whether a subscription is active, and identifiers Whop gives us for your Whop user, membership and payments Sent to us by Whop when you buy, renew, cancel or are refunded.');
    expect(privacy).toContain('When you start a checkout, we send Whop your account ID and the email address on your account, so that the payment can be matched to your account.');
    // Whop's buyer terms: its "Financial Partners" store payment credentials, and it uses third-party processors.
    expect(privacy).toContain(PAYMENT_DETAILS);
    expect(privacy).not.toContain('Those go to Whop only');
    expect(privacy).toContain('To handle billing: matching payments processed by Whop to your account and plan.');
    expect(privacy).toContain(
      "Whop Payments (payment processing) Your account ID and the email address on your account, sent when you start a checkout, and the details you enter at checkout, including payment details, handled under Whop's privacy policy.",
    );
    expect(mainOf(page(staging, 'privacy.html'))).toContain('<a href="https://whop.com/privacy/">Whop&#39;s privacy policy</a>');
    // Whop takes Paddle's place, so the count of outside companies stays right.
    expect(privacy).toContain('We use three outside companies.');
    expect([...mainOf(page(staging, 'privacy.html')).matchAll(/<tr>\s*<th scope="row"><strong>([^<]+)<\/strong>|<tr>\s*<td><strong>(Cloudflare|Resend|Whop|Paddle|Google)<\/strong>/g)].map((m) => m[1] ?? m[2])).toEqual(['Cloudflare', 'Resend', 'Whop']);
    expect(privacy).toContain("When you buy a plan, you go to Whop's checkout page on whop.com. Whop may set its own cookies there; they are covered by Whop's privacy policy, not by this page.");
    expect(privacy).toContain('Billing records: Whop keeps purchase records for as long as its own obligations and the law require.');
    expect(privacy).toContain('Resend and Whop also operate internationally.');
  });

  it('refund policy: we decide, Whop returns the money, how to ask, and cancelling; the 30 days unchanged', () => {
    const html = page(staging, 'refund.html');
    const refund = text(mainOf(html));
    expect(refund).toContain('ask within 30 days of the date of purchase and you will get a full refund of that payment.');
    expect(refund).toContain('By email. Write to support@linktocard.com from the address on your account and say which payment you would like refunded.');
    expect(refund).toContain("From your Whop receipt or orders page. Your Whop receipt names us as the seller, with our contact details, and the payment is listed under Orders in your Whop account. If you cannot find our contact details, Whop's Help Center can pass the request on to us.");
    expect(mainOf(html)).toContain('<a href="https://whop.com/@me/settings/orders/">Orders in your Whop account</a>');
    expect(refund).toContain(REFUND_RETURN);
    expect(refund).toContain(SELLER);
    expect(refund).toContain(`${CANCEL} Your plan stays active until the end of the period you paid for and then doesn't renew. Cancelling does not by itself refund a payment`);
    expect(refund).toContain('Nothing on this page limits any right to a refund or to withdraw from a purchase that the law of your country gives you.');
    expect(html).toContain('<meta name="description" content="Link To Card refunds any subscription payment or top-up within 30 days of purchase. How to ask, and how Whop returns the money once we approve.">');
  });

  it('the guide that uses Stripe says our own plans are billed through Whop', () => {
    expect(text(mainOf(page(staging, 'guides/invoice-pdf-from-stripe-webhook.html')))).toContain('(Our own plans are billed through Whop, which has nothing to do with this.)');
  });

  it('says nothing on any page that is only true of Paddle, or untrue of Whop', () => {
    for (const entry of staging.pages) {
      for (const claim of UNTRUE_OF_WHOP) expect(text(entry.html), `${entry.outPath}: ${claim}`).not.toMatch(claim);
      expect(text(entry.html), entry.outPath).not.toMatch(UNCONDITIONAL_TAX);
      expect(text(entry.html), entry.outPath).not.toMatch(STARTER_SET_TO_END);
    }
    // Nor do the scripts the staging build publishes (the dashboard's payments hint and upgrade dialog).
    for (const file of ['assets/js/dashboard/helpers.js', 'assets/js/dashboard/billing.js']) {
      const published = publishedPublicFile(file, readFileSync(join(ROOT, 'site/public', file)), staging.features).toString('utf8');
      expect(published, file).not.toMatch(UNCONDITIONAL_TAX);
      expect(published, file).not.toMatch(STARTER_SET_TO_END);
    }
  });

  it('home page: its pricing cards have the notice pricing.js writes to, on staging and production only', () => {
    expect(page(staging, 'index.html')).toContain('<p class="alert alert-warn" id="checkout-notice" role="alert" hidden></p>');
    expect(page(production, 'index.html')).toContain('<p class="alert alert-warn" id="checkout-notice" role="alert" hidden></p>');
    expect(page(paddleProduction, 'index.html')).not.toContain('id="checkout-notice"');
    expect(page(plain, 'index.html')).not.toContain('id="checkout-notice"');
  });

  it('lists starting a checkout under the sign-in limiter it counts against, on staging and production only', () => {
    // POST /api/billing/checkout counts against RL_AUTH under checkout:<user id> (src/routes/dashboard.ts).
    expect(read('src/routes/dashboard.ts')).toContain("enforceRateLimit(c.env, 'RL_AUTH', `checkout:${user.id}`)");
    expect(rateLimitScope('RL_AUTH', staging.features)).toMatch(new RegExp(`; also ${WHOP_CHECKOUT_RATE_LIMIT_SCOPE.replace(/[()]/g, '\\$&')}$`));
    expect(text(mainOf(page(staging, 'docs/limits.html')))).toContain(WHOP_CHECKOUT_RATE_LIMIT_SCOPE);
    expect(text(mainOf(page(production, 'docs/limits.html')))).toContain(WHOP_CHECKOUT_RATE_LIMIT_SCOPE);
    expect(text(mainOf(page(paddleProduction, 'docs/limits.html')))).not.toContain(WHOP_CHECKOUT_RATE_LIMIT_SCOPE);
  });

  it('dates the legal pages on staging and production from their Whop text (refund 29 November 2026, the day it went live; the privacy policy 30 November 2026, for the Whop alert), and later text keeps its later date', () => {
    // `updated.whop` dates the Whop wording (GO-LIVE-WHOP.md step 4); legalUpdated (site/site.config.json) is left
    // as it was, so a build without "whop" (the default build, production's Paddle build) keeps its own dates.
    // Deploy 1's approved text (2026-11-30) is later than the Whop text of the terms: "four fixed sizes" dates the
    // terms 30 November 2026 in every build (`updated`), and the chart and cards-from-links text dates the privacy
    // policy 30 November 2026 where it is printed (`updated.charts`, `updated.linkcards`). Deploy 3's AI text, which
    // staging, production and production's Paddle build print, is later still (`updated.ai`, 2026-12-01, the day the
    // owner approved drafts 16 to 19): those builds date the terms and the privacy policy 1 December 2026. The privacy
    // policy's playground line (no feature's text, approved on 2026-12-01) dates it 1 December 2026 in every build, and
    // option B's Top-up line of the terms (approved on 2026-12-01, `updated` and `updated.pdf`) dates the terms 1 December
    // 2026 in every build. The release of GO-LIVE.md sections 14 to 17 dates its PDF, bulk and AI text 2026-12-04
    // (`updated.pdf`, `updated.batch`, `updated.ai`; provisional, the production ship day): staging, production and
    // production's Paddle build print it, so they showed 4 December 2026 on the terms and the privacy policy, and the
    // plain build 1 December 2026. The ship of 2026-12-12 sets both pages' own `updated` (and `updated.office`) to that
    // day: every build shows 12 December 2026 on both.
    expect((JSON.parse(read('site/site.config.json')) as { legalUpdated: string }).legalUpdated).toBe('2026-11-25');
    const dates = [
      // file, updated.whop, printed with whop (staging, production), production's Paddle build, plain build
      ['terms', '2026-11-29', '12 December 2026', '12 December 2026', '12 December 2026'],
      ['privacy', '2026-11-30', '12 December 2026', '12 December 2026', '12 December 2026'],
      ['refund', '2026-11-29', '29 November 2026', '25 November 2026', '25 November 2026'],
    ] as const;
    // Staging also prints the office-to-PDF text (feature "office"), dated `updated.office` 2026-12-12, the same day.
    const stagingDates: Record<string, string> = { terms: '12 December 2026', privacy: '12 December 2026' };
    for (const [file, iso, withWhop, paddle, plainDate] of dates) {
      expect(read(`site/content/${file}.md`).split(/^---$/m)[1], file).toMatch(new RegExp(`^updated\\.whop: ${iso}$`, 'm'));
      expect(text(mainOf(page(staging, `${file}.html`))), file).toContain(`Last updated: ${stagingDates[file] ?? withWhop}`);
      expect(text(mainOf(page(production, `${file}.html`))), file).toContain(`Last updated: ${withWhop}`);
      expect(text(mainOf(page(paddleProduction, `${file}.html`))), file).toContain(`Last updated: ${paddle}`);
      expect(text(mainOf(page(plain, `${file}.html`))), file).toContain(`Last updated: ${plainDate}`);
    }
    // The refund policy's Whop date is printed only where the Whop wording is.
    for (const site of [paddleProduction, plain]) expect(text(mainOf(page(site, 'refund.html')))).not.toContain('29 November 2026');
  });

  it("privacy: Resend's row names the Whop alert to our support mailbox, only in a build with whop", () => {
    // src/billing/whop.ts "Alerts": Whop's ids, the account id and the buyer's email from the event pass through Resend, never card details.
    // Production and staging build "ai" too: privacy draft 13 (approved 2026-11-30) comes between the two.
    const aiReport = 'A report sent with the "Report this QR code" form on an AI tool page also passes through Resend to our support mailbox: the reported link or image address, what the report says, and your email address if you give one.';
    for (const site of [production, staging]) expect(text(mainOf(page(site, 'privacy.html')))).toContain(`Messages sent with the contact form also pass through Resend on their way to our support mailbox. ${aiReport} ${WHOP_ALERT_SENTENCE}`);
    for (const site of [paddleProduction, plain]) {
      const privacy = text(mainOf(page(site, 'privacy.html')));
      expect(privacy).toContain('Messages sent with the contact form also pass through Resend on their way to our support mailbox.');
      expect(privacy).not.toContain('an alert with its Whop references');
    }
  });

  it('privacy: section 5 says how long our Whop alerts stay in the support mailbox, only in a build with whop', () => {
    for (const site of [production, staging]) {
      const privacy = text(mainOf(page(site, 'privacy.html')));
      expect(privacy).toContain(WHOP_ALERT_RETENTION);
      // In section 5, just before the billing records.
      const at = privacy.indexOf(WHOP_ALERT_RETENTION);
      expect(at).toBeGreaterThan(privacy.indexOf('5. How long we keep it'));
      expect(at).toBeLessThan(privacy.indexOf('Billing records:'));
    }
    for (const site of [paddleProduction, plain]) expect(text(mainOf(page(site, 'privacy.html')))).not.toContain('Our alerts about Whop payments');
  });
});

/** Every text file a build wrote, relative to its directory (fonts and emoji left out). */
const textFiles = (dir: string, prefix = ''): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name === '_emoji' || name === 'fonts' ? [] : textFiles(full, `${prefix}${name}/`);
    return /\.(html|js|css|xml|txt|yaml|json)$|^_(headers|redirects)$/.test(name) ? [`${prefix}${name}`] : [];
  });
/** Every file a build wrote, relative to its directory. */
const allFiles = (dir: string, prefix = ''): string[] =>
  readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? allFiles(join(dir, name), `${prefix}${name}/`) : [`${prefix}${name}`]));

describe('the production build sells through Whop (GO-LIVE-WHOP.md step 4), with none of staging\'s other features but those of deploys 1, 2 and 3 and the ships of 2026-12-12 and 2026-12-18', () => {
  it('has the Whop feature, the three features of deploy 1, the four of deploy 2, the one of deploy 3, office files to PDF (the ship of 2026-12-12) and the email signature tool (the ship of 2026-12-18), and keeps every staging-only feature off', () => {
    expect(production.features.whop).toBe(true);
    for (const feature of STAGING_ONLY) expect(production.features[feature], feature).toBe(false);
    for (const feature of [...DEPLOY_1, ...DEPLOY_2, ...DEPLOY_3, ...SHIP_1212, ...SHIP_1218]) expect(production.features[feature], feature).toBe(true);
    // Since the ship of 2026-12-18, production publishes every feature staging does (none is staging's only).
    expect(FEATURES.filter((feature) => staging.features[feature] && !production.features[feature])).toEqual([...STAGING_ONLY]);
    // "whop" adds no page: production publishes the pages of its Paddle build, no more and no fewer.
    expect(production.pages.map((entry) => entry.outPath).sort()).toEqual(paddleProduction.pages.map((entry) => entry.outPath).sort());
  });

  it('footer: "Payments processed by Whop." on every page and in the footer published for the Worker\'s pages', () => {
    for (const entry of production.pages) {
      const footer = footerOf(entry.html);
      expect(footer, entry.outPath).toContain('<p>Payments processed by Whop.</p>');
      expect(footer, entry.outPath).not.toContain('Paddle');
    }
    expect(production.footer).toContain('<p>Payments processed by Whop.</p>');
    expect(production.footer).not.toContain('Paddle');
  });

  it('pricing and home page: who processes the payment, who sells, the tax, and how each card is billed', () => {
    const html = page(production, 'pricing.html');
    expect(text(mainOf(html))).toContain(SELLER);
    expect(text(mainOf(html))).toContain(TAX_USD);
    expect(html).toContain('<meta name="description" content="Link To Card pricing: Free (100 images a month), Starter at $9 and Pro at $29 a month, plus manual top-ups. Payments processed by Whop.">');
    for (const id of PLAN_ORDER) {
      const card = html.slice(html.indexOf(`data-plan="${id}"`), html.indexOf('</article>', html.indexOf(`data-plan="${id}"`)));
      expect(card, id).toContain(PLANS[id].paddleProductName === null ? '<p class="plan-billing">No card required.</p>' : '<p class="plan-billing">Billed monthly through Whop.</p>');
    }
    expect(html).toContain('<p class="plan-billing">One-time payment through Whop.</p>');
    const home = text(mainOf(page(production, 'index.html')));
    expect(home).toContain(TAX_USD);
    expect(home).toContain('Yes. You can ask us for a refund within 30 days of a payment; payments are processed by Whop, which returns the money once we approve. The refund policy has the details.');
  });

  it('terms, privacy and refund policy: the Whop text staging has carried since 2026-11-29', () => {
    const terms = text(mainOf(page(production, 'terms.html')));
    expect(terms).toContain(TAX_TERMS);
    expect(terms).toContain(`7. Payment ${SELLER}`);
    expect(terms).toContain(`${CANCEL} When you cancel:`);
    expect(terms).toContain(CHANGING_PLAN);
    expect(terms).toContain('the unused part of the current paid period will be refunded through Whop.');
    const privacy = text(mainOf(page(production, 'privacy.html')));
    expect(privacy).toContain('When you start a checkout, we send Whop your account ID and the email address on your account, so that the payment can be matched to your account.');
    expect(privacy).toContain(PAYMENT_DETAILS);
    expect(privacy).toContain(
      "Whop Payments (payment processing) Your account ID and the email address on your account, sent when you start a checkout, and the details you enter at checkout, including payment details, handled under Whop's privacy policy.",
    );
    expect(privacy).toContain("When you buy a plan, you go to Whop's checkout page on whop.com. Whop may set its own cookies there; they are covered by Whop's privacy policy, not by this page.");
    const refund = text(mainOf(page(production, 'refund.html')));
    expect(refund).toContain(REFUND_RETURN);
    expect(refund).toContain(SELLER);
    expect(refund).toContain(`${CANCEL} Your plan stays active until the end of the period you paid for and then doesn't renew. Cancelling does not by itself refund a payment`);
  });

  it('says nothing on any page that is only true of Paddle, or untrue of Whop, and no plan button says "Coming soon"', () => {
    for (const entry of production.pages) {
      for (const claim of UNTRUE_OF_WHOP) expect(text(entry.html), `${entry.outPath}: ${claim}`).not.toMatch(claim);
      expect(text(entry.html), entry.outPath).not.toMatch(UNCONDITIONAL_TAX);
      expect(text(entry.html), entry.outPath).not.toMatch(STARTER_SET_TO_END);
      // Checkout is open (CHECKOUT_ENABLED "true"): no page is built with a button already closed; pricing.js
      // shows "Coming soon" only when GET /api/config says checkout is closed (tested below).
      expect(entry.html, entry.outPath).not.toContain('Coming soon');
    }
  });

  it('publishes the Whop checkout scripts staging runs, and its pages link the published copies', () => {
    const outDir = join(temp, 'production');
    const built = buildSite({ outDir, env: productionEnv, now: NOW });
    const switches = { ...built.features, ...built.settings };
    const stagingDir = join(temp, 'staging-scripts');
    buildSite({ outDir: stagingDir, env: stagingEnv, now: NOW });
    // Only the scripts production publishes (the staging-only tools' scripts are not among them).
    const published = new Set(allFiles(outDir));
    expect(scripts().filter((file) => hasScriptBlocks(file) && read(`site/public/${file}`).includes('feature:whop')).every((file) => published.has(file))).toBe(true);
    for (const file of scripts().filter((file) => hasScriptBlocks(file) && published.has(file))) {
      const written = readFileSync(join(outDir, file));
      expect(written.equals(publishedPublicFile(file, readFileSync(join(ROOT, 'site/public', file)), switches)), file).toBe(true);
    }
    // The browser rules tested below (checkout.js, pricing.js, site.js, the dashboard) are staging's copies, byte for byte.
    for (const file of ['assets/js/checkout.js', 'assets/js/pricing.js', 'assets/js/site.js', 'assets/js/dashboard.js', 'assets/js/dashboard/helpers.js', 'assets/js/dashboard/billing.js']) {
      expect(readFileSync(join(outDir, file)).equals(readFileSync(join(stagingDir, file))), file).toBe(true);
    }
    expect(readFileSync(join(outDir, 'assets/js/checkout.js'), 'utf8')).toContain('export async function startWhopCheckout(item, fetchImpl)');
    expect(readFileSync(join(outDir, 'assets/partials/footer.html'), 'utf8')).toContain('<p>Payments processed by Whop.</p>');
    const version = createHash('sha256').update(readFileSync(join(outDir, 'assets/js/pricing.js'))).digest('hex').slice(0, 10);
    expect(readFileSync(join(outDir, 'pricing.html'), 'utf8')).toContain(`<script type="module" src="/assets/js/pricing.js?v=${version}"></script>`);
  });
});

describe('a build without "whop" is the Paddle site, as before', () => {
  it('prints the Paddle sentences on the pages that had them', () => {
    for (const site of [paddleProduction, plain]) {
      for (const file of ['pricing.html', 'terms.html', 'refund.html']) expect(text(page(site, file)), file).toContain(PADDLE_MOR);
      expect(text(mainOf(page(site, 'pricing.html')))).toContain('Prices are in USD and exclude tax; Paddle, our reseller and Merchant of Record, adds any applicable sales tax or VAT at checkout.');
      expect(page(site, 'pricing.html')).toContain(`Billed by Paddle as &ldquo;${TOPUP.paddleProductName}&rdquo;.`);
      expect(site.footer).toContain('<p>Payments secured by Paddle, our Merchant of Record.</p>');
    }
  });

  it('carries no trace of Whop in any file it publishes, pages, scripts and the footer asset alike', () => {
    for (const [name, env] of [['production-paddle', paddleProductionEnv], ['default', {}]] as const) {
      const outDir = join(temp, name);
      buildSite({ outDir, env, now: NOW });
      const files = textFiles(outDir);
      expect(files.length, name).toBeGreaterThan(40);
      for (const file of files) expect(readFileSync(join(outDir, file), 'utf8'), `${name}: ${file}`).not.toMatch(/whop/i);
    }
    // The Whop production build writes the same files as its Paddle build: "whop" changes words and scripts, not the file list.
    expect(allFiles(join(temp, 'production')).sort()).toEqual(allFiles(join(temp, 'production-paddle')).sort());
  });
});

/* ------------------------------------------------------------------ */
/* The owner's checklists (GO-LIVE-WHOP.md, scripts/setup-whop.md)      */
/* ------------------------------------------------------------------ */

describe("the owner's Whop checklists say what the site and the code need", () => {
  const golive = read('GO-LIVE-WHOP.md');
  const setup = read('scripts/setup-whop.md');
  const row = (doc: string, start: string): string => {
    const at = doc.indexOf(start);
    expect(at, start).toBeGreaterThanOrEqual(0);
    return doc.slice(at, doc.indexOf('\n', at));
  };
  const section = (doc: string, heading: RegExp): string => {
    const start = doc.search(heading);
    expect(start, String(heading)).toBeGreaterThanOrEqual(0);
    const next = doc.slice(start + 1).search(/^## /m);
    return next === -1 ? doc.slice(start) : doc.slice(start, start + 1 + next);
  };

  it('emailing account holders is a required step before the deploy, as Privacy section 11 promises for a new processor', () => {
    const email = row(golive, '| Email account holders (required, before step 4) |');
    expect(email).toContain('Privacy section 11 names "a new processor"');
    expect(email).toContain('Terms section 12');
    expect(email).toContain('before the step 4 deploy every account holder in production gets an email');
    expect(email).toContain('may be skipped only if Ahmad decides in writing');
    expect(golive.indexOf('| Email account holders')).toBeLessThan(golive.indexOf('## Switch on'));
    expect(golive).not.toContain('Email account holders first (Terms section 12, Privacy section 11)? Ask Ahmad');
    // The effective day the email names is the date the Whop text carries (`updated.whop`), not legalUpdated.
    expect(email).toContain('the effective day it names is the date of the Whop text: `updated.whop` in the front matter of the three legal pages');
    expect(email).not.toContain("step 4's `legalUpdated`");
  });

  it('step 4 dates the legal pages with `updated.whop` and leaves legalUpdated, so only the Whop build changes date', () => {
    const step4 = row(golive, '| 4. The change |');
    expect(step4).toContain('their Whop text carries its own, `updated.whop: 2026-11-29` in their front matter');
    expect(step4).toContain('`legalUpdated` in `site/site.config.json` stays as it is');
    expect(step4).not.toContain('`legalUpdated` to that day');
    // The privacy policy's Whop text is dated 2026-11-30 since the sentence about the Whop alert (README.md changelog).
    for (const file of ['terms', 'refund']) expect(read(`site/content/${file}.md`).split(/^---$/m)[1], file).toMatch(/^updated\.whop: 2026-11-29$/m);
    expect(read('site/content/privacy.md').split(/^---$/m)[1]).toMatch(/^updated\.whop: 2026-11-30$/m);
  });

  it('step 4 deploys only with both Whop secrets set, and records the version id the deploy prints', () => {
    const step4 = row(golive, '| 4. The change |');
    const list = step4.indexOf('`npx wrangler secret list --env production` naming `WHOP_API_KEY` and `WHOP_WEBHOOK_SECRET`');
    expect(list).toBeGreaterThan(0);
    expect(step4).toContain('if either Whop name is missing, do not deploy');
    expect(list).toBeLessThan(step4.lastIndexOf('`npm run deploy:production`'));
    expect(step4).toContain('write down the `Current Version ID` it prints (also shown by `npx wrangler deployments status --env production`, and the last entry of `npx wrangler deployments list --env production`, which lists oldest first)');
    // The Worker agrees: without the webhook secret its checkout stays closed (tests/whop-checkout.test.ts).
    expect(read('src/billing/whop.ts')).toContain('if (whopWebhookSecrets(env).length === 0) return null;');
  });

  it('check 1 runs check:deploy expecting checkout open, which also proves the webhook secret is set', () => {
    const check1 = row(golive, '1. `npm run check:deploy');
    expect(check1).toContain('`npm run check:deploy -- https://linktocard.com --checkout open` prints `billing provider: whop`, `checkout: open`, `whop environment: production` and `whop webhook: secret set`');
    expect(check1).toContain('report the `Current Version ID` of step 4');
    // Each line it names is one the script prints (tests/node/check-deploy.test.ts runs it).
    const script = read('scripts/check-deploy.mjs');
    for (const printed of ['`billing provider: ${provider}`', "`checkout: ${checkoutOpen ? 'open' : 'closed'}`", '`whop environment: ${config?.whop?.environment}`', "'secret set'"]) expect(script).toContain(printed);
    const back = golive.slice(golive.indexOf('- Switch back'), golive.indexOf('- A bad deploy'));
    expect(back).toContain('then `npm run check:deploy -- https://linktocard.com --checkout closed`');
  });

  it('staging test memberships are cancelled, not only refunded, before the staging webhook goes', () => {
    expect(section(setup, /^## 0\. /m)).toContain('**A refund does not stop a subscription.** Also cancel every membership a staging');
    expect(row(golive, '| Staging |')).toContain('cancel the Pro membership in Whop at once (a refund does not stop a subscription)');
    const step3 = row(golive, '| 3. Staging out of the live business |');
    expect(step3).toMatch(/^\| 3\. Staging out of the live business \| First, in the live business, cancel every membership bought from staging/);
    expect(step3.indexOf('cancel every membership')).toBeLessThan(step3.indexOf('delete the webhook'));
  });

  it('the switch back keeps the Whop legal text until no Whop membership is in force, and says how to count them', () => {
    const back = golive.slice(golive.indexOf('- Switch back'), golive.indexOf('- A bad deploy'));
    expect(back).toContain('**Stage A, stop selling:** only `CHECKOUT_ENABLED = "false"`');
    expect(back).toContain("SELECT COUNT(*) AS n FROM users WHERE paddle_subscription_id LIKE 'mem_%'");
    expect(back.indexOf('must answer 0')).toBeLessThan(back.indexOf('`whop` out of `SITE_FEATURES=`'));
    expect(read('GO-LIVE-PAID.md')).toContain('After a switch back from Whop: only once no Whop membership is in force');
  });

  it('the tax row promises no more than the site does, and names the limits of both modes', () => {
    const tax = row(golive, '| Whop: tax |');
    expect(tax).toContain('Any sales tax or VAT that Whop calculates for your location is added at checkout');
    expect(tax).toContain('The mode is necessary, not sufficient');
    expect(tax).not.toMatch(UNCONDITIONAL_TAX);
    expect(setup).toContain('Choosing a mode is necessary, not sufficient');
    expect(setup).not.toMatch(UNCONDITIONAL_TAX);
  });

  it('the API key comes last on staging: the tax settings, the webhook secret and a test event first', () => {
    const tax = setup.indexOf('## 2. Settings > Tax');
    const secret = setup.indexOf('npx wrangler secret put WHOP_WEBHOOK_SECRET --env staging');
    const test = setup.indexOf('## 4. Send a test event');
    const key = setup.indexOf('npx wrangler secret put WHOP_API_KEY --env staging');
    expect([tax, secret, test, key].every((at) => at > 0)).toBe(true);
    expect(tax).toBeLessThan(secret);
    expect(secret).toBeLessThan(test);
    expect(test).toBeLessThan(key);
  });

  it('the webhook is pinned to the API version the Worker reads (2026-11-25), on staging and at go-live, with how to check it', () => {
    const flat = (doc: string): string => doc.replace(/\s+/g, ' ');
    expect(WHOP_API_VERSION_DATE).toBe('2026-11-25');
    const webhook = flat(section(setup, /^## 3\. /m));
    expect(webhook).toContain(`- **API version:** \`${WHOP_API_VERSION_DATE}\`. The dashboard offers dated versions only`);
    expect(webhook).toContain(`"the dated API version (Api-Version-Date) to pin this webhook's payloads to"`);
    expect(webhook).not.toContain('**API version:** `v1`');
    expect(webhook).not.toMatch(/no version pin|nothing to choose/);
    expect(webhook).toContain(`"api_version_date": "${WHOP_API_VERSION_DATE}"`);
    expect(webhook).toContain('`developer:manage_webhook`');
    const step2 = row(golive, '| 2. Webhook |');
    expect(step2).toContain(`API version \`${WHOP_API_VERSION_DATE}\``);
    expect(step2).not.toContain('API version `v1`');
    expect(step2).toContain(`"api_version_date": "${WHOP_API_VERSION_DATE}"`);
    expect(step2.indexOf('API version `2026-11-25`')).toBeLessThan(step2.indexOf('npx wrangler secret put WHOP_WEBHOOK_SECRET --env production'));
    expect(flat(setup)).toContain(`The Worker sends \`Api-Version-Date: ${WHOP_API_VERSION_DATE}\` on every call`);
    for (const doc of [setup, golive]) expect(doc).not.toContain('2026-11-13');
    const readme = flat(read('README.md'));
    expect(readme).toContain(`its \`api_version_date\` is \`${WHOP_API_VERSION_DATE}\``);
    expect(readme).not.toContain('keeps the shape it started with');
    expect(flat(read('tests/fixtures/whop/README.md'))).toContain(`registered on the dated API version \`${WHOP_API_VERSION_DATE}\``);
  });

  it('a store purchase in production is said to reach its plan through the payment, as the code does at 2026-11-25', () => {
    expect(section(setup, /^## 1\. /m).replace(/\s+/g, ' ')).toContain('the payment reads its membership from Whop (`GET /memberships/{id}`)');
    expect(read('README.md').replace(/\s+/g, ' ')).toContain('reads its membership from Whop (`GET /memberships/{id}`)');
  });

  // Each result the events table names is one the code returns, so the owner can find it in webhook_events.
  const whopSource = read('src/billing/whop.ts');
  const namesResults = (text: string, results: string[]): void => {
    for (const result of results) {
      expect(text).toContain(`\`${result}\``);
      expect(whopSource).toContain(`'${result}'`);
    }
  };

  it('the payment.succeeded row says what a Starter or Pro payment does at 2026-11-25, as the code does', () => {
    const payment = row(setup, '| `payment.succeeded` |');
    expect(payment).not.toContain('is only noted');
    expect(payment).toContain('A Starter or Pro payment from our checkout closes its checkout link');
    expect(payment).toContain('renewals are left alone');
    expect(payment).toContain('reads that membership from Whop (`GET /memberships/{id}`) and applies it');
    expect(payment).toContain('never replaces a plan in force');
    expect(payment).toContain('Otherwise the plan comes from the membership events');
    expect(payment).toContain('one Whop refuses (a 403 for a key without `member:basic:read`, a 404) is logged instead');
    namesResults(payment, ['ok:subscription_payment:link_kept', 'ok:subscription_payment:membership_applied', 'ok:subscription_payment:membership_unread']);
  });

  it("the refund row says what happens when no total in the refund's currency was noted, and what the owner does then", () => {
    const refund = row(setup, '| `refund.created`, `refund.updated` |');
    expect(refund).toContain("With no credited total in the refund's currency");
    expect(refund).toContain('the top-up is left alone and logged');
    expect(refund).toContain('set `topups.refunded_at` by hand');
    expect(refund).toContain("UPDATE topups SET refunded_at = <now in ms> WHERE paddle_transaction_id = '<pay_...>' AND refunded_at IS NULL");
    namesResults(refund, ['ignored:refund_total_unknown']);
    // The column the hand fix names is the one markTopupRefunded sets.
    expect(read('src/lib/quota.ts')).toContain("'UPDATE topups SET refunded_at = ?1 WHERE paddle_transaction_id = ?2 AND refunded_at IS NULL'");
  });

  it("the checkout-link permissions cite Whop's API reference at 2026-11-25, not an SDK's list", () => {
    const remove = row(setup, '| `checkout_configuration:delete` |');
    expect(remove).toContain("Whop's API reference at 2026-11-25 names this permission for `DELETE /checkout_configurations/{id}`");
    expect(setup).not.toContain('the saved API pages do not show this endpoint');
    expect(setup).not.toContain("permission list of Whop's SDK 2.8.1");
    expect(setup.replace(/\s+/g, ' ')).toContain("Whop's API reference at 2026-11-25 names only `checkout_configuration:create` for `POST /checkout_configurations`");
  });

  it('the API key has the permission that closes old checkout links, here and at go-live', () => {
    expect(setup).toContain('| `checkout_configuration:delete` |');
    expect(row(golive, '| 1. API key |')).toContain('`checkout_configuration:delete`');
    // A failed period-end cancel is named where the owner looks, with what to do.
    expect(golive).toContain('An `ok:replaced:cancel_failed:<mem_id>` row');
  });
});

/* ------------------------------------------------------------------ */
/* The Whop webhook tests say which shapes 2026-11-25 does not send      */
/* ------------------------------------------------------------------ */

describe('the Whop webhook tests label the refund shapes the pinned version does not send', () => {
  it('a test of a refund stated in Money objects or strings, or named only by payment_id, says it is defensive', () => {
    const source = read('tests/whop-webhook.test.ts');
    const titles = [...source.matchAll(/^\s*it\(\s*'((?:[^'\\]|\\.)*)'/gm)].map((match) => match[1] ?? '');
    // RefundLegacy at 2026-11-25 states amount as a number and payment.total as a number or null, and has no payment_id.
    const offShape = titles.filter((title) => /Money objects?|strings?\b|payment_id/.test(title) && /refund/.test(title));
    expect(offShape).toHaveLength(2);
    for (const title of offShape) expect(title).toMatch(/defensive/);
  });
});

/* ------------------------------------------------------------------ */
/* The browser scripts' feature blocks                                  */
/* ------------------------------------------------------------------ */

const JS_DIR = join(ROOT, 'site/public/assets/js');
const scripts = (dir = JS_DIR, prefix = 'assets/js/'): string[] =>
  readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? scripts(join(dir, name), `${prefix}${name}/`) : name.endsWith('.js') ? [`${prefix}${name}`] : []));
const MARKER = /^[ \t]*\/\/[ \t]*\/?feature:whop[ \t]*$/;
/** A marker line of any feature or build setting. */
const ANY_MARKER = /^[ \t]*\/\/[ \t]*\/?feature:[a-z][a-z0-9-]*[ \t]*$/;
/** The repository copy without its whop blocks, worked out line by line (not with the build's own code). */
const withoutBlocks = (source: string): string => {
  const kept: string[] = [];
  let inside = false;
  for (const line of source.split('\n')) {
    if (MARKER.test(line)) inside = !line.includes('/feature:') ? true : false;
    else if (!inside) kept.push(line);
  }
  return kept.join('\n');
};
const parses = (code: string, file: string): void => {
  expect(() => transformSync(code, { format: 'esm', loader: 'js', sourcefile: file }), file).not.toThrow();
};

describe("the browser scripts' feature blocks", () => {
  it('are in the six scripts that sell, and only add whole lines: without "whop" a script is its copy minus those lines', () => {
    const blocked = scripts().filter((file) => hasScriptBlocks(file) && read(`site/public/${file}`).includes('feature:whop'));
    expect(blocked.sort()).toEqual(['assets/js/checkout.js', 'assets/js/dashboard.js', 'assets/js/dashboard/billing.js', 'assets/js/dashboard/helpers.js', 'assets/js/pricing.js', 'assets/js/site.js']);
    // Other features' blocks (og-checker.js has "ai" ones) are held on, so that only "whop" makes the difference.
    const allOn = Object.fromEntries([...FEATURES, ...Object.keys(SETTINGS)].map((name) => [name, true]));
    const withoutMarkers = (text: string): string => text.split('\n').filter((line) => !ANY_MARKER.test(line)).join('\n');
    for (const file of scripts().filter(hasScriptBlocks)) {
      const data = readFileSync(join(ROOT, 'site/public', file));
      const source = data.toString('utf8');
      const off = publishedPublicFile(file, data, { ...allOn, whop: false });
      const on = publishedPublicFile(file, data, allOn);
      expect(off.toString('utf8'), file).toBe(withoutMarkers(withoutBlocks(source)));
      expect(off.toString('utf8'), file).not.toMatch(/whop/i);
      expect(on.toString('utf8'), file).toBe(withoutMarkers(source));
      expect(on.toString('utf8'), file).not.toMatch(/^[ \t]*\/\/[ \t]*\/?feature\s*:/m);
      parses(off.toString('utf8'), `${file} without whop`);
      parses(on.toString('utf8'), `${file} with whop`);
      // A script without blocks is the very same bytes.
      if (!source.includes('feature:')) expect(off).toBe(data);
    }
  });

  it('are whole "// feature:x" lines; a no-x block, a nested or unclosed one and a typo stop the build', () => {
    const js = (source: string, on: boolean): string => applyFeatureBlocks(source, { whop: on }, 'x.js', 'js');
    const source = 'a();\n  // feature:whop\n  b();\n  // /feature:whop\nc();\n';
    expect(js(source, false)).toBe('a();\nc();\n');
    expect(js(source, true)).toBe('a();\n  b();\nc();\n');
    expect(() => js('// feature:no-whop\nb();\n// /feature:no-whop\n', true)).toThrow(/x\.js:1: a browser script takes only feature:x blocks that add lines, not feature:no-whop/);
    expect(() => js('// feature:whop\nb();\n', true)).toThrow(/feature:whop is never closed/);
    expect(() => js('// feature:whop\n// feature:ai\n// /feature:ai\n// /feature:whop\n', true)).toThrow(/feature blocks do not nest/);
    expect(() => js('// feature: whop\nb();\n', true)).toThrow(/x\.js:1: malformed feature marker/);
    expect(() => js('// feature:whopp\nb();\n// /feature:whopp\n', true)).toThrow(/unknown feature "whopp"/);
    // HTML markers mean nothing in a script, and a marker must be the whole line.
    expect(js('const s = "<!-- feature:whop -->";\nf(); // feature:whop\n', false)).toBe('const s = "<!-- feature:whop -->";\nf(); // feature:whop\n');
    // Generated bundles are copied as they are.
    expect(hasScriptBlocks('assets/js/vendor/pdf-local.js')).toBe(false);
    expect(hasScriptBlocks('assets/css/site.css')).toBe(false);
  });

  it('are applied to what the staging build writes, and its pages link the published copies', () => {
    const outDir = join(temp, 'staging');
    const built = buildSite({ outDir, env: stagingEnv, now: NOW });
    const switches = { ...built.features, ...built.settings };
    for (const file of scripts().filter(hasScriptBlocks)) {
      const written = readFileSync(join(outDir, file));
      expect(written.equals(publishedPublicFile(file, readFileSync(join(ROOT, 'site/public', file)), switches)), file).toBe(true);
    }
    expect(readFileSync(join(outDir, 'assets/js/checkout.js'), 'utf8')).toContain('export async function startWhopCheckout(item, fetchImpl)');
    const version = createHash('sha256').update(readFileSync(join(outDir, 'assets/js/pricing.js'))).digest('hex').slice(0, 10);
    expect(readFileSync(join(outDir, 'pricing.html'), 'utf8')).toContain(`<script type="module" src="/assets/js/pricing.js?v=${version}"></script>`);
  });
});

describe('the Content-Security-Policy', () => {
  // As it was before Whop: a Whop checkout is a top-level navigation to whop.com (no frame, no script,
  // no connection from the page), so the policy needs nothing for it (spec §4).
  const CSP =
    "Content-Security-Policy: default-src 'self'; script-src 'self' https://cdn.paddle.com https://challenges.cloudflare.com https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline' https://*.paddle.com; img-src 'self' data: blob: https://*.paddle.com; font-src 'self'; connect-src 'self' https://*.paddle.com https://cloudflareinsights.com; frame-src https://*.paddle.com https://challenges.cloudflare.com; form-action 'self' mailto:; base-uri 'self'; object-src 'none'; frame-ancestors 'none'";

  it('is unchanged, names no Whop host, and every build publishes site/public/_headers as it is, but for its feature blocks', () => {
    const headers = read('site/public/_headers');
    expect(headers.split('\n').map((line) => line.trim()).filter((line) => line.startsWith('Content-Security-Policy:'))).toEqual([CSP]);
    expect(headers).not.toMatch(/whop/i);
    // Since round 2 of the email signature tool (2026-12-16) _headers has one "# feature:signature" block, the cache
    // rule of its flags: staging's build has the tool, and production's since the ship of 2026-12-18. The policy is the
    // same in every build.
    for (const [name, signature] of [['production', true], ['production-paddle', true], ['default', false], ['staging', true]] as const) {
      const published = readFileSync(join(temp, name, '_headers'), 'utf8');
      expect(published, name).toBe(applyFeatureBlocks(headers, { signature }, '_headers', 'yaml'));
      expect(published.split('\n').map((line) => line.trim()).filter((line) => line.startsWith('Content-Security-Policy:')), name).toEqual([CSP]);
    }
  });
});

/* ------------------------------------------------------------------ */
/* The browser's Whop rules                                             */
/* ------------------------------------------------------------------ */

type Outcome = { type: string; url?: string; message?: string };
interface Checkout {
  checkoutIsOpen(config: unknown): boolean;
  checkoutAction(input: { item: string; user: unknown; config: unknown; origin: string }): Outcome & { item?: string };
  isWhopCheckoutUrl(url: string): boolean;
  whopCheckoutOutcome(status: number, body: unknown, item: string): Outcome;
  startWhopCheckout(item: string, fetchImpl?: (url: string, init: RequestInit) => Promise<unknown>): Promise<Outcome>;
  whopReturnStatus(value: unknown): string;
  whopCheckoutReturn(search: string): { status: string; item: string | null } | null;
  WHOP_CHECKOUT_FAILED: string;
}
interface Helpers {
  billingActions(user: unknown, config: unknown): Array<{ type: string; item?: string; plan?: string; replaces?: string }>;
  moreImagesHint(actions: unknown[]): string;
  portalLabel(user: unknown): string;
  whopBillingHint(user: unknown): string | null;
  whopUpgradeNotice(config: unknown): string;
  whopReturnBaseline(snapshot: unknown, item: string | null, me: unknown, options?: { validDays?: number; now?: number }): { item: string; plan: string | null; topup_remaining: number };
  whopCheckoutSettled(before: unknown, me: unknown): boolean;
  whopCheckoutReturn(search: string): unknown;
  WHOP_PAYMENTS_HINT: string;
}
const load = async <T>(name: string): Promise<T> => (await import(pathToFileURL(join(JS_DIR, name)).href)) as T;

/** GET /api/config as a deployment that sells through Whop answers it (src/routes/dashboard.ts). */
const plans = PLAN_ORDER.map((id) => ({ id, name: PLANS[id].name, price_usd: PLANS[id].priceUsd, monthly_images: PLANS[id].monthlyImages, top_ups: PLANS[id].topUps }));
const whopConfig = { paddle: null, whop: { environment: 'production' }, billing: { provider: 'whop', checkout_open: true }, plans, support_email: 'support@linktocard.test', topup: { price_usd: TOPUP.priceUsd, images: TOPUP.images, valid_days: TOPUP.validDays } };
const closedConfig = { ...whopConfig, whop: null, billing: { provider: 'whop', checkout_open: false } };
const paddleConfig = { ...whopConfig, whop: null, billing: { provider: 'paddle', checkout_open: true }, paddle: { environment: 'sandbox', client_token: 'test_token', prices: { starter: 'pri_s', pro: 'pri_p', topup: 'pri_t' } } };
const member = (plan: string, provider: 'whop' | 'paddle' | null, extra: Record<string, unknown> = {}) => ({
  id: `u_${plan}`,
  email: `${plan}@example.com`,
  plan,
  has_billing: provider !== null,
  billing_provider: provider,
  subscription: provider === null || plan === 'free' ? null : { status: 'active', period_end: '2026-12-29T00:00:00.000Z', cancel_at: null, provider },
  ...extra,
});
const PURCHASE_URL = 'https://whop.com/checkout/ch_0000000000000/?email=free%40example.com';

describe('checkout.js with Whop', () => {
  it('counts a Whop checkout as open, as it does Paddle\'s', async () => {
    const { checkoutIsOpen } = await load<Checkout>('checkout.js');
    expect(checkoutIsOpen(whopConfig)).toBe(true);
    expect(checkoutIsOpen(paddleConfig)).toBe(true);
    expect(checkoutIsOpen(closedConfig)).toBe(false);
    expect(checkoutIsOpen({ paddle: null })).toBe(false);
    expect(checkoutIsOpen(null)).toBe(false);
  });

  it('checkoutAction: sign in first, a paid plan changes in the dashboard, otherwise a Whop checkout of that item', async () => {
    const { checkoutAction } = await load<Checkout>('checkout.js');
    const origin = 'https://linktocard.com';
    for (const item of ['starter', 'pro', 'topup']) {
      expect(checkoutAction({ item, user: null, config: whopConfig, origin })).toEqual({ type: 'redirect', url: `/login?next=/pricing%3Fcheckout%3D${item}` });
      expect(checkoutAction({ item, user: member('free', null), config: whopConfig, origin })).toEqual({ type: 'whop', item });
    }
    // A paid account choosing a plan on the pricing page goes to its dashboard, as with Paddle.
    expect(checkoutAction({ item: 'pro', user: member('starter', 'whop'), config: whopConfig, origin })).toEqual({ type: 'redirect', url: '/dashboard#billing' });
    expect(checkoutAction({ item: 'starter', user: member('pro', 'whop'), config: whopConfig, origin })).toEqual({ type: 'redirect', url: '/dashboard#billing' });
    // A top-up on any plan that has them (plans.ts: every plan today).
    for (const id of PLAN_ORDER) {
      const action = checkoutAction({ item: 'topup', user: member(id, id === 'free' ? null : 'whop'), config: whopConfig, origin });
      expect(action, id).toEqual(PLANS[id].topUps ? { type: 'whop', item: 'topup' } : expect.objectContaining({ type: 'message' }));
    }
    const noTopUps = { ...whopConfig, plans: plans.map((plan) => ({ ...plan, top_ups: false })) };
    expect(checkoutAction({ item: 'topup', user: member('free', null), config: noTopUps, origin })).toEqual({ type: 'message', message: 'Top-ups are not available.' });
    // Paddle's overlay is unchanged where there is no `whop` block.
    expect(checkoutAction({ item: 'starter', user: member('free', null), config: paddleConfig, origin })).toMatchObject({ type: 'checkout', options: { items: [{ priceId: 'pri_s', quantity: 1 }] } });
  });

  it('turns each answer of POST /api/billing/checkout into what the page does', async () => {
    const { whopCheckoutOutcome, WHOP_CHECKOUT_FAILED } = await load<Checkout>('checkout.js');
    expect(WHOP_CHECKOUT_FAILED).toBe('Checkout could not start. Try again in a moment.');
    expect(whopCheckoutOutcome(200, { url: PURCHASE_URL, item: 'starter' }, 'starter')).toEqual({ type: 'navigate', url: PURCHASE_URL });
    expect(whopCheckoutOutcome(200, { url: 'https://sandbox.whop.com/checkout/ch_1/', item: 'pro' }, 'pro')).toEqual({ type: 'navigate', url: 'https://sandbox.whop.com/checkout/ch_1/' });
    // Only https links to Whop's own hosts: anything else is refused, whatever the server said.
    for (const url of ['http://whop.com/checkout/ch_1/', 'https://evil.example/whop.com', 'https://whop.com.evil.example/', 'https://www.whop.com/x', 'https://whop.com:8443/x', 'https://user@whop.com/x', 'javascript:alert(1)', '/checkout/ch_1/', '', 42]) {
      expect(whopCheckoutOutcome(200, { url }, 'pro'), String(url)).toEqual({ type: 'message', message: WHOP_CHECKOUT_FAILED });
    }
    expect(whopCheckoutOutcome(200, null, 'pro')).toEqual({ type: 'message', message: WHOP_CHECKOUT_FAILED });
    expect(whopCheckoutOutcome(401, { error: { code: 'unauthorized', message: 'Sign in first.' } }, 'pro')).toEqual({ type: 'redirect', url: '/login?next=/pricing%3Fcheckout%3Dpro' });
    expect(whopCheckoutOutcome(409, { error: { code: 'conflict', message: 'You are already on the Pro plan.' } }, 'pro')).toEqual({ type: 'message', message: 'You are already on the Pro plan.' });
    expect(whopCheckoutOutcome(400, { error: { code: 'invalid_request', message: '"item" must be "starter", "pro" or "topup".' } }, 'x')).toEqual({ type: 'message', message: '"item" must be "starter", "pro" or "topup".' });
    expect(whopCheckoutOutcome(409, null, 'pro')).toEqual({ type: 'message', message: WHOP_CHECKOUT_FAILED });
    expect(whopCheckoutOutcome(503, { error: { code: 'not_configured', message: 'Checkout is not open yet.' } }, 'pro')).toEqual({ type: 'closed' });
    // The server's own text for anything else is not shown: it may describe Whop, not the visitor's next step.
    for (const status of [403, 429, 500, 502, 504]) {
      expect(whopCheckoutOutcome(status, { error: { code: 'internal_error', message: 'The billing provider could not start the checkout. Try again in a moment.' } }, 'pro'), String(status)).toEqual({ type: 'message', message: WHOP_CHECKOUT_FAILED });
    }
  });

  it('asks the server, never Whop, with the item as same-origin JSON, and never rejects', async () => {
    const { startWhopCheckout, WHOP_CHECKOUT_FAILED } = await load<Checkout>('checkout.js');
    const calls: Array<[string, RequestInit]> = [];
    const answer = (status: number, body: unknown) => async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      return { status, json: async () => body };
    };
    expect(await startWhopCheckout('pro', answer(200, { url: PURCHASE_URL, item: 'pro' }))).toEqual({ type: 'navigate', url: PURCHASE_URL });
    expect(calls).toEqual([['/api/billing/checkout', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: '{"item":"pro"}' }]]);
    expect(await startWhopCheckout('topup', async () => Promise.reject(new TypeError('Failed to fetch')))).toEqual({ type: 'message', message: WHOP_CHECKOUT_FAILED });
    expect(await startWhopCheckout('topup', async () => ({ status: 502, json: async () => Promise.reject(new SyntaxError('not JSON')) }))).toEqual({ type: 'message', message: WHOP_CHECKOUT_FAILED });
    expect(await startWhopCheckout('starter', answer(503, null))).toEqual({ type: 'closed' });
  });

  it('reads Whop\'s status on the return page case-insensitively, and anything unknown as "pending"', async () => {
    const { whopReturnStatus, whopCheckoutReturn } = await load<Checkout>('checkout.js');
    for (const value of ['succeeded', 'success', 'paid', 'completed', 'SUCCESS', ' Succeeded ']) expect(whopReturnStatus(value), value).toBe('success');
    for (const value of ['failed', 'error', 'declined', 'FAILED']) expect(whopReturnStatus(value), value).toBe('failed');
    for (const value of ['canceled', 'cancelled', 'Cancelled']) expect(whopReturnStatus(value), value).toBe('canceled');
    for (const value of [null, undefined, '', 'pending', 'requires_action', 'refunded', 'succeeded,failed']) expect(whopReturnStatus(value), String(value)).toBe('pending');

    expect(whopCheckoutReturn('?checkout=whop&item=pro&status=succeeded&payment=pay_1')).toEqual({ status: 'success', item: 'pro' });
    expect(whopCheckoutReturn('?checkout=whop&item=topup')).toEqual({ status: 'pending', item: 'topup' });
    expect(whopCheckoutReturn('?checkout=whop&item=enterprise&status=canceled')).toEqual({ status: 'canceled', item: null });
    expect(whopCheckoutReturn('?checkout=whop&status=failed')).toEqual({ status: 'failed', item: null });
    // Paddle's own return and other pages are not Whop's.
    expect(whopCheckoutReturn('?checkout=success')).toBeNull();
    expect(whopCheckoutReturn('')).toBeNull();
  });
});

describe('dashboard/helpers.js with Whop', () => {
  it('billingActions: every purchase is a checkout, Starter upgrades by buying Pro, and nothing changes a plan in place', async () => {
    const { billingActions } = await load<Helpers>('dashboard/helpers.js');
    expect(billingActions(member('free', null), whopConfig)).toEqual([
      { type: 'checkout', item: 'starter' },
      { type: 'checkout', item: 'pro' },
      { type: 'checkout', item: 'topup' },
    ]);
    // A Free account that bought a top-up has a Whop customer: the portal leads to its orders.
    expect(billingActions(member('free', 'whop'), whopConfig)).toEqual([
      { type: 'checkout', item: 'starter' },
      { type: 'checkout', item: 'pro' },
      { type: 'checkout', item: 'topup' },
      { type: 'portal' },
    ]);
    expect(billingActions(member('starter', 'whop'), whopConfig)).toEqual([{ type: 'checkout', item: 'topup' }, { type: 'checkout', item: 'pro', replaces: 'starter' }, { type: 'portal' }]);
    expect(billingActions(member('pro', 'whop'), whopConfig)).toEqual([{ type: 'checkout', item: 'topup' }, { type: 'portal' }]);
    // A membership whose billing customer is held by another account (has_billing false) still gets its portal.
    expect(billingActions(member('pro', 'whop', { has_billing: false }), whopConfig)).toEqual([{ type: 'checkout', item: 'topup' }, { type: 'portal' }]);
    // A Paddle subscription kept from before the switch: its own portal, no Whop upgrade next to it.
    expect(billingActions(member('starter', 'paddle'), whopConfig)).toEqual([{ type: 'checkout', item: 'topup' }, { type: 'portal' }]);
    for (const user of [member('free', null), member('starter', 'whop'), member('pro', 'whop'), member('starter', 'paddle'), member('pro', 'paddle')]) {
      expect(billingActions(user, whopConfig).some((action) => action.type === 'change-plan'), user.plan).toBe(false);
      // Closed (no `whop` block, no `paddle` block): nothing to buy, as with Paddle; an account with billing on
      // Whop (or a Paddle subscription from before the switch) still gets to it, to cancel or change a card.
      expect(billingActions(user, closedConfig), user.plan).toEqual(user.has_billing ? [{ type: 'portal' }] : []);
    }
    // Checkout closed while switching back to Paddle (GO-LIVE-WHOP.md, stage A): a Whop member keeps the portal.
    expect(billingActions(member('pro', 'whop', { has_billing: false }), closedConfig)).toEqual([{ type: 'portal' }]);
    expect(billingActions(member('free', null), closedConfig)).toEqual([]);
    expect(billingActions(member('pro', 'whop'), { ...closedConfig, billing: { provider: 'paddle', checkout_open: false } })).toEqual([]);
    // Paddle's rules are unchanged where there is no `whop` block (tests/node/dashboard.test.ts has the rest).
    expect(billingActions(member('starter', 'paddle'), paddleConfig)).toEqual([{ type: 'checkout', item: 'topup' }, { type: 'change-plan', plan: 'pro' }, { type: 'portal' }]);
  });

  it('labels the portal "Manage subscription" for a Whop membership, and keeps "Manage billing" otherwise', async () => {
    const { portalLabel, moreImagesHint, billingActions } = await load<Helpers>('dashboard/helpers.js');
    expect(portalLabel(member('starter', 'whop'))).toBe('Manage subscription');
    expect(portalLabel(member('pro', 'whop'))).toBe('Manage subscription');
    expect(portalLabel(member('free', 'whop'))).toBe('Manage billing');
    expect(portalLabel(member('starter', 'paddle'))).toBe('Manage billing');
    expect(moreImagesHint(billingActions(member('free', null), whopConfig))).toBe(' Upgrade or buy a top-up below to keep them coming.');
    expect(moreImagesHint(billingActions(member('starter', 'whop'), whopConfig))).toBe(' Upgrade or buy a top-up below to keep them coming.');
    expect(moreImagesHint(billingActions(member('pro', 'whop'), whopConfig))).toBe(' A top-up below adds more.');
  });

  it('says how Pro moves to Starter, what buying Pro over Starter means, and who processes the payment', async () => {
    const { whopBillingHint, whopUpgradeNotice, WHOP_PAYMENTS_HINT } = await load<Helpers>('dashboard/helpers.js');
    expect(whopBillingHint(member('pro', 'whop'))).toBe('To move to Starter, cancel Pro under Manage subscription; after it ends, choose Starter here.');
    for (const user of [member('free', null), member('starter', 'whop'), member('pro', 'paddle')]) expect(whopBillingHint(user), user.plan).toBeNull();
    // Says what we do and what happens if it does not hold, never the outcome as done (the cancel can fail, and
    // is then retried daily, src/billing/whop.ts runWhopPendingCancels).
    expect(whopUpgradeNotice(whopConfig)).toBe(UPGRADE_NOTICE);
    expect(PLANS.pro.priceUsd).toBe(29);
    expect(WHOP_PAYMENTS_HINT).toBe('Payments are processed by Whop. Any sales tax or VAT Whop calculates for your location is added at checkout.');
  });

  it('waits on the return page for what the checkout bought: the snapshot when it matches, else the item itself', async () => {
    const { whopReturnBaseline, whopCheckoutSettled, whopCheckoutReturn } = await load<Helpers>('dashboard/helpers.js');
    const me = (plan: string, topups = 0) => ({ user: { plan }, usage: { topup_remaining: topups } });
    const snapshot = { item: 'pro', plan: 'starter', topup_remaining: 0 };
    expect(whopReturnBaseline(snapshot, 'pro', me('starter'))).toBe(snapshot);
    expect(whopReturnBaseline(snapshot, null, me('starter'))).toBe(snapshot);
    // A snapshot of another checkout (or none) is not used: the page waits for the item Whop sent back.
    expect(whopReturnBaseline(snapshot, 'topup', me('starter', 250))).toEqual({ item: 'topup', plan: null, topup_remaining: 250 });
    expect(whopReturnBaseline(null, 'starter', me('free'))).toEqual({ item: 'starter', plan: null, topup_remaining: 0 });
    expect(whopReturnBaseline(null, null, me('free'))).toEqual({ item: 'starter', plan: null, topup_remaining: 0 });

    expect(whopCheckoutSettled(snapshot, me('starter'))).toBe(false);
    expect(whopCheckoutSettled(snapshot, me('pro'))).toBe(true);
    expect(whopCheckoutSettled({ item: 'pro', plan: null, topup_remaining: 0 }, me('starter'))).toBe(false);
    expect(whopCheckoutSettled({ item: 'pro', plan: null, topup_remaining: 0 }, me('pro'))).toBe(true);
    expect(whopCheckoutSettled({ item: 'topup', plan: null, topup_remaining: 250 }, me('free', 250))).toBe(false);
    expect(whopCheckoutSettled({ item: 'topup', plan: null, topup_remaining: 250 }, me('free', 1250))).toBe(true);
    expect(whopCheckoutReturn('?checkout=whop&item=pro&status=success')).toEqual({ status: 'success', item: 'pro' });
  });

  it('without a snapshot, counts a top-up the webhook credited before the page opened as the one it waits for', async () => {
    const { whopReturnBaseline, whopCheckoutSettled } = await load<Helpers>('dashboard/helpers.js');
    const now = Date.parse('2026-11-29T12:00:00Z');
    const days = TOPUP.validDays;
    const boughtAt = (ms: number) => ({ id: `tu_${ms}`, images: 1000, remaining: 1000, expires_at: new Date(ms + days * 86_400_000).toISOString() });
    const meWith = (topups: Array<ReturnType<typeof boughtAt>>) => ({ user: { plan: 'free' }, usage: { topup_remaining: topups.reduce((sum, topup) => sum + topup.remaining, 0) }, topups });

    // The webhook won the race: the page opens with the new 1,000 images already there.
    const raced = meWith([boughtAt(now - 20_000)]);
    const before = whopReturnBaseline(null, 'topup', raced, { validDays: days, now });
    expect(before).toEqual({ item: 'topup', plan: null, topup_remaining: 0 });
    expect(whopCheckoutSettled(before, raced)).toBe(true);
    // Only top-ups of the last few minutes count: an old balance is not reported as a new arrival.
    const old = meWith([boughtAt(now - 3 * 86_400_000)]);
    const waiting = whopReturnBaseline(null, 'topup', old, { validDays: days, now });
    expect(waiting).toEqual({ item: 'topup', plan: null, topup_remaining: 1000 });
    expect(whopCheckoutSettled(waiting, old)).toBe(false);
    expect(whopCheckoutSettled(waiting, meWith([boughtAt(now - 3 * 86_400_000), boughtAt(now)]))).toBe(true);
    // A plan, a snapshot, or no top-up validity known: unchanged.
    expect(whopReturnBaseline(null, 'starter', raced, { validDays: days, now })).toEqual({ item: 'starter', plan: null, topup_remaining: 1000 });
    expect(whopReturnBaseline(null, 'topup', raced, { now })).toEqual({ item: 'topup', plan: null, topup_remaining: 1000 });
    const snapshot = { item: 'topup', plan: 'free', topup_remaining: 0 };
    expect(whopReturnBaseline(snapshot, 'topup', raced, { validDays: days, now })).toBe(snapshot);
  });
});

/* ------------------------------------------------------------------ */
/* The pages, run against fake DOMs                                     */
/* ------------------------------------------------------------------ */

type Listener = (event: { currentTarget: FakeNode; target: FakeNode; preventDefault(): void }) => unknown;

/** Just enough of a DOM element for dashboard/dom.js and the page scripts. */
class FakeNode {
  readonly tagName: string;
  className = '';
  hidden = false;
  disabled = false;
  returnValue = '';
  readonly attributes = new Map<string, string>();
  readonly dataset: Record<string, string> = {};
  children: Array<FakeNode | string> = [];
  parent: FakeNode | null = null;
  readonly listeners = new Map<string, Listener[]>();
  constructor(tag: string) {
    this.tagName = tag.toUpperCase();
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, String(value));
    if (name.startsWith('data-')) this.dataset[name.slice(5).replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase())] = String(value);
  }
  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }
  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  append(...nodes: Array<FakeNode | string>): void {
    for (const node of nodes) {
      if (node instanceof FakeNode) node.parent = this;
      this.children.push(node instanceof FakeNode ? node : String(node));
    }
  }
  replaceChildren(...nodes: Array<FakeNode | string>): void {
    this.children = [];
    this.append(...nodes);
  }
  remove(): void {
    if (this.parent) this.parent.children = this.parent.children.filter((child) => child !== this);
  }
  scrollIntoView(): void {}
  showModal(): void {}
  closest(): FakeNode | null {
    return null;
  }
  get textContent(): string {
    return this.children.map((child) => (typeof child === 'string' ? child : child.textContent)).join('');
  }
  set textContent(value: string) {
    this.children = [String(value)];
  }
  /** Every element below this one, depth first. */
  all(): FakeNode[] {
    return this.children.flatMap((child) => (child instanceof FakeNode ? [child, ...child.all()] : []));
  }
  fire(type: string): unknown[] {
    return (this.listeners.get(type) ?? []).map((listener) => listener({ currentTarget: this, target: this, preventDefault() {} }));
  }
}

const jsonResponse = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body, blob: async () => null, headers: { get: () => null } });

/** A fake browser: document, location, sessionStorage and fetch, answering each request from `routes`. */
function fakeBrowser(
  routes: Record<string, (init?: RequestInit) => unknown>,
  search = '',
  { pathname = '/pricing', ids = ['#checkout-notice', '#coming-soon'] }: { pathname?: string; ids?: readonly string[] } = {},
) {
  const body = new FakeNode('body');
  const nodes: Record<string, FakeNode> = Object.fromEntries(ids.map((id) => [id, new FakeNode('p')]));
  for (const node of Object.values(nodes)) node.hidden = true;
  const buttons = ['starter', 'pro', 'topup'].map((item) => {
    const button = new FakeNode('a');
    button.setAttribute('data-checkout', item);
    button.textContent = `Choose ${item}`;
    return button;
  });
  const document = {
    body,
    createElement: (tag: string) => new FakeNode(tag),
    querySelector: (selector: string) => nodes[selector] ?? null,
    querySelectorAll: (selector: string) => (selector === '[data-checkout]' ? buttons.filter((button) => button.hasAttribute('data-checkout')) : []),
    addEventListener: (type: string, listener: Listener) => body.addEventListener(type, listener),
  };
  // A click on a checkout button, as the document's listener sees it (event.target.closest finds the button).
  for (const button of buttons) button.closest = () => (button.hasAttribute('data-checkout') ? button : null);
  const click = (item: string): unknown[] => {
    const button = buttons.find((entry) => entry.dataset.checkout === item)!;
    return (body.listeners.get('click') ?? []).map((listener) => listener({ currentTarget: body, target: button, preventDefault() {} }));
  };
  const assign = vi.fn();
  const store = new Map<string, string>();
  const sessionStorage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value), removeItem: (key: string) => void store.delete(key) };
  const requests: Array<[string, RequestInit | undefined]> = [];
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    requests.push([url, init]);
    const route = routes[`${init?.method ?? 'GET'} ${url}`];
    if (!route) throw new Error(`unexpected request ${init?.method ?? 'GET'} ${url}`);
    return route(init);
  });
  vi.stubGlobal('document', document);
  const location = { search, origin: 'https://linktocard.test', pathname, hash: '', assign };
  const replaceState = vi.fn((_state: unknown, _title: string, url: string) => {
    const next = new URL(url, location.origin);
    Object.assign(location, { pathname: next.pathname, search: next.search, hash: next.hash });
  });
  vi.stubGlobal('location', location);
  vi.stubGlobal('history', { replaceState });
  vi.stubGlobal('sessionStorage', sessionStorage);
  vi.stubGlobal('fetch', fetch);
  return { body, nodes, buttons, assign, store, requests, replaceState, location, click };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.resetModules();
});

const meOf = (user: ReturnType<typeof member>, topups = 0) => ({ user, usage: { used: 0, limit: 100, remaining: 100, total_remaining: 100, topup_remaining: topups, period_start: '2026-11-01T00:00:00.000Z', period_end: '2026-12-01T00:00:00.000Z', watermark: user.plan === 'free' }, topups: [] as Array<{ id: string; images: number; remaining: number; expires_at: string }> });

describe('pricing.js on a Whop deployment', () => {
  /** Imports a fresh pricing.js into the fake page, which runs its init(), and waits until `done` holds. */
  async function runPricing(done: () => boolean): Promise<void> {
    await import(pathToFileURL(join(JS_DIR, 'pricing.js')).href);
    await vi.waitFor(() => expect(done()).toBe(true));
  }

  it('starts the checkout sign-in sent the visitor back for: snapshot, POST /api/billing/checkout, then whop.com', async () => {
    const free = member('free', null);
    const page = fakeBrowser(
      {
        'GET /api/config': () => jsonResponse(200, whopConfig),
        'GET /api/me': () => jsonResponse(200, meOf(free, 0)),
        'POST /api/billing/checkout': () => jsonResponse(200, { url: PURCHASE_URL, item: 'pro' }),
      },
      '?checkout=pro',
    );
    await runPricing(() => page.assign.mock.calls.length > 0);
    expect(page.assign.mock.calls).toEqual([[PURCHASE_URL]]);
    expect(JSON.parse(page.store.get('ltc:checkout') ?? 'null')).toEqual({ item: 'pro', plan: 'free', topup_remaining: 0 });
    expect(page.requests.find(([url]) => url === '/api/billing/checkout')?.[1]).toMatchObject({ method: 'POST', body: '{"item":"pro"}' });
    // The buttons stay buttons: no "Coming soon" while Whop's checkout is open.
    expect(page.buttons.every((button) => button.hasAttribute('data-checkout'))).toBe(true);
    expect(page.nodes['#coming-soon']!.hidden).toBe(true);
  });

  it('drops ?checkout= before it starts, so Back from whop.com lands on a /pricing that starts nothing', async () => {
    const free = member('free', null);
    const searchAtCheckout: string[] = [];
    let current: { location: { search: string } } | null = null;
    const routes = {
      'GET /api/config': () => jsonResponse(200, whopConfig),
      'GET /api/me': () => jsonResponse(200, meOf(free, 0)),
      'POST /api/billing/checkout': () => {
        searchAtCheckout.push(current?.location.search ?? 'unknown');
        return jsonResponse(200, { url: PURCHASE_URL, item: 'pro' });
      },
    };
    const first = fakeBrowser(routes, '?checkout=pro');
    current = first;
    await runPricing(() => first.assign.mock.calls.length > 0);
    expect(first.replaceState.mock.calls).toEqual([[null, '', '/pricing']]);
    // The address was clean before the checkout was asked for, and the checkout was the one asked for.
    expect(searchAtCheckout).toEqual(['']);
    expect(first.requests.find(([url]) => url === '/api/billing/checkout')?.[1]).toMatchObject({ body: '{"item":"pro"}' });
    expect(first.assign.mock.calls).toEqual([[PURCHASE_URL]]);
    vi.unstubAllGlobals();
    vi.resetModules();

    // Back from Whop, the page loads again with what replaceState left: no new checkout, no navigation.
    const back = fakeBrowser(routes, first.location.search);
    await runPricing(() => back.requests.length > 0);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(back.requests.map(([url]) => url)).toEqual(['/api/config']);
    expect(back.assign).not.toHaveBeenCalled();
    expect(back.replaceState).not.toHaveBeenCalled();
  });

  it('the home page: a pricing card button starts the checkout there too (its notice is on the page)', async () => {
    const homeIds = [...page(staging, 'index.html').matchAll(/\bid="([^"]+)"/g)].map((match) => `#${match[1]}`);
    const free = member('free', null);
    const home = fakeBrowser(
      {
        'GET /api/config': () => jsonResponse(200, whopConfig),
        'GET /api/me': () => jsonResponse(200, meOf(free, 0)),
        'POST /api/billing/checkout': () => jsonResponse(200, { url: PURCHASE_URL, item: 'starter' }),
      },
      '',
      { pathname: '/', ids: homeIds },
    );
    await runPricing(() => home.requests.length > 0);
    await Promise.all(home.click('starter'));
    await vi.waitFor(() => expect(home.assign.mock.calls).toEqual([[PURCHASE_URL]]));
    expect(home.requests.find(([url]) => url === '/api/billing/checkout')?.[1]).toMatchObject({ method: 'POST', body: '{"item":"starter"}' });
    vi.unstubAllGlobals();
    vi.resetModules();

    // Signed out: the button sends the visitor to sign in, and a refusal is shown on the home page.
    const signedOut = fakeBrowser({ 'GET /api/config': () => jsonResponse(200, whopConfig), 'GET /api/me': () => jsonResponse(401, { error: { code: 'unauthorized' } }) }, '', { pathname: '/', ids: homeIds });
    await runPricing(() => signedOut.requests.length > 0);
    await Promise.all(signedOut.click('pro'));
    await vi.waitFor(() => expect(signedOut.assign.mock.calls).toEqual([['/login?next=/pricing%3Fcheckout%3Dpro']]));
    vi.unstubAllGlobals();
    vi.resetModules();

    const refused = fakeBrowser(
      {
        'GET /api/config': () => jsonResponse(200, whopConfig),
        'GET /api/me': () => jsonResponse(200, meOf(free, 0)),
        'POST /api/billing/checkout': () => jsonResponse(409, { error: { code: 'conflict', message: 'You are already on the Pro plan.' } }),
      },
      '',
      { pathname: '/', ids: homeIds },
    );
    await runPricing(() => refused.requests.length > 0);
    await Promise.all(refused.click('topup'));
    await vi.waitFor(() => expect(refused.nodes['#checkout-notice']?.hidden).toBe(false));
    expect(refused.nodes['#checkout-notice']!.textContent).toBe('You are already on the Pro plan.');
  });

  it('a double click asks for one checkout link, not two; after a refusal the button works again at once', async () => {
    const free = member('free', null);
    const twice = fakeBrowser(
      {
        'GET /api/config': () => jsonResponse(200, whopConfig),
        'GET /api/me': () => jsonResponse(200, meOf(free, 0)),
        'POST /api/billing/checkout': () => jsonResponse(200, { url: PURCHASE_URL, item: 'starter' }),
      },
      '',
    );
    await runPricing(() => twice.requests.length > 0);
    await Promise.all([...twice.click('starter'), ...twice.click('starter')]);
    await vi.waitFor(() => expect(twice.assign.mock.calls).toEqual([[PURCHASE_URL]]));
    expect(twice.requests.filter(([url]) => url === '/api/billing/checkout')).toHaveLength(1);
    vi.unstubAllGlobals();
    vi.resetModules();

    let answer = jsonResponse(409, { error: { code: 'conflict', message: 'Try again in a moment.' } });
    const retry = fakeBrowser(
      {
        'GET /api/config': () => jsonResponse(200, whopConfig),
        'GET /api/me': () => jsonResponse(200, meOf(free, 0)),
        'POST /api/billing/checkout': () => answer,
      },
      '',
    );
    await runPricing(() => retry.requests.length > 0);
    await Promise.all(retry.click('pro'));
    await vi.waitFor(() => expect(retry.nodes['#checkout-notice']?.hidden).toBe(false));
    answer = jsonResponse(200, { url: PURCHASE_URL, item: 'pro' });
    await Promise.all(retry.click('pro'));
    await vi.waitFor(() => expect(retry.assign.mock.calls).toEqual([[PURCHASE_URL]]));
    expect(retry.requests.filter(([url]) => url === '/api/billing/checkout')).toHaveLength(2);
  });

  it('shows the server\'s reason for a refusal, and the Coming soon state when checkout turns out to be closed', async () => {
    const pro = member('pro', 'whop');
    const refused = fakeBrowser(
      {
        'GET /api/config': () => jsonResponse(200, whopConfig),
        'GET /api/me': () => jsonResponse(200, meOf(member('free', null))),
        'POST /api/billing/checkout': () => jsonResponse(409, { error: { code: 'conflict', message: 'You are already on the Pro plan.' } }),
      },
      '?checkout=topup',
    );
    await runPricing(() => !refused.nodes['#checkout-notice']!.hidden);
    expect(refused.nodes['#checkout-notice']!.textContent).toBe('You are already on the Pro plan.');
    expect(refused.assign).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    vi.resetModules();

    const closed = fakeBrowser(
      {
        'GET /api/config': () => jsonResponse(200, whopConfig),
        'GET /api/me': () => jsonResponse(200, meOf(pro)),
        'POST /api/billing/checkout': () => jsonResponse(503, { error: { code: 'not_configured', message: 'Checkout is not open yet.' } }),
      },
      '?checkout=topup',
    );
    await runPricing(() => !closed.nodes['#coming-soon']!.hidden);
    expect(closed.buttons.map((button) => button.textContent)).toEqual(['Coming soon', 'Coming soon', 'Coming soon']);
    expect(closed.assign).not.toHaveBeenCalled();
  });

  it('sends a signed-out visitor to sign in first, and a paid account to its dashboard, without asking for a checkout', async () => {
    const signedOut = fakeBrowser({ 'GET /api/config': () => jsonResponse(200, whopConfig), 'GET /api/me': () => jsonResponse(401, { error: { code: 'unauthorized' } }) }, '?checkout=starter');
    await runPricing(() => signedOut.assign.mock.calls.length > 0);
    expect(signedOut.assign.mock.calls).toEqual([['/login?next=/pricing%3Fcheckout%3Dstarter']]);
    vi.unstubAllGlobals();
    vi.resetModules();

    const paid = fakeBrowser({ 'GET /api/config': () => jsonResponse(200, whopConfig), 'GET /api/me': () => jsonResponse(200, meOf(member('starter', 'whop'))) }, '?checkout=pro');
    await runPricing(() => paid.assign.mock.calls.length > 0);
    expect(paid.assign.mock.calls).toEqual([['/dashboard#billing']]);
    expect(paid.requests.some(([url]) => url === '/api/billing/checkout')).toBe(false);
  });

  it('marks the buttons "Coming soon" when the deployment has neither checkout open', async () => {
    const page = fakeBrowser({ 'GET /api/config': () => jsonResponse(200, closedConfig) }, '?checkout=pro');
    await runPricing(() => !page.nodes['#coming-soon']!.hidden);
    expect(page.buttons.map((button) => button.textContent)).toEqual(['Coming soon', 'Coming soon', 'Coming soon']);
    expect(page.requests.map(([url]) => url)).toEqual(['/api/config']);
  });
});

describe('site.js on a Whop deployment', () => {
  async function closedNotesAfter(config: unknown): Promise<boolean[]> {
    const notes = [{ hidden: true }, { hidden: true }];
    const settled: Array<Promise<unknown>> = [];
    const document = { addEventListener: () => undefined, querySelectorAll: (selector: string) => (selector === '[data-checkout-closed]' ? notes : []), querySelector: () => null };
    const fetchStub = (): Promise<unknown> => {
      const answer = Promise.resolve({ ok: true, json: () => Promise.resolve(config) });
      settled.push(answer);
      return answer;
    };
    new Function('document', 'location', 'window', 'navigator', 'fetch', read('site/public/assets/js/site.js'))(document, { pathname: '/pricing' }, {}, {}, fetchStub);
    await Promise.all(settled);
    for (let turn = 0; turn < 5; turn++) await Promise.resolve();
    return notes.map((note) => note.hidden);
  }

  it('keeps the "not on sale yet" notes hidden while Whop\'s checkout is open, and shows them when it is closed', async () => {
    expect(await closedNotesAfter(whopConfig)).toEqual([true, true]);
    expect(await closedNotesAfter(closedConfig)).toEqual([false, false]);
    expect(await closedNotesAfter(paddleConfig)).toEqual([true, true]);
  });
});

describe('dashboard/billing.js on a Whop deployment', () => {
  interface Billing {
    planCard(ctx: unknown, options: { primary: boolean }): FakeNode;
    checkoutReturnNotice(ctx: unknown): FakeNode;
  }
  const ctxOf = (me: ReturnType<typeof meOf>, extra: Record<string, unknown> = {}) => ({ me, config: whopConfig, setMe: vi.fn(), reload: vi.fn(), ...extra });
  const buttonsOf = (card: FakeNode): FakeNode[] => card.all().filter((node) => node.tagName === 'BUTTON');
  const hintsOf = (card: FakeNode): string[] => card.all().filter((node) => node.tagName === 'P' && node.className === 'hint').map((node) => node.textContent);

  it('offers Starter the top-up, Pro and "Manage subscription", with Whop\'s payments sentence', async () => {
    fakeBrowser({});
    const { planCard } = await load<Billing>('dashboard/billing.js');
    const card = planCard(ctxOf(meOf(member('starter', 'whop'))), { primary: true });
    expect(buttonsOf(card).map((node) => node.textContent)).toEqual(['Buy top-up', 'Upgrade to Pro', 'Manage subscription']);
    const hints = hintsOf(card);
    expect(hints.some((hint) => hint.includes('Payments are processed by Whop. Any sales tax or VAT Whop calculates for your location is added at checkout.'))).toBe(true);
    expect(hints.join(' ')).not.toContain('Paddle');
  });

  it('tells Pro how to move to Starter, and keeps "Manage billing" for a top-up buyer on Free', async () => {
    fakeBrowser({});
    const { planCard } = await load<Billing>('dashboard/billing.js');
    const pro = planCard(ctxOf(meOf(member('pro', 'whop'))), { primary: true });
    expect(buttonsOf(pro).map((node) => node.textContent)).toEqual(['Buy top-up', 'Manage subscription']);
    expect(hintsOf(pro)).toContain('To move to Starter, cancel Pro under Manage subscription; after it ends, choose Starter here.');
    const free = planCard(ctxOf(meOf(member('free', 'whop'))), { primary: true });
    expect(buttonsOf(free).map((node) => node.textContent)).toEqual(['Upgrade to Starter', 'Upgrade to Pro', 'Buy top-up', 'Manage billing']);
  });

  it('with Whop\'s checkout closed (no `whop` block), still names Whop and "Manage subscription", and offers nothing to start', async () => {
    // GO-LIVE-WHOP.md stage A (CHECKOUT_ENABLED "false"), or a Whop secret missing: GET /api/config says provider
    // "whop" with `whop` null. A member keeps reaching their membership on Whop; nothing may say Paddle bills them.
    fakeBrowser({});
    const { planCard } = await load<Billing>('dashboard/billing.js');
    const cards = {
      starter: planCard(ctxOf(meOf(member('starter', 'whop')), { config: closedConfig }), { primary: true }),
      pro: planCard(ctxOf(meOf(member('pro', 'whop')), { config: closedConfig }), { primary: true }),
      buyer: planCard(ctxOf(meOf(member('free', 'whop'), 300), { config: closedConfig }), { primary: true }),
    };
    expect(buttonsOf(cards.starter).map((node) => node.textContent)).toEqual(['Manage subscription']);
    expect(buttonsOf(cards.pro).map((node) => node.textContent)).toEqual(['Manage subscription']);
    expect(buttonsOf(cards.buyer).map((node) => node.textContent)).toEqual(['Manage billing']);
    for (const [name, card] of Object.entries(cards)) {
      const all = card.textContent;
      expect(hintsOf(card), name).toContain('Payments are processed by Whop. Compare plans');
      expect(all, name).not.toContain('Paddle');
      // Nothing to start while checkout is closed: no top-up offer, no tax added at a checkout, no "choose Starter here".
      expect(all, name).not.toContain('one-time payment that you start yourself');
      expect(all, name).not.toContain('added at checkout');
      expect(all, name).not.toContain('choose Starter here');
    }
    // A Free account that never bought gets the "coming soon" line, as before.
    const none = planCard(ctxOf(meOf(member('free', null)), { config: closedConfig }), { primary: true });
    expect(buttonsOf(none)).toEqual([]);
    expect(none.textContent).toContain('Paid plans and top-ups are coming soon');
    expect(none.textContent).not.toContain('Paddle');
  });

  it('starts a top-up checkout from the dashboard: snapshot, POST /api/billing/checkout, then whop.com', async () => {
    const page = fakeBrowser({ 'POST /api/billing/checkout': () => jsonResponse(200, { url: PURCHASE_URL, item: 'topup' }) });
    const { planCard } = await load<Billing>('dashboard/billing.js');
    const card = planCard(ctxOf(meOf(member('starter', 'whop'), 40)), { primary: true });
    await Promise.all(buttonsOf(card)[0]!.fire('click'));
    expect(page.assign.mock.calls).toEqual([[PURCHASE_URL]]);
    expect(JSON.parse(page.store.get('ltc:checkout') ?? 'null')).toEqual({ item: 'topup', plan: 'starter', topup_remaining: 40 });
    expect(page.requests.map(([url, init]) => `${init?.method} ${url}`)).toEqual(['POST /api/billing/checkout']);
  });

  it('asks before Starter buys Pro, and starts nothing when the member says no', async () => {
    const page = fakeBrowser({ 'POST /api/billing/checkout': () => jsonResponse(200, { url: PURCHASE_URL, item: 'pro' }) });
    const { planCard } = await load<Billing>('dashboard/billing.js');
    const card = planCard(ctxOf(meOf(member('starter', 'whop'))), { primary: true });
    const answer = async (choice: 'confirm' | 'cancel'): Promise<void> => {
      const clicked = buttonsOf(card)[1]!.fire('click');
      const dialog = page.body.all().find((node) => node.tagName === 'DIALOG');
      expect(dialog?.textContent).toContain(`Upgrade to Pro?${UPGRADE_NOTICE}`);
      dialog!.returnValue = choice;
      dialog!.fire('close');
      await Promise.all(clicked);
    };
    await answer('cancel');
    expect(page.requests).toEqual([]);
    await answer('confirm');
    expect(page.requests.map(([url, init]) => `${init?.method} ${url} ${init?.body}`)).toEqual(['POST /api/billing/checkout {"item":"pro"}']);
    expect(page.assign.mock.calls).toEqual([[PURCHASE_URL]]);
  });

  it('never asks /api/billing/change-plan on a Whop deployment', () => {
    // The only caller is the "change-plan" action, which billingActions never gives with a `whop` block.
    const billing = read('site/public/assets/js/dashboard/billing.js');
    expect(billing.match(/\/api\/billing\/change-plan/g)).toHaveLength(1);
    expect(billing).toContain("if (action.type === 'change-plan') {");
  });

  describe('the return page', () => {
    const notice = async (whopReturn: { status: string; item: string | null }, me: ReturnType<typeof meOf>, answers: Array<ReturnType<typeof meOf>>, snapshot: unknown = null) => {
      let call = 0;
      const page = fakeBrowser({ 'GET /api/me': () => jsonResponse(200, answers[Math.min(call++, answers.length - 1)]) });
      if (snapshot) page.store.set('ltc:checkout', JSON.stringify(snapshot));
      vi.useFakeTimers({ toFake: ['setTimeout'] });
      const { checkoutReturnNotice } = await load<Billing>('dashboard/billing.js');
      const ctx = ctxOf(me, { whopReturn });
      const node = checkoutReturnNotice(ctx);
      return { node, ctx, page, settle: () => vi.advanceTimersByTimeAsync(60_000) };
    };

    it('success: says what Whop reports without claiming it, waits for the webhook, then says what changed', async () => {
      const { node, ctx, page, settle } = await notice({ status: 'success', item: 'pro' }, meOf(member('starter', 'whop')), [meOf(member('starter', 'whop')), meOf(member('pro', 'whop'))], { item: 'pro', plan: 'starter', topup_remaining: 0 });
      expect(node.textContent).toBe('Whop reports the payment went through. Updating your account…');
      expect(node.className).toBe('alert alert-info');
      await settle();
      expect(ctx.setMe).toHaveBeenCalledTimes(1);
      expect((ctx.reload.mock.calls[0]?.[0] as { notice: FakeNode }).notice.textContent).toBe('You are now on the Pro plan.');
      // The snapshot was used once and is gone.
      expect(page.store.has('ltc:checkout')).toBe(false);
    });

    it('pending (no status, or one Whop does not document): checks, and ends in the reload advice when nothing arrives', async () => {
      const { node, ctx, settle } = await notice({ status: 'pending', item: 'topup' }, meOf(member('free', null), 0), [meOf(member('free', null), 0)]);
      expect(node.textContent).toBe('Checking your purchase…');
      await settle();
      expect(ctx.reload).not.toHaveBeenCalled();
      expect(node.className).toBe('alert alert-warn');
      expect(node.textContent).toBe('If you completed the payment, your account updates within a minute or two: reload this page. If nothing changes, email support@linktocard.test.');
    });

    it('no snapshot, and the top-up was credited before the page opened: says it arrived, not "reload"', async () => {
      const credited = { ...meOf(member('free', 'whop'), 1000), topups: [{ id: 'tu_1', images: 1000, remaining: 1000, expires_at: new Date(Date.now() + TOPUP.validDays * 86_400_000).toISOString() }] };
      const { ctx, node, settle } = await notice({ status: 'success', item: 'topup' }, credited, [credited]);
      await settle();
      expect(node.className).not.toBe('alert alert-warn');
      expect((ctx.reload.mock.calls[0]?.[0] as { notice: FakeNode }).notice.textContent).toBe('Your top-up arrived: 1,000 top-up images are ready.');
    });

    it('a top-up that arrives: names the images now in reserve', async () => {
      const { ctx, settle } = await notice({ status: 'success', item: 'topup' }, meOf(member('free', null), 0), [meOf(member('free', 'whop'), 1000)], { item: 'topup', plan: 'free', topup_remaining: 0 });
      await settle();
      expect((ctx.reload.mock.calls[0]?.[0] as { notice: FakeNode }).notice.textContent).toBe('Your top-up arrived: 1,000 top-up images are ready.');
    });

    it('failed and canceled: say that nothing was charged, at once, and ask nothing', async () => {
      const failed = await notice({ status: 'failed', item: 'pro' }, meOf(member('starter', 'whop')), [], { item: 'pro', plan: 'starter', topup_remaining: 0 });
      expect(failed.node.textContent).toBe("The payment didn't go through, and you weren't charged. You can try again from the pricing page.");
      expect(failed.node.all().find((node) => node.tagName === 'A')?.getAttribute('href')).toBe('/pricing');
      expect(failed.page.requests).toEqual([]);
      expect(failed.page.store.has('ltc:checkout')).toBe(false);
      vi.unstubAllGlobals();
      vi.useRealTimers();
      vi.resetModules();
      const canceled = await notice({ status: 'canceled', item: 'starter' }, meOf(member('free', null)), []);
      expect(canceled.node.textContent).toBe("Checkout was canceled. You weren't charged.");
      expect(canceled.page.requests).toEqual([]);
    });

    it('keeps Paddle\'s return notice for /dashboard?checkout=success', async () => {
      const { node } = await notice(null as unknown as { status: string; item: string | null }, meOf(member('free', null)), [meOf(member('starter', 'paddle'))]);
      expect(node.textContent).toBe('Thanks! Paddle confirmed the checkout. Updating your account…');
    });
  });

  it('dashboard.js reads Whop\'s return from the address and drops the query, as it does for Paddle', () => {
    const dashboard = read('site/public/assets/js/dashboard.js');
    expect(dashboard).toContain('const whopReturn = whopCheckoutReturn(location.search);\n  if (whopReturn) checkoutReturn = true;');
    expect(dashboard).toContain("if (checkoutReturn) history.replaceState(null, '', `${location.pathname}#overview`);");
    expect(dashboard.indexOf('if (whopReturn) checkoutReturn = true;')).toBeLessThan(dashboard.indexOf('if (checkoutReturn) history.replaceState'));
    expect(dashboard).toMatch(/const ctx = \{\n {4}me,\n {4}config,\n {4}\/\/ feature:whop\n[^\n]*\n {4}whopReturn,\n {4}\/\/ \/feature:whop\n/);
  });
});
