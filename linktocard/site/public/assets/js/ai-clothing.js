// The Roblox clothing maker (site feature "ai"; round 2 of 2026-12-10): /tools/roblox-clothing-maker, a shirt or pants
// template with an original AI pattern. <main data-ai-tool="clothing"> starts it.
//
// Signed in, the form sends POST /api/ai/clothing (src/ai/service.ts createClothingImage), the game images' paid path:
// the clothing type is the request's tool in the live hold (shirt, pants), and a design costs one image's credits (GET
// /api/config ai.credits_per_image). There is no free preview, no logo and no title on the image: the theme's words only
// choose patterns on the server. Signed out, the button leads to the sign-in and back here.
//
// The page runs on the game pages' machinery (ai-game.js, itself the cover page's from ai-tools.js), in the same order:
// one lock over the paid button (pageLock), the record of a paid request in this history entry (pendingPaid) with the
// lookup of its design when its answer was lost or the page was opened again (findMadeImage by request_ref, to the time
// the request can no longer be running), a running request of the account taken over when the page opens (GET /api/me
// ai_running) or when the server refuses a tap for it (409 request_in_progress), a repeat answered with the design the
// reference already paid for ("replayed"), the image frame with the display copy (preview_url) and the PNG behind
// "Open the PNG", and no sentence that states the balance while a paid request may be charged (balanceKnown). Its
// sentences are the game pages' (ai-game.js), with the type's noun: "shirt template" or "pants template", a noun that
// reads in every one of them. Text from the visitor and the server is only ever set as a value, an attribute or
// textContent.
import {
  API,
  aiCreditsLeft,
  clothingRequest,
  el,
  findMadeImage,
  formValues,
  imageFrame,
  isProblem,
  LOOK_TIMEOUT_MS,
  loadAccount,
  loadAiConfig,
  loadMe,
  newRequestRef,
  notReached,
  outcomeUnknown,
  pageLock,
  paidRequest,
  paletteControl,
  pendingPaid,
  problemOf,
  readAccount,
  refusedForRunning,
  showProblem,
  signInHref,
  stillRunningUntil,
  switchedOff,
} from './ai-tools.js';
import {
  chargeNote,
  earlierFoundNote,
  foundNote,
  LOOKING_LABEL,
  lookingNote,
  lostProblem,
  MAKING_LABEL,
  readyStatus,
  severalProblem,
  submitLabel,
  withoutStyleAdvice,
} from './ai-game.js';

export const PAGE = '/tools/roblox-clothing-maker';
/** The noun of each type: the request's tool in the live hold (src/ai/runs.ts) is the key, the word its sentences use the value. */
export const NOUNS = { shirt: 'shirt template', pants: 'pants template' };

/**
 * The line over a made design: its size and how long it is kept, after `found` when it was found in the account (the
 * game pages' finalLine). On the Free plan the mark is on the back of the torso (src/ai/compose.ts composeClothing),
 * not in a corner of the image, so the line says where it is.
 */
export function finalLine(image, found, freePlan) {
  return `${found ? `${found} ` : ''}${image.width} × ${image.height} PNG. It is kept until you delete it in the dashboard.${freePlan ? ' On the Free plan it carries the plan’s mark on the back of the torso.' : ''}`;
}

export async function start(main) {
  const $ = (id) => document.getElementById(id);
  const form = $('ai-form');
  const submit = $('ai-submit');
  const note = $('ai-charge-note');
  const errorBox = $('ai-error');
  const status = $('ai-status');
  const result = $('ai-result');
  const resultTitle = $('ai-result-title');
  const frame = imageFrame($('ai-image'), $('ai-image-status'), { status });
  const lock = pageLock([submit]);
  const max = Number(form.dataset.maxPalette) || 3;
  paletteControl($('ai-palette'), max);
  form.addEventListener('submit', (event) => event.preventDefault());
  // Printed disabled (the form's only text field: Safari 15 sends such a form on Enter, R1-PAGE-1, as on the game pages).
  form.elements.theme.disabled = false;
  const types = Object.keys(NOUNS);
  // The record of a paid request of this page in this history entry, carried from now on (as ai-cover.js does first).
  const recorded = () => types.map((type) => pendingPaid.get(type)).find(Boolean) ?? null;
  recorded();

  const [config, first] = await Promise.all([loadAiConfig(), readAccount()]);
  if (config.problem) return notReached(form, errorBox, config.problem);
  const ai = config.ai;
  if (!ai) return switchedOff(form);
  main.dataset.aiReady = 'true';
  /** What a design costs: GET /api/config ai.credits_per_image, else the number the page was built with. */
  const cost = (() => {
    const count = Number(ai.credits_per_image ?? form.dataset.credits);
    return Number.isInteger(count) && count > 0 ? count : 1;
  })();
  const chosen = () => (formValues(form).clothing === 'pants' ? 'pants' : 'shirt');
  /** Signed in not known (ai-cover.js accountUnknown, P2): GET /api/me did not answer, and this entry holds a record. */
  let accountUnknown = Boolean(first.failed) && recorded() !== null;
  let account = first.failed && !accountUnknown ? (await loadAccount(first)).me : first.me;
  const signedIn = () => Boolean(account) || accountUnknown;

  let made = null; // { count, noun } of the design made on this page: the button then makes "another"
  let shown = null; // the noun of the design on screen
  let foundImage = null; // the design on screen while its line says it was found in the account
  let balanceKnown = !accountUnknown;
  let accountTurn = 0;
  let accountRead = null;

  /** The balance and the way to more credits, after a note, when the account cannot pay for a design. */
  function shortOfCredits(line) {
    if (!balanceKnown) return;
    const left = aiCreditsLeft(account, ai);
    if (left >= cost) return;
    line.append(` You have ${left.toLocaleString('en-US')} ${left === 1 ? 'credit' : 'credits'} for AI images.`);
    if (account.user.plan === 'free' && ai.free_plan_allowance !== true) line.append(' On the Free plan, top-up images pay for them; the monthly images do not.');
    line.append(' ', el('a', { href: '/pricing' }, 'See top-ups and plans'));
  }

  /** The paid button and the note beside it, for the chosen type. Not while a request holds the lock: its label says what it does. */
  function labelSubmit() {
    if (lock.held) return;
    const noun = NOUNS[chosen()];
    const paid = signedIn();
    if (paid && !balanceKnown && !accountRead) refreshAccount();
    submit.textContent = submitLabel(cost, paid, made !== null);
    note.replaceChildren();
    if (paid) {
      note.append(chargeNote(cost, noun, made));
      shortOfCredits(note);
    }
    note.hidden = !paid;
    if (paid) submit.setAttribute('aria-describedby', note.id);
    else submit.removeAttribute('aria-describedby');
  }
  labelSubmit();
  for (const input of form.querySelectorAll('input[name="clothing"]')) input.addEventListener('change', labelSubmit);

  /** A new request starts: a design shown with the found line keeps only its size and how long it is kept. */
  function newRequest() {
    if (foundImage) $('ai-expires').textContent = finalLine(foundImage, null, account?.user?.plan === 'free');
    foundImage = null;
  }

  function setAccount(next) {
    account = next;
    accountUnknown = false;
    accountTurn += 1;
    balanceKnown = true;
  }

  /** The account read again (ai-cover.js refreshAccount): until it answers, no sentence states the balance. */
  function refreshAccount() {
    balanceKnown = false;
    const turn = accountTurn;
    const read = accountUnknown ? loadAccount() : loadMe({ within: LOOK_TIMEOUT_MS }).then((me) => (me ? { me } : { me: null, failed: true }));
    accountRead = read;
    void read.then(({ me, failed }) => {
      if (accountRead !== read) return;
      accountRead = null;
      if (turn !== accountTurn || failed) return;
      accountUnknown = false;
      account = me;
      balanceKnown = true;
      if (!lock.held) labelSubmit();
    });
  }

  /** A made design, from the answer or found in the account (`found`: the line saying so). The frame shows its display copy. */
  function showFinal(image, type, alt, found) {
    const noun = NOUNS[type];
    made = { count: Number(image.credits_used) || cost, noun };
    shown = noun;
    resultTitle.textContent = `Your ${noun}`;
    frame.show(typeof image.preview_url === 'string' && image.preview_url !== '' ? image.preview_url : image.url, alt, image.width, image.height, { open: image.url });
    $('ai-expires').textContent = finalLine(image, found, account?.user?.plan === 'free');
    foundImage = found ? image : null;
    $('ai-open').href = image.url;
    errorBox.hidden = true;
    result.hidden = false;
    resultTitle.focus();
  }

  /**
   * The lookup of a paid request whose outcome is open (ai-cover.js lookUp): its design is looked for by its reference
   * until the request cannot be running any more, and shown, made and charged once; or the problem is thrown. `why`:
   * a running request of the account this entry took over ('open', 'refused').
   */
  async function lookUp(pending, control, { why = null, seenRunning = false } = {}) {
    const type = pending.tool in NOUNS ? pending.tool : chosen();
    const noun = NOUNS[type];
    control.setAttribute('aria-describedby', note.id);
    balanceKnown = false;
    lock.say(LOOKING_LABEL);
    const say = () => {
      const words = lookingNote(stillRunningUntil(pending.at), why, noun);
      if (note.textContent !== words) note.textContent = words;
    };
    say();
    note.hidden = false;
    status.textContent = `Checking whether the ${noun} was made.`;
    // A design is stored as a cover (src/ai/service.ts paidClothing); its reference names it alone.
    const found = await findMadeImage('cover', pending.ref, { at: pending.at, beforeLook: say, seenRunning: seenRunning || why !== null });
    if (!found?.image) {
      pendingPaid.clear();
      const earlier = !result.hidden ? shown : null;
      made = null;
      refreshAccount();
      throw found?.several ? severalProblem(found.several, noun, earlier) : lostProblem(cost, noun, earlier);
    }
    const used = Number(found.image.credits_used);
    status.textContent = readyStatus(used, noun);
    showFinal({ ...found.image, credits_used: used }, type, `Your ${noun}`, why ? earlierFoundNote(used, noun) : foundNote(used, noun));
    pendingPaid.clear();
    refreshAccount();
  }

  async function makeDesign(control) {
    if (lock.held) return;
    const values = formValues(form);
    const type = chosen();
    const noun = NOUNS[type];
    lock.take(control, MAKING_LABEL);
    newRequest();
    status.textContent = `Making the ${noun}.`;
    let refocus = null;
    try {
      const body = clothingRequest({ ...values, clothing: type }, max);
      const pending = { tool: type, ref: newRequestRef(), at: Date.now() };
      pendingPaid.set(pending);
      // From here the server may charge the request while its answer is on its way: no sentence states the balance.
      balanceKnown = false;
      const answer = await paidRequest(API.clothing, { ...body, request_ref: pending.ref }, pending.at);
      const running = refusedForRunning(answer, type);
      if (running?.ref === pending.ref) {
        await lookUp(pending, control, { seenRunning: true });
        return;
      }
      if (running) {
        pendingPaid.clear();
        pendingPaid.set(running);
        await lookUp(running, control, { why: 'refused' });
        return;
      }
      if (outcomeUnknown(answer, (image) => typeof image?.url === 'string')) {
        await lookUp(pending, control);
        return;
      }
      pendingPaid.clear();
      if (answer.status === 401) {
        setAccount(null);
        throw { title: 'You are signed out.', message: `Sign in again to get the ${noun}.`, action: { text: 'Sign in', href: signInHref(PAGE) } };
      }
      if (!answer.ok) throw withoutStyleAdvice(problemOf(answer));
      if (account && answer.body.usage) setAccount({ ...account, usage: answer.body.usage });
      else if (accountUnknown) accountRead = null;
      const used = Number(answer.body.credits_used) || cost;
      status.textContent = readyStatus(used, noun);
      // A repeat the server answered with the design this reference already paid for: nothing more was charged.
      showFinal({ ...answer.body, credits_used: used }, type, `Your ${noun}`, answer.body.replayed === true ? foundNote(used, noun) : null);
    } catch (problem) {
      showProblem(errorBox, isProblem(problem) ? problem : { title: 'That did not work.', message: 'Try again.' });
      status.textContent = '';
      if (isProblem(problem) && problem.field === 'theme') form.elements.theme.focus();
      else refocus = control;
    } finally {
      lock.release();
      labelSubmit();
      refocus?.focus();
    }
  }

  form.addEventListener('submit', async () => {
    if (lock.held) return;
    errorBox.hidden = true;
    if (signedIn()) await makeDesign(submit);
    else location.assign(signInHref(PAGE));
  });

  /** A paid request of this page with no clear answer before a reload, or a running one taken over as the page opened. */
  async function resumeLookup(pending, why = null) {
    lock.take(submit, LOOKING_LABEL);
    let refocus = null;
    try {
      await lookUp(pending, submit, { why });
    } catch (problem) {
      showProblem(errorBox, isProblem(problem) ? problem : { title: 'That did not work.', message: 'Try again.' });
      status.textContent = '';
      refocus = submit;
    } finally {
      lock.release();
      labelSubmit();
      refocus?.focus();
    }
  }

  /** The type of a record taken up, chosen on the form, so that the button speaks of it once the lookup ends. */
  const choose = (record) => {
    for (const input of form.querySelectorAll('input[name="clothing"]')) input.checked = input.value === record.tool;
  };
  const pending = signedIn() ? recorded() : null;
  // Without one, signed in: a running request of the account of one of this page's types, taken over (the first only).
  let running = null;
  if (account && !pending) {
    for (const type of types) {
      running = pendingPaid.adopt(account, type);
      if (running) break;
    }
  }
  // The button is printed disabled (as on the game pages) and enabled once the record has been looked for.
  if (pending) {
    choose(pending);
    void resumeLookup(pending);
  } else if (running) {
    choose(running);
    void resumeLookup(running, 'open');
  } else submit.disabled = false;
}

const aiMain = typeof document === 'undefined' ? null : document.querySelector('main[data-ai-tool="clothing"]');
if (aiMain) start(aiMain);
