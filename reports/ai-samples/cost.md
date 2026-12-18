# AI tools on staging: measured cost per output

Run window: 2026-11-28T13:09:00Z to 2026-11-28T13:17:00Z (UTC), Worker version a127914b. Price: $0.011 per 1,000 neurons.
Source of every model count and neuron figure: Cloudflare GraphQL `aiInferenceAdaptiveGroups` for the account, queried three times (13:19:48, 13:20:40 and 13:23:34 UTC) with identical totals.

## What Cloudflare billed in the run

| Model | Calls | Neurons | $ | Neurons per call |
|---|---:|---:|---:|---:|
| flux-2-klein-4b | 23 | 2396.6 | 0.0264 | 104.2 (every call, all three sizes) |
| mistral-small-3.1-24b (check) | 23 | 842.4 | 0.0093 | 36.6 average; by size below |
| Total | 46 | 3239.0 | 0.0356 | |

The check is billed by tokens: 31,876 neurons per million input tokens and 50,488 per million output tokens (fitted to the per-minute rows, largest error 0.000 neurons).
Input tokens per checked image: cover 1216x640: 1116, header 1216x400: 756, qr 1024x1024: 1487; about 48 output tokens each.

| Check of a | Neurons | $ |
|---|---:|---:|
| cover 1216x640 background | 38.00 | 0.000418 |
| header 1216x400 background | 26.52 | 0.000292 |
| qr 1024x1024 background | 49.82 | 0.000548 |

## Cost per output

A generation is 1 klein call plus 1 Mistral check. One retry (the check refused the first image) doubles it. Two refusals end in 422 unclean_output: the user pays nothing and we pay for both.

| Output | Clean (1 generation) | With one retry | Wasted on a 422 unclean_output |
|---|---:|---:|---:|
| cover 1200x630 (Tool 1) | 142.2 n = $0.00156 | 284.4 n = $0.00313 | 284.4 n = $0.00313 |
| bulk header 1200x400 / signed cover (Tool 2) | 130.7 n = $0.00144 | 261.4 n = $0.00288 | 261.4 n = $0.00288 |
| QR 2048x2048 or 600x600 preview (Tool 3) | 154.0 n = $0.00169 | 308.0 n = $0.00339 | 308.0 n = $0.00339 |

A final cover made from a free preview reuses the preview's background: 0 model calls for the final (the preview already cost one generation, unpaid).

## This run, per tool (attributed from requests, tail logs and D1 meta.attempts)

| Tool | Klein calls | Checks | Credits charged | Retries / refused generations | Neurons | $ | $ per credit charged |
|---|---:|---:|---:|---|---:|---:|---:|
| tool1_covers | 6 | 6 | 6 | 5 finals + 1 free preview; the cover from the preview reused its background (0 model calls) | 853.2 | 0.00939 | 0.00156 |
| tool2_bulk_and_signed | 10 | 10 | 6 | 5 bulk headers (no retry) + signed cover: first title 2 requests x 2 generations all refused (document_or_form), second title 1 generation | 1307.2 | 0.01438 | 0.00240 |
| tool3_qr | 7 | 7 | 5 | 5 paid (qr-5 needed a second generation: document_or_form) + 1 free preview; 3 refused URLs made no model call | 1078.2 | 0.01186 | 0.00237 |

Generations refused by the check: 5 of 23 (all `document_or_form`): 1 in qr-5 (tiles motif, passed on the retry), 4 in the signed cover whose title "Field Notes: ..." made motif auto pick paper-stack (stem "note"). 18 of 23 passed first time. No 3030 refusal, no timeout, no 5xx.

## Margin at 1 credit (model cost only)

| Output | Credit price | Margin, clean | Margin, one retry |
|---|---|---:|---:|
| cover 1200x630 (Tool 1) | top-up ($0.008/credit) | $0.00644 (80%) | $0.00487 (61%) |
| cover 1200x630 (Tool 1) | Starter ($9 for 2,000 = $0.0045) | $0.00294 (65%) | $0.00137 (30%) |
| cover 1200x630 (Tool 1) | Pro ($29 for 10,000 = $0.0029) | $0.00134 (46%) | -$0.00023 (-8%) |
| bulk header 1200x400 / signed cover (Tool 2) | top-up ($0.008/credit) | $0.00656 (82%) | $0.00512 (64%) |
| bulk header 1200x400 / signed cover (Tool 2) | Starter ($9 for 2,000 = $0.0045) | $0.00306 (68%) | $0.00162 (36%) |
| bulk header 1200x400 / signed cover (Tool 2) | Pro ($29 for 10,000 = $0.0029) | $0.00146 (50%) | $0.00002 (1%) |
| QR 2048x2048 or 600x600 preview (Tool 3) | top-up ($0.008/credit) | $0.00631 (79%) | $0.00461 (58%) |
| QR 2048x2048 or 600x600 preview (Tool 3) | Starter ($9 for 2,000 = $0.0045) | $0.00281 (62%) | $0.00111 (25%) |
| QR 2048x2048 or 600x600 preview (Tool 3) | Pro ($29 for 10,000 = $0.0029) | $0.00121 (42%) | -$0.00049 (-17%) |

Observed in this run, per credit actually charged (free previews and refused generations included in the cost):

| Tool | top-up | Starter | Pro |
|---|---:|---:|---:|
| tool1_covers | $0.00644 (80%) | $0.00294 (65%) | $0.00134 (46%) |
| tool2_bulk_and_signed | $0.00560 (70%) | $0.00210 (47%) | $0.00050 (17%) |
| tool3_qr | $0.00563 (70%) | $0.00213 (47%) | $0.00053 (18%) |

Not included: Workers requests and CPU, R2, D1, Queues, email and Paddle fees.

## Workers AI free allocation (10,000 neurons a day, per account)

This run used 3239 neurons, 32% of one day's allocation. Clean outputs that fit in one free day: cover 1200x630 (Tool 1): 70; bulk header 1200x400 / signed cover (Tool 2): 76; QR 2048x2048 or 600x600 preview (Tool 3): 65. The allocation is shared by everything on the Cloudflare account (staging and production included).

## The budget estimate in the code versus the bill

| Background | Estimate stored in D1 (meta.estimated_neurons) | Measured |
|---|---:|---:|
| cover background (AI.models + AI.outputCheck.estimatedNeurons) | 204.2 | 142.2 |
| header background | 204.2 | 130.7 |
| qr background 1024x1024 | 308.4 | 154.0 |

The estimate is conservative: it counts a 1024x1024 QR background as 2 started megapixels (208.4) but Cloudflare billed 104.2, and it counts each check as 100 neurons against 26-50 measured. So the daily budgets stop generation early: AI_DAILY_NEURON_BUDGET 200,000 (meant as about $2.20) is reached after roughly 100,000-140,000 billed neurons (about $1.10-$1.54) with this mix.

## Workers CPU time (limit cpu_ms = 10,000)

Per invocation, from `wrangler tail` (cpuTime):

| Request | CPU ms |
|---|---|
| POST /v1/ai/covers (new background, 1200x630) | 1287, 1754, 1483, 879, 703 |
| POST /v1/ai/covers (reused preview background) | 713 |
| POST /api/tools/ai/cover-preview (600x315) | 312 |
| queue consumer: 1 invocation, 5 bulk headers 1200x400 (max_batch_size 5) | 3900 |
| GET signed cover (first view, generated) | 1336 |
| GET signed cover (second view, from R2) | 11 |
| GET signed cover (422 unclean_output, 2 generations) | 100, 55 |
| POST /v1/ai/qr (paid 2048x2048 + SVG) | 2972, 3398, 3173, 2572, 3297 |
| POST /api/tools/ai/qr-preview (600x600) | 1464 |
| POST /v1/ai/qr refused URL (422 url_refused) | 6, 3, 2 |

Highest per-minute max in GraphQL `workersInvocationsAdaptive` (scriptName linktocard-staging): 3900 ms (the queue invocation); highest for a paid QR: 3398 ms, 34% of the limit. All QR codes verified on the first composition step (attempt 1, step palette), so the larger-QR and black-on-white fallbacks, which redraw the 2048 px image, were not exercised; their CPU is not measured.
The queue consumer handles up to 5 messages per invocation one after another (max_batch_size 5): 5 headers took 3,900 ms. Single 1200x630 covers took 703-1,754 ms; five 1200x630 bulk covers at the high end would take about 8,800 ms in one invocation (an extrapolation, not measured).
