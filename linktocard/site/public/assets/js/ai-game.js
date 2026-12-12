// The game image makers (site feature "ai"; round 1 of 2026-12-10): /tools/roblox-thumbnail-maker (a game icon or a
// thumbnail) and /tools/fortnite-thumbnail-maker (a thumbnail). <main data-ai-tool="game" data-game="..."> says which.
//
// Signed in, the form sends POST /api/ai/game-images (src/ai/service.ts createGameImage), the cover's paid path: the
// image's size is the request's tool in the live hold (icon, thumbnail), and it costs that size's credits (GET
// /api/config ai.game_sizes, from AI_GAME_SIZES in src/config.ts). There is no free preview, no logo and no meta tags.
// Signed out, the button leads to the sign-in and back here.
//
// The page runs on the cover page's machinery (ai-tools.js), in the order ai-cover.js runs it without free previews:
// one lock over the paid button (pageLock), the record of a paid request in this history entry (pendingPaid) with the
// lookup of its image when its answer was lost or the page was opened again (findMadeImage by request_ref, to the time
// the request can no longer be running), a running request of the account taken over when the page opens (GET /api/me
// ai_running) or when the server refuses a tap for it (409 request_in_progress), a repeat answered with the image the
// reference already paid for ("replayed"), the image frame with the display copy (preview_url) and the PNG behind
// "Open the PNG", and no sentence that states the balance while a paid request may be charged (balanceKnown). Its
// sentences are the cover page's, built the same way with the size's noun (tests/node/ai-game-site.test.ts holds them
// to ai-cover.js for the noun "cover"); the made image's noun and credits where they speak of it, the chosen size's
// where they speak of the next one. The paid button's labels are the exception: they name no size, as "Make the
// thumbnail (2 credits)" was wider than the form card at 320 px (review of round 1; the test measures each label). Text from the visitor and the server is only ever set as a value, an attribute or
// textContent.
import {
  API,
  aiCreditsLeft,
  el,
  findMadeImage,
  formValues,
  gameRequest,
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

/** The page of each game. */
export const PAGES = { roblox: '/tools/roblox-thumbnail-maker', fortnite: '/tools/fortnite-thumbnail-maker' };
/** The noun of each size: the request's tool in the live hold (src/ai/runs.ts) and the word its sentences use. */
export const NOUNS = { icon: 'icon', thumbnail: 'thumbnail' };

const credits = (count) => `${count.toLocaleString('en-US')} ${count === 1 ? 'credit' : 'credits'}`;
const article = (noun) => (/^[aeiou]/.test(noun) ? 'an' : 'a');
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * The note beside the paid button (ai-cover.js chargeNote without free previews). `made`: the image made on this page,
 * { count, noun }, or null; `count` and `noun` are the chosen size's, what the next one costs.
 */
export function chargeNote(count, noun, made = null) {
  if (!made) return `${credits(count)} ${count === 1 ? 'is' : 'are'} used once the ${noun} is made. Opening or downloading it is free.`;
  const more = `${count.toLocaleString('en-US')} more ${count === 1 ? 'credit' : 'credits'}`;
  return `Your ${made.noun} is made and ${credits(made.count)} ${made.count === 1 ? 'was' : 'were'} used. Opening or downloading it is free. Each new ${noun} uses ${more}.`;
}

/** What the role=status line says once an image is shown. */
export function readyStatus(count, noun) {
  return `The ${noun} is ready. ${credits(count)} ${count === 1 ? 'was' : 'were'} used.`;
}

/**
 * The paid button's words, with no size in them: the button does not wrap, and every label must fit the form card on a
 * 320 px phone (tests/node/ai-game-site.test.ts measures them). Signed in, the note beside it names the size (chargeNote).
 */
export function submitLabel(count, signedIn, made) {
  if (!signedIn) return 'Sign in to make one';
  return made ? `Make another (${credits(count)})` : `Make one (${credits(count)})`;
}

/**
 * A problem of the server's answer, without the advice to try another style or motif (the cover page's words for
 * content_flagged, unclean_output and render_failed): a game page has neither control, as a game image has its own
 * prompt (src/config.ts AI.gamePrompt). Only words are taken out; "Nothing was charged." stays.
 */
export function withoutStyleAdvice(problem) {
  if (!problem || typeof problem.message !== 'string') return problem;
  const message = problem.message.replace(/(?:;\s*t|\.\s*T)ry another style(?: or motif)?\./g, '.');
  return message === problem.message ? problem : { ...problem, message };
}

/** What the tapped button says while its request runs (with the spinner: "Making the thumbnail…" did not fit at 320 px). */
export const MAKING_LABEL = 'Making it…';

/** What the tapped control and the note beside it say while the account is looked up for the image of a request. */
export const LOOKING_LABEL = 'Looking for it…';
export const lookingText = (noun) => `Looking in your account for ${article(noun)} ${noun} from your last request.`;

/** The note while the page looks for a request this entry did not send, which the server named running (ai-cover.js EARLIER). */
export function earlierText(why, noun) {
  const start = `${capital(article(noun))} ${noun} you asked for earlier may still be in progress`;
  return why === 'open' ? `${start}. Looking in your account for it.` : `${start}, so nothing was made or charged just now. Looking in your account for that ${noun}.`;
}

export function lookingNote(until, why, noun) {
  const note = why === 'open' || why === 'refused' ? earlierText(why, noun) : lookingText(noun);
  return until ? `${note} It can still be made until ${until} (your time), and this page keeps looking until then at the latest.` : note;
}

export function foundNote(count, noun) {
  return `We looked in your account for the ${noun} of your last request: it was made and charged once (${credits(count)}).`;
}

export function earlierFoundNote(count, noun) {
  return `We looked in your account for the ${noun} you asked for earlier: it was made and charged once (${credits(count)}).`;
}

/** No image of a paid request found in time. `shown`: the noun of an image from an earlier request still on the page, or null. */
export function lostProblem(count, noun, shown = null) {
  return {
    title: `We could not tell whether your ${noun} was made.`,
    message: `If it was, ${credits(count)} ${count === 1 ? 'was' : 'were'} used and it is listed under Recent AI images in your dashboard. Look there before you try again.${shown ? ` The ${shown} shown on this page is from an earlier request.` : ''}`,
    action: { text: 'Open Recent AI images', href: '/dashboard#ai' },
  };
}

/** Two or more paid images with the reference of the last request (only images made before the server's one-image rule). */
export function severalProblem(images, noun, shown = null) {
  const used = images.reduce((sum, image) => sum + (Number(image.credits_used) || 0), 0);
  return {
    title: `Your last request made ${images.length.toLocaleString('en-US')} ${noun}s.`,
    message: `Each was charged once: ${credits(used)} in all. They are listed under Recent AI images in your dashboard.${shown ? ` The ${shown} shown on this page is from an earlier request.` : ''}`,
    action: { text: 'Open Recent AI images', href: '/dashboard#ai' },
  };
}

/** The line over a made image: its size and how long it is kept, after `found` when it was found in the account (ai-cover.js finalLine). */
export function finalLine(image, found, freePlan) {
  return `${found ? `${found} ` : ''}${image.width} × ${image.height} PNG. It is kept until you delete it in the dashboard.${freePlan ? ' On the Free plan it carries the corner mark.' : ''}`;
}

export async function start(main) {
  const $ = (id) => document.getElementById(id);
  const game = main.dataset.game === 'fortnite' ? 'fortnite' : 'roblox';
  const page = PAGES[game];
  const form = $('ai-form');
  const submit = $('ai-submit');
  const note = $('ai-charge-note');
  const errorBox = $('ai-error');
  const status = $('ai-status');
  const result = $('ai-result');
  const resultTitle = $('ai-result-title');
  const frameBox = $('ai-frame');
  const frame = imageFrame($('ai-image'), $('ai-image-status'), { status });
  const lock = pageLock([submit]);
  const max = Number(form.dataset.maxPalette) || 3;
  paletteControl($('ai-palette'), max);
  form.addEventListener('submit', (event) => event.preventDefault());
  // Printed disabled (the form's only text field: Safari 15 sends such a form on Enter, R1-PAGE-1, as on the QR page).
  form.elements.title.disabled = false;
  /** The sizes this page makes: its size radios, or its one hidden size. */
  const sizes = [...form.querySelectorAll('input[name="size"]')].map((input) => input.value).filter((size) => size in NOUNS);
  // The record of a paid request of this page in this history entry, carried from now on (as ai-cover.js does first).
  const recorded = () => sizes.map((size) => pendingPaid.get(size)).find(Boolean) ?? null;
  recorded();

  const [config, first] = await Promise.all([loadAiConfig(), readAccount()]);
  if (config.problem) return notReached(form, errorBox, config.problem);
  const ai = config.ai;
  if (!ai) return switchedOff(form);
  main.dataset.aiReady = 'true';
  /** What a size costs: GET /api/config ai.game_sizes, else the number the page was built with. */
  const costOf = (size) => {
    const listed = Array.isArray(ai.game_sizes) ? ai.game_sizes.find((each) => each?.id === size) : null;
    const count = Number(listed?.credits ?? form.dataset[`credits${capital(size)}`]);
    return Number.isInteger(count) && count > 0 ? count : 1;
  };
  const chosen = () => {
    const size = formValues(form).size;
    return size in NOUNS && sizes.includes(size) ? size : sizes[0];
  };
  /** Signed in not known (ai-cover.js accountUnknown, P2): GET /api/me did not answer, and this entry holds a record. */
  let accountUnknown = Boolean(first.failed) && recorded() !== null;
  let account = first.failed && !accountUnknown ? (await loadAccount(first)).me : first.me;
  const signedIn = () => Boolean(account) || accountUnknown;

  let made = null; // { count, noun } of the image made on this page: the button then makes "another"
  let shown = null; // the noun of the image on screen
  let foundImage = null; // the image on screen while its line says it was found in the account
  let balanceKnown = !accountUnknown;
  let accountTurn = 0;
  let accountRead = null;

  /** The balance and the way to more credits, after a note, when the account cannot pay for the chosen size. */
  function shortOfCredits(line, cost) {
    if (!balanceKnown) return;
    const left = aiCreditsLeft(account, ai);
    if (left >= cost) return;
    line.append(` You have ${credits(left)} for AI images.`);
    if (account.user.plan === 'free' && ai.free_plan_allowance !== true) line.append(' On the Free plan, top-up images pay for them; the monthly images do not.');
    line.append(' ', el('a', { href: '/pricing' }, 'See top-ups and plans'));
  }

  /** The paid button and the note beside it, for the chosen size. Not while a request holds the lock: its label says what it does. */
  function labelSubmit() {
    if (lock.held) return;
    const size = chosen();
    const noun = NOUNS[size];
    const cost = costOf(size);
    const paid = signedIn();
    if (paid && !balanceKnown && !accountRead) refreshAccount();
    submit.textContent = submitLabel(cost, paid, made !== null);
    note.replaceChildren();
    if (paid) {
      note.append(chargeNote(cost, noun, made));
      shortOfCredits(note, cost);
    }
    note.hidden = !paid;
    if (paid) submit.setAttribute('aria-describedby', note.id);
    else submit.removeAttribute('aria-describedby');
  }
  labelSubmit();
  for (const input of form.querySelectorAll('input[name="size"]')) input.addEventListener('change', labelSubmit);

  /** A new request starts: an image shown with the found line keeps only its size and how long it is kept. */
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

  /** A made image, from the answer or found in the account (`found`: the line saying so). The frame shows its display copy. */
  function showFinal(image, size, alt, found) {
    const noun = NOUNS[size];
    made = { count: Number(image.credits_used) || costOf(size), noun };
    shown = noun;
    resultTitle.textContent = `Your ${noun}`;
    // The frame's shape is the image's: square for an icon, 16:9 for a thumbnail (ai-tools.css).
    frameBox.className = `ai-frame ${size === 'icon' ? 'ai-frame-square' : 'ai-frame-wide'}`;
    frame.show(typeof image.preview_url === 'string' && image.preview_url !== '' ? image.preview_url : image.url, alt, image.width, image.height, { open: image.url });
    $('ai-expires').textContent = finalLine(image, found, account?.user?.plan === 'free');
    foundImage = found ? image : null;
    $('ai-open').href = image.url;
    errorBox.hidden = true;
    result.hidden = false;
    resultTitle.focus();
  }

  /**
   * The lookup of a paid request whose outcome is open (ai-cover.js lookUp): its image is looked for by its reference
   * until the request cannot be running any more, and shown, made and charged once; or the problem is thrown. `why`:
   * a running request of the account this entry took over ('open', 'refused').
   */
  async function lookUp(pending, control, { why = null, seenRunning = false } = {}) {
    const size = pending.tool in NOUNS ? pending.tool : chosen();
    const noun = NOUNS[size];
    const cost = costOf(size);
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
    // A game image is stored as a cover (src/ai/service.ts paidGame); its reference names it alone.
    const found = await findMadeImage('cover', pending.ref, { at: pending.at, beforeLook: say, seenRunning: seenRunning || why !== null });
    if (!found?.image) {
      pendingPaid.clear();
      const earlier = !result.hidden ? shown : null;
      made = null;
      refreshAccount();
      throw found?.several ? severalProblem(found.several, noun, earlier) : lostProblem(cost, noun, earlier);
    }
    const title = typeof pending.title === 'string' ? pending.title : '';
    const used = Number(found.image.credits_used);
    status.textContent = readyStatus(used, noun);
    showFinal({ ...found.image, credits_used: used }, size, title || `Your ${noun}`, why ? earlierFoundNote(used, noun) : foundNote(used, noun));
    pendingPaid.clear();
    refreshAccount();
  }

  async function makeImage(control) {
    if (lock.held) return;
    const values = formValues(form);
    const size = chosen();
    const noun = NOUNS[size];
    const cost = costOf(size);
    lock.take(control, MAKING_LABEL);
    newRequest();
    status.textContent = `Making the ${noun}.`;
    let refocus = null;
    try {
      const body = gameRequest({ ...values, size }, game, max);
      const pending = { tool: size, ref: newRequestRef(), at: Date.now(), title: body.title ?? '' };
      pendingPaid.set(pending);
      // From here the server may charge the request while its answer is on its way: no sentence states the balance.
      balanceKnown = false;
      const answer = await paidRequest(API.gameImages, { ...body, request_ref: pending.ref }, pending.at);
      const running = refusedForRunning(answer, size);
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
        throw { title: 'You are signed out.', message: `Sign in again to get the ${noun}.`, action: { text: 'Sign in', href: signInHref(page) } };
      }
      if (!answer.ok) throw withoutStyleAdvice(problemOf(answer));
      if (account && answer.body.usage) setAccount({ ...account, usage: answer.body.usage });
      else if (accountUnknown) accountRead = null;
      const used = Number(answer.body.credits_used) || cost;
      status.textContent = readyStatus(used, noun);
      const alt = body.title || `Your ${noun}`;
      // A repeat the server answered with the image this reference already paid for: nothing more was charged.
      showFinal({ ...answer.body, credits_used: used }, size, alt, answer.body.replayed === true ? foundNote(used, noun) : null);
    } catch (problem) {
      showProblem(errorBox, isProblem(problem) ? problem : { title: 'That did not work.', message: 'Try again.' });
      status.textContent = '';
      if (isProblem(problem) && problem.field === 'title') form.elements.title.focus();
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
    if (signedIn()) await makeImage(submit);
    else location.assign(signInHref(page));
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

  /** The size of a record taken up, chosen on the form, so that the button speaks of it once the lookup ends. */
  const choose = (record) => {
    for (const input of form.querySelectorAll('input[name="size"][type="radio"]')) input.checked = input.value === record.tool;
  };
  const pending = signedIn() ? recorded() : null;
  // Without one, signed in: a running request of the account of one of this page's sizes, taken over (the first only).
  let running = null;
  if (account && !pending) {
    for (const size of sizes) {
      running = pendingPaid.adopt(account, size);
      if (running) break;
    }
  }
  // The button is printed disabled (as on the cover page) and enabled once the record has been looked for.
  if (pending) {
    choose(pending);
    void resumeLookup(pending);
  } else if (running) {
    choose(running);
    void resumeLookup(running, 'open');
  } else submit.disabled = false;
}

const aiMain = typeof document === 'undefined' ? null : document.querySelector('main[data-ai-tool="game"]');
if (aiMain) start(aiMain);
