// The table you play at.
import { DECK } from '../core/cards.ts';
import { describe, describeTwo, everyones, kicker, kindOf, score } from '../core/evaluate.ts';
import { actionDone, actionLabel, percent, priceText, shareText, why } from '../core/explain.ts';
import { BIG_BLIND, BUY_IN, CALL, FOLD, Hand, PREFLOP, type Action } from '../core/hand.ts';
import { verdict, type Judgement } from '../core/judge.ts';
import { decide, type PlayerId } from '../core/players.ts';
import { draw, fair } from '../core/random.ts';
import { strengths } from '../core/strength.ts';
import { ask, yourTurns } from './coach.ts';
import { batch, computed, effect, h, onCleanup, signal, untracked, type Child } from './dom.ts';
import { felt, wonBy } from './felt.ts';
import { handAt, hands, keep, mistakesIn, playerAt, streetName, YOU, type Played, type Round } from './history.ts';
import { helpCards, readBars, worths } from './insight.ts';
import { orderList } from './order.ts';
import { change, settings, type Session } from './settings.ts';
import { iconButton, iconLink, primary, quiet, showAnswer } from './widgets.ts';

const ORDER: Readonly<Record<string, readonly PlayerId[]>> = { 2: ['robin'], 4: ['robin', 'noor', 'kit'], 6: ['robin', 'noor', 'kit', 'alex', 'sam'] };
const PAUSE = 800;
const PAUSE_OUT = 350;

const short = (chips: number): boolean => chips < BUY_IN / 4;
/** Anyone down to a quarter of what they sat down with buys back up. */
const topUp = (chips: number): number => (short(chips) ? BUY_IN : chips);

function deal(before: Session | undefined): Session {
  const players = ORDER[settings.peek().seats] as readonly PlayerId[];
  const same = before?.players.length === players.length ? before : undefined;
  const size = players.length + 1;
  const stacks = same ? handAt(same.round).finalStacks().map(topUp) : Array.from({ length: size }, () => BUY_IN);
  const button = same ? (same.button + 1) % size : Math.floor(fair() * size);
  return { players, stacks, button, count: (same?.count ?? 0) + 1, bought: same ? same.bought + (stacks[YOU] as number) - (handAt(same.round).finalStacks()[YOU] as number) : BUY_IN, round: { id: crypto.randomUUID(), players, start: { stacks, button, cards: draw(DECK, size * 2 + 5, fair) }, actions: [] } };
}

/** Your cards in words: what you hold now, not what you might get. */
export function holding(hand: Hand): string {
  const hole = hand.hole(YOU);
  if (!hand.board.length) return describeTwo(...hole);
  const all = score([...hole, ...hand.board]);
  const text = describe(all);
  if (kindOf(all) === 0) return `nothing yet, ${text}`;
  return everyones(all, hole) ? `${text}, but it’s in the middle, so everyone has it` : text;
}

/** What there is to pay. Whether it's worth paying is what Hint is for. */
export const priceLine = (hand: Hand): string => (hand.toCall ? `${hand.toCall} to call, with ${hand.pot} in the pot.` : 'Nobody has bet, so you can check for free.');

/** The hand told back, a line for each thing that happened. */
function story(r: Round): string[] {
  const hand = new Hand(r.start);
  const lines: string[] = [];
  for (const a of r.actions) {
    const { street, toAct } = hand;
    lines.push(actionDone(hand, a, toAct === YOU ? undefined : playerAt(r, toAct).name));
    hand.act(a);
    if (hand.street !== street && !hand.over) lines.push(['', 'The flop is dealt', 'The turn is dealt', 'The river is dealt'][hand.street] as string);
  }
  return lines;
}

/** Who won and what with, and nothing about how well you played. */
export function outcome(r: Round): string {
  const hand = handAt(r);
  const scores = hand.showdown ? hand.scores() : undefined;
  const main = hand.pots(scores)[0]?.winners ?? [];
  const w = main[0] as number;
  const name = (i: number) => (i === YOU ? 'You' : playerAt(r, i).name);
  const withWhat = scores ? ` with ${describe(scores[w] as number)}` : '. Everyone else folded';
  if (main.length > 1) return `${main.map(name).join(' and ')} share the pot${withWhat}`;
  return `${name(w)} ${w === YOU ? 'win' : 'wins'} ${wonBy(hand, w)}${withWhat}`;
}

/** What the losers held, which side card settled it, and any side pot. */
export function details(r: Round): string[] {
  const hand = handAt(r);
  if (!hand.showdown) return [];
  const scores = hand.scores();
  const pots = hand.pots(scores);
  const name = (i: number) => (i === YOU ? 'You' : playerAt(r, i).name);
  const [main, ...side] = pots;
  const best = scores[main?.winners[0] as number] as number;
  const out = scores.flatMap((s, i) => {
    if (s < 0 || main?.winners.includes(i)) return [];
    const by = kicker(best, s);
    return [by ? `${name(i)} had the same, but the ${by} beside it wins.` : `${name(i)} had ${describe(s)}.`];
  });
  for (const p of side) out.push(`${p.winners.map(name).join(' and ')} also won ${p.amount} in a side pot, from chips the shorter stacks couldn’t match.`);
  return out;
}

/** Bet sizes and a slider, in place of the three buttons. */
function sizer(hand: Hand, done: (a: Action) => void, back: () => void): Child {
  const { minRaise, maxRaise, pot, toCall, high } = hand;
  const fit = (n: number) => Math.max(minRaise, Math.min(maxRaise, Math.round(n)));
  const of = (part: number) => fit(high + (pot + toCall) * part);
  const presets: [string, number][] = hand.street === PREFLOP
    ? [['Smallest', minRaise], ['Usual', fit(high * 3 + Math.max(0, pot - high - 3))], ['Pot', of(1)], ['All in', maxRaise]]
    : [['Half pot', of(0.5)], ['Two thirds', of(0.67)], ['Pot', of(1)], ['All in', maxRaise]];
  const to = signal(presets[1]?.[1] ?? minRaise);
  // Even steps on the slider multiply the bet, so the small sizes people use aren't squeezed into one corner.
  const ratio = Math.log(maxRaise / minRaise);
  const slider: HTMLInputElement = h('input', { type: 'range', id: 'size', min: 0, max: 100, step: 1, value: () => (ratio ? Math.round((Math.log(to() / minRaise) / ratio) * 100) : 100), 'aria-label': 'How much', 'aria-valuetext': () => String(to()), oninput: (): void => to.set(fit(minRaise * Math.exp((ratio * Number(slider.value)) / 100))) });
  return h(
    'div',
    { class: 'sizer' },
    h('div', { class: 'choice' }, presets.map(([name, n]) => h('button', { type: 'button', 'aria-pressed': () => String(to() === n), onclick: () => to.set(n) }, name))),
    slider,
    h('div', { class: 'acts' }, iconButton('back', 'Back', back), h('button', { type: 'button', class: 'act', onclick: () => done(to.peek()) }, () => actionLabel(hand, to()))),
  );
}

export function playScreen(): Child {
  const saved = settings.peek().session;
  const session = signal<Session>(saved && saved.players.length + 1 === Number(settings.peek().seats) ? saved : deal(saved));
  const round = computed(() => session().round);
  const hand = computed(() => handAt(round()));
  const current = () => handAt(session.peek().round);
  const help = signal<'none' | 'hint' | 'show'>('none');
  const sizing = signal(false);
  const looking = signal(false);
  const about = signal<number | undefined>(undefined);
  const advice = signal<Judgement | undefined>(undefined);
  const result = signal<Played | undefined>(undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let gone = false;
  let shownBoard = 0;
  onCleanup(() => {
    gone = true;
    clearTimeout(timer);
  });

  const set = (next: Session) => {
    session.set(next);
    change({ session: next });
  };
  const act = (action: Action) => {
    const s = session.peek();
    batch(() => {
      help.set('none');
      sizing.set(false);
      advice.set(undefined);
      set({ ...s, round: { ...s.round, actions: [...s.round.actions, action] } });
    });
    carryOn();
  };

  const carryOn = () => {
    const h = current();
    const r = session.peek().round;
    if (h.over) return void finish(r);
    if (h.toAct === YOU) {
      void ask(r, r.actions.length).then((j) => {
        if (!gone && session.peek().round === r) advice.set(j);
      });
      return;
    }
    const table = h.street === PREFLOP ? undefined : strengths(h.board);
    timer = setTimeout(() => act(decide(h, playerAt(r, h.toAct).style, table, fair)), h.folded[YOU] ? PAUSE_OUT : PAUSE);
  };

  const finish = async (r: Round) => {
    const before = hands.peek().find((p) => p.id === r.id);
    if (before) return result.set(before);
    const turns = yourTurns(r);
    const judged = await Promise.all(turns.map((at) => ask(r, at, r.actions[at])));
    const played: Played = { ...r, at: Date.now(), judged: Object.fromEntries(turns.map((at, i) => [at, judged[i] as Judgement])), looked: false };
    keep(played);
    if (!gone && session.peek().round.id === r.id) result.set(played);
  };

  const nextHand = () => {
    batch(() => {
      result.set(undefined);
      about.set(undefined);
      shownBoard = 0;
      set(deal(session.peek()));
    });
    carryOn();
  };

  const review = (p: Played): string => {
    const wrong = mistakesIn(p);
    const net = (handAt(p).finalStacks()[YOU] as number) - (p.start.stacks[YOU] as number);
    if (!Object.keys(p.judged).length) return 'Nobody wanted to pay to play, so the blinds are yours without a choice to make. It happens now and then in the big blind.';
    if (!wrong.length) return net < 0 && !handAt(p).folded[YOU] ? 'You played it well. The cards just went the other way.' : 'You played it well.';
    const worst = wrong.reduce((a, b) => (b.cost > a.cost ? b : a));
    const at = handAt(p, worst.at);
    const what = actionDone(at, p.actions[worst.at] as Action).replace('You ', '').replace(/^(\w+)/, (v) => ({ fold: 'folding', call: 'calling', check: 'checking', bet: 'betting', raise: 'raising' })[v] ?? v);
    const cost = Math.round(worst.cost);
    return `${net > 0 ? 'You won, but one' : 'One'} choice cost about ${cost} ${cost === 1 ? 'chip' : 'chips'} on average: ${what} ${streetName(at.street)}.`;
  };

  const askFor = (level: 'hint' | 'show') => {
    help.set(level);
    showAnswer();
  };
  // The answer may still be on its way when it's asked for.
  effect(() => {
    if (advice() && untracked(help) !== 'none') showAnswer();
  });

  const panel = (): Child => {
    const now = hand();
    const r = round();
    if (looking()) return h('div', { class: 'stack' }, h('div', { class: 'bar-line' }, h('h2', null, 'What beats what'), iconButton('close', 'Close', () => looking.set(false))), orderList(now.board.length && !now.folded[YOU] ? kindOf(score([...now.hole(YOU), ...now.board])) : undefined));
    const seat = about();
    const who = seat === undefined ? null : h('p', { class: 'note about' }, h('b', null, playerAt(r, seat).name), ` ${playerAt(r, seat).about}`);
    if (now.over) {
      const p = result();
      const others = details(r);
      const left = now.finalStacks()[YOU] as number;
      const broke = short(left) ? h('p', null, `${left ? `You’re down to ${left} chips` : 'You’re out of chips'}, so you’ll buy in again for the next hand.`) : null;
      return h('div', { class: 'stack', 'aria-live': 'polite' }, h('h2', null, outcome(r)), others.length ? h('p', { class: 'muted' }, others.join(' ')) : null, h('p', null, p ? review(p) : 'Looking over your choices…'), broke, who, p && Object.keys(p.judged).length ? h('div', { class: 'actions' }, quiet('show', 'Look back', () => { location.hash = `#hand-${p.id}`; })) : null);
    }
    const lines = story(r);
    if (now.toAct !== YOU) {
      return h('div', { class: 'stack', 'aria-live': 'polite' }, h('p', { class: 'story' }, lines.length ? lines.slice(-3).map((l) => h('span', null, l)) : h('span', null, 'New hand. The blinds are in.')), who);
    }
    const j = advice();
    const level = help();
    const best = j && verdict(j, FOLD).best;
    // Folds are plain to see on the table.
    const since = lines.slice(lines.findLastIndex((l) => l.startsWith('You ')) + 1).filter((l) => !l.endsWith(' folds'));
    return h(
      'div',
      { class: 'stack' },
      h('h2', null, `You have ${holding(now)}`),
      since.length ? h('p', { class: 'muted' }, `${since.join('. ')}.`) : null,
      h('p', null, priceLine(now)),
      who,
      level === 'none' || j
        ? null
        : h('p', { class: 'note', role: 'status' }, 'Working it out…'),
      level === 'hint' && j ? [h('p', { class: 'answer' }, now.street === PREFLOP ? shareText(j) : j.toCall ? `${priceText(j.toCall, j.pot)} Against what they could have, you win about ${percent(j.chance)}.` : `Against what they could have, you win about ${percent(j.chance)}.`), j.reads.length ? readBars(r, j) : h('p', { class: 'muted' }, 'Nobody else has acted yet, so they could have anything.')] : null,
      level === 'show' && j && best ? [h('div', { class: 'caption answer' }, h('strong', { class: 'good' }, actionLabel(now, best.action))), why(now, j).map((t) => h('p', null, t)), worths(now, j), readBars(r, j), helpCards(now, j)] : null,
      level === 'show' ? null : h('div', { class: 'actions' }, level === 'none' ? quiet('hint', 'Hint', () => askFor('hint')) : null, quiet('show', 'Show me', () => askFor('show'))),
    );
  };

  const buttons = (): Child => {
    const now = hand();
    if (looking()) return null;
    if (now.over) return primary('Next hand', nextHand);
    if (now.toAct !== YOU) return null;
    if (sizing()) return sizer(now, act, () => sizing.set(false));
    const button = (label: string, go: () => void) => h('button', { type: 'button', class: 'act', onclick: go }, label);
    return h('div', { class: 'acts' }, now.toCall ? button('Fold', () => act(FOLD)) : null, button(actionLabel(now, CALL), () => act(CALL)), now.canRaise ? button(now.high ? 'Raise' : 'Bet', () => (now.minRaise === now.maxRaise ? act(now.maxRaise) : sizing.set(true))) : null);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || sizing.peek()) return;
    const now = current();
    const mine = now.toAct === YOU;
    if (e.key === 'f' && mine && now.toCall) act(FOLD);
    else if (e.key === 'c' && mine) act(CALL);
    else if (e.key === 'r' && mine && now.canRaise) sizing.set(true);
    else if (e.key === 'n' && now.over) nextHand();
  };
  addEventListener('keydown', onKey);
  onCleanup(() => removeEventListener('keydown', onKey));

  const board = () => {
    const now = hand();
    const count = now.board.length;
    const fresh = Math.max(0, count - shownBoard);
    shownBoard = count;
    return felt({ round: round(), fresh }, (seat) => about.set(about.peek() === seat ? undefined : seat));
  };
  // A new question starts at the top of its panel, not where the last one was left.
  effect(() => {
    round();
    untracked(() => document.querySelector('main')?.scrollTo({ top: 0 }));
  });
  // Keep the deal before anyone acts, or a reload would deal again.
  change({ session: session.peek() });
  carryOn();
  return h(
    'div',
    { class: 'study play' },
    h('div', { class: 'study-head' }, h('div', { class: 'bar-top' }, iconLink('back', 'Leave the table', '#today'), h('h1', null, () => `Hand ${session().count}`), h('span', { class: 'count' }, `Blinds 1 and ${BIG_BLIND}`), iconButton('order', 'What beats what', () => looking.set(!looking.peek())))),
    h('div', { class: 'study-board' }, board),
    h('div', { class: 'study-side' }, panel),
    h('div', { class: 'study-bar' }, buttons),
  );
}
