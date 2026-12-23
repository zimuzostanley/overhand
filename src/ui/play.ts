// The table you play at.
import { comboOf, DECK, type Card } from '../core/cards.ts';
import { describe, describeTwo, everyones, kicker, kindOf, score } from '../core/evaluate.ts';
import { actionDone, actionLabel, because, coming, doing, standing } from '../core/explain.ts';
import { BIG_BLIND, BUY_IN, CALL, DUEL, FOLD, Hand, PREFLOP, type Action } from '../core/hand.ts';
import { verdict, type Judgement } from '../core/judge.ts';
import { OPENING, openingCards, openingMove } from '../core/opening.ts';
import { decide, PLAYERS, type PlayerId } from '../core/players.ts';
import { draw, fair } from '../core/random.ts';
import { PREFLOP_RANK, strengths } from '../core/strength.ts';
import { ask, yourTurns } from './coach.ts';
import { batch, computed, effect, h, onCleanup, signal, untracked, type Child } from './dom.ts';
import { felt, wonBy } from './felt.ts';
import { boardOf, handAt, hands, keep, mistakesIn, netOf, playerAt, YOU, type Played, type Round } from './history.ts';
import { likely, odds } from './insight.ts';
import { noteFor, type Note } from './notes.ts';
import { orderList } from './order.ts';
import { change, settings, type Match, type Seats, type Session } from './settings.ts';
import { iconButton, iconLink, primary, quiet, showAnswer } from './widgets.ts';

const ORDER: Readonly<Record<Seats, readonly PlayerId[]>> = { 4: ['robin', 'noor', 'kit'], 6: ['robin', 'noor', 'kit', 'alex', 'sam'] };
/** One-on-one, easiest to read first. */
export const RIVALS: readonly PlayerId[] = ['robin', 'noor', 'kit', 'alex', 'sam'];
const PAUSE = 800;
const PAUSE_OUT = 350;

const short = (chips: number): boolean => chips < BUY_IN / 4;
/** Anyone down to a quarter of what they sat down with buys back up. */
const topUp = (chips: number): number => (short(chips) ? BUY_IN : chips);

/** The next hand at the big table. */
function deal(before: Session | undefined): Session {
  const players = ORDER[settings.peek().seats];
  const same = before?.players.length === players.length ? before : undefined;
  const size = players.length + 1;
  const stacks = same ? handAt(same.round).finalStacks().map(topUp) : Array.from({ length: size }, () => BUY_IN);
  const button = same ? (same.button + 1) % size : Math.floor(fair() * size);
  return { players, button, count: (same?.count ?? 0) + 1, bought: same ? same.bought + (stacks[YOU] as number) - (handAt(same.round).finalStacks()[YOU] as number) : BUY_IN, round: { id: crypto.randomUUID(), players, start: { stacks, button, cards: draw(DECK, size * 2 + 5, fair) }, actions: [] } };
}

/** The next hand against one player. Your very first match opens with a few arranged ones. */
function dealDuel(who: PlayerId, before: Session | undefined): Session {
  const players = [who];
  const session = (count: number, button: number, stacks: readonly number[], warmup?: number): Session => ({
    players, button, count, bought: 0, ...(warmup === undefined ? {} : { warmup }),
    round: { id: crypto.randomUUID(), players, start: { stacks, button, cards: warmup === undefined ? draw(DECK, 9, fair) : openingCards(warmup) }, actions: [] },
  });
  const even = [DUEL, DUEL];
  const arranged = (n: number) => session(n + 1, (OPENING[n] as (typeof OPENING)[number]).button, even, n);
  if (!before) return who === 'robin' && !settings.peek().matches.robin ? arranged(0) : session(1, Math.floor(fair() * 2), even);
  if (before.warmup !== undefined) return before.warmup + 1 < OPENING.length ? arranged(before.warmup + 1) : session(1, 1, even);
  const stacks = handAt(before.round).finalStacks();
  return stacks.includes(0) ? session(1, 1 - before.button, even) : session(before.count + 1, 1 - before.button, stacks);
}

/** Your cards in words: what you hold now, not what you might get. */
export function holding(hand: Hand, seat = YOU, board: readonly Card[] = hand.board): string {
  const hole = hand.hole(seat);
  if (!board.length) return describeTwo(...hole);
  const all = score([...hole, ...board]);
  const text = describe(all);
  if (kindOf(all) === 0) return `${board.length < 5 ? 'nothing yet' : 'nothing'}, just ${text}`;
  return everyones(all, hole) ? `${text}, but it’s in the middle, so everyone has it` : text;
}

/** What it costs to go on. */
export const priceLine = (hand: Hand): string => (hand.toCall ? `Pay ${hand.toCall} to stay in, or fold.` : 'Nobody has bet, so you can check for free, or bet.');

/** How two cards compare with every other start. */
function startLine(hand: Hand): string {
  const rank = PREFLOP_RANK[comboOf(...hand.hole(YOU))] as number;
  const word = rank > 0.88 ? 'A great start' : rank > 0.68 ? 'A good start' : rank > 0.4 ? 'So-so' : 'Weak cards';
  const tenth = Math.round(rank * 10);
  return `${word}: ${tenth <= 0 ? 'about as bad as it gets' : tenth >= 10 ? 'hardly anything is better' : `better than ${tenth} in 10 starting hands`}.`;
}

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

/** One-on-one, the cards that were folded are turned up too. A real game wouldn't show you. */
function reveal(r: Round): string | undefined {
  const hand = handAt(r);
  if (hand.size !== 2 || hand.showdown) return undefined;
  const board = boardOf(r);
  const name = playerAt(r, 1).name;
  const theirs = holding(hand, 1, board);
  const value = (seat: number) => (board.length ? score([...hand.hole(seat), ...board]) : (PREFLOP_RANK[comboOf(...hand.hole(seat))] as number));
  const [me, them] = [value(YOU), value(1)];
  if (hand.folded[YOU]) return `${name} had ${theirs}. ${them > me ? 'You were behind.' : them < me ? 'You were ahead, but you couldn’t know that.' : 'You were level.'}`;
  return `${name} had ${theirs}${them > me ? ', and folded the better hand!' : '.'}`;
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

const NOUN = (hand: Hand, a: Action): string => (a === FOLD ? 'fold' : a === CALL ? (hand.toCall ? 'call' : 'check') : hand.high ? 'raise' : 'bet');

/** `who` for a one-on-one match; left out, the big table. */
export function playScreen(who?: PlayerId): Child {
  const match = (): Match => (who && settings.peek().matches[who]) || { won: 0, lost: 0 };
  const table = settings.peek().session;
  const start = who ? (match().session ?? dealDuel(who, undefined)) : table && table.players.length === ORDER[settings.peek().seats].length ? table : deal(table);
  const rivalName = who && PLAYERS[who].name;
  const session = signal<Session>(start);
  const round = computed(() => session().round);
  const hand = computed(() => handAt(round()));
  const current = () => handAt(session.peek().round);
  const coached = settings.peek().coach === 'on';
  const helping = signal(false);
  const sizing = signal(false);
  const looking = signal(false);
  const about = signal<number | undefined>(undefined);
  const advice = signal<Judgement | undefined>(undefined);
  /** The coach is checking a choice; nothing else can be pressed. */
  const checking = signal(false);
  /** A choice the coach stopped, not played yet. */
  const stopped = signal<{ readonly action: Action; readonly j: Judgement } | undefined>(undefined);
  /** What was right about your last choice. */
  const praise = signal<string | undefined>(undefined);
  /** Whether you went ahead with a bad one this hand. */
  const insisted = signal(false);
  const result = signal<Played | undefined>(undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let gone = false;
  let shownBoard = 0;
  onCleanup(() => {
    gone = true;
    clearTimeout(timer);
  });

  const save = (next: Session) => change(who ? { matches: { ...settings.peek().matches, [who]: { ...match(), session: next } } } : { session: next });
  const set = (next: Session) => {
    session.set(next);
    save(next);
  };
  const act = (action: Action) => {
    const s = session.peek();
    batch(() => {
      helping.set(false);
      sizing.set(false);
      stopped.set(undefined);
      advice.set(undefined);
      set({ ...s, round: { ...s.round, actions: [...s.round.actions, action] } });
    });
    carryOn();
  };

  const note = computed((): Note | undefined => {
    const now = hand();
    return now.over || now.toAct !== YOU || session().warmup !== undefined ? undefined : noteFor(now, settings().told);
  });

  /** Your choice. With the coach on, a costly one is stopped before anyone sees what it leads to. */
  const choose = async (action: Action) => {
    if (checking.peek() || stopped.peek()) return;
    const r = session.peek().round;
    const now = current();
    const told = untracked(note);
    let good: string | undefined;
    if (coached) {
      checking.set(true);
      const j = await ask(r, r.actions.length, action);
      if (gone || session.peek().round !== r) return;
      const v = verdict(j, action);
      // The first choice anyone ever makes isn't the moment to be told off.
      const learning = session.peek().warmup !== undefined && now.street === PREFLOP && action === CALL;
      if (v.mistake && !learning) {
        batch(() => {
          checking.set(false);
          sizing.set(false);
          helping.set(false);
          stopped.set({ action, j });
        });
        return;
      }
      const same = v.best.action === action || (v.best.action > 0 && action > 0);
      good = v.mistake ? undefined : same ? `Good ${NOUN(now, action)}. ${because(now, j, rivalName)}` : `That was close. ${doing(now, v.best.action)} is about as good.`;
    }
    batch(() => {
      checking.set(false);
      praise.set(good);
      if (told) change({ told: [...settings.peek().told, told.id] });
      act(action);
    });
  };
  const insist = () => {
    const s = stopped.peek();
    if (!s) return;
    batch(() => {
      praise.set(undefined);
      insisted.set(true);
      act(s.action);
    });
  };

  const carryOn = () => {
    const h = current();
    const s = session.peek();
    const r = s.round;
    if (h.over) return void finish(r);
    if (h.toAct === YOU) {
      void ask(r, r.actions.length).then((j) => {
        if (!gone && session.peek().round === r) advice.set(j);
      });
      return;
    }
    timer = setTimeout(() => {
      const strong = h.street === PREFLOP ? undefined : strengths(h.board);
      act(s.warmup === undefined ? decide(h, playerAt(r, h.toAct).style, strong, fair) : openingMove(s.warmup, h));
    }, h.folded[YOU] ? PAUSE_OUT : PAUSE);
  };

  const finish = async (r: Round) => {
    const before = hands.peek().find((p) => p.id === r.id);
    if (before) return result.set(before);
    const turns = yourTurns(r);
    const judged = await Promise.all(turns.map((at) => ask(r, at, r.actions[at])));
    if (hands.peek().some((p) => p.id === r.id)) return;
    const played: Played = { ...r, at: Date.now(), judged: Object.fromEntries(turns.map((at, i) => [at, judged[i] as Judgement])), looked: false };
    keep(played);
    // Counted here, where each hand passes exactly once.
    const left = handAt(r).finalStacks();
    if (who && left.includes(0) && match().session?.round.id === r.id && match().session?.warmup === undefined) {
      const m = match();
      change({ matches: { ...settings.peek().matches, [who]: { ...m, won: m.won + (left[1] ? 0 : 1), lost: m.lost + (left[1] ? 1 : 0) } } });
    }
    if (!gone && session.peek().round.id === r.id) result.set(played);
  };

  const nextHand = () => {
    batch(() => {
      result.set(undefined);
      about.set(undefined);
      praise.set(undefined);
      insisted.set(false);
      shownBoard = 0;
      set(who ? dealDuel(who, session.peek()) : deal(session.peek()));
    });
    carryOn();
  };

  /** One-on-one, when someone has all the chips. */
  const ended = (): 'won' | 'lost' | undefined => {
    const now = hand();
    if (!who || !now.over || session().warmup !== undefined) return undefined;
    const left = now.finalStacks();
    return !left[1] ? 'won' : !left[YOU] ? 'lost' : undefined;
  };
  const nextRival = who && RIVALS[RIVALS.indexOf(who) + 1];

  /** Whether it was you or the cards. */
  const luck = (p: Played): string | undefined => {
    const net = netOf(p);
    const wrong = mistakesIn(p).length > 0;
    const reckless = mistakesIn(p).some((m) => ['loose', 'price', 'pushy'].includes(m.habit));
    if (Math.abs(net) < BIG_BLIND * 5) return undefined;
    if (net < 0 && !wrong) return 'You played that well and still lost. That happens. Keep making the same choices.';
    if (net > 0 && reckless) return 'You won, but you were lucky. Next time it’ll probably cost you.';
    return undefined;
  };

  const over = (): Child => {
    const now = hand();
    const r = round();
    const p = result();
    const end = ended();
    const left = now.finalStacks()[YOU] as number;
    const lines = [...details(r), reveal(r)].filter(Boolean).join(' ');
    const warm = session().warmup;
    return h(
      'div',
      { class: 'stack', 'aria-live': 'polite' },
      end === 'won' ? h('h2', null, `You beat ${playerAt(r, 1).name}!`) : end === 'lost' ? h('h2', null, `${playerAt(r, 1).name} has all your chips`) : null,
      end ? h('p', null, `${outcome(r)}.`) : h('h2', null, outcome(r)),
      lines ? h('p', null, lines) : null,
      praise() ? h('p', { class: 'praise' }, praise()) : null,
      insisted() || !coached ? (p && luck(p) ? h('p', null, luck(p)) : null) : p && netOf(p) < 0 && luck(p) ? h('p', null, luck(p)) : null,
      end === 'won' ? h('p', { class: 'learned' }, playerAt(r, 1).learned) : end === 'lost' ? h('p', null, 'One match is mostly luck. Play again: over a few, the better player comes out ahead.') : null,
      warm === OPENING.length - 1 ? h('p', { class: 'learned' }, `That’s the warm-up. Now the cards are random and it counts: ${DUEL} chips each, and whoever takes them all wins.`) : null,
      !who && short(left) ? h('p', null, `${left ? `You’re down to ${left} chips` : 'You’re out of chips'}, so you’ll buy in again for the next hand.`) : null,
      p && !coached && mistakesIn(p).length ? h('div', { class: 'actions' }, quiet('show', 'See what went wrong', () => { location.hash = `#hand-${p.id}`; })) : null,
    );
  };

  const panel = (): Child => {
    const now = hand();
    const r = round();
    if (looking()) return h('div', { class: 'stack' }, h('div', { class: 'bar-line' }, h('h2', null, 'What beats what'), iconButton('close', 'Close', () => looking.set(false))), orderList(now.board.length && !now.folded[YOU] ? kindOf(score([...now.hole(YOU), ...now.board])) : undefined));
    const seat = about();
    const them = seat === undefined ? null : h('p', { class: 'note about' }, playerAt(r, seat).about);
    if (now.over) return over();
    const lines = story(r);
    const well = praise() ? h('p', { class: 'praise' }, praise()) : null;
    if (now.toAct !== YOU) {
      return h('div', { class: 'stack', 'aria-live': 'polite' }, h('p', { class: 'story' }, lines.length ? lines.slice(-3).map((l) => h('span', null, l)) : h('span', null, 'New hand. The blinds are in.')), well, them);
    }
    const bad = stopped();
    if (bad) {
      const best = verdict(bad.j, bad.action).best.action;
      return h(
        'div',
        { class: 'stack', role: 'alert' },
        h('h2', null, `Wait. ${doing(now, best)} is better`),
        bad.j.toCall && now.board.length ? odds(bad.j, because(now, bad.j, rivalName)) : h('p', null, because(now, bad.j, rivalName)),
        who && now.board.length ? h('p', { class: 'muted' }, playerAt(r, 1).about) : null,
      );
    }
    const j = advice();
    // What costs something to know. Folds, checks and new cards are plain to see on the table.
    const since = lines.slice(lines.findLastIndex((l) => l.startsWith('You ')) + 1).filter((l) => !/ (folds|checks|dealt)$/.test(l));
    const warm = session().warmup;
    const say = warm === undefined ? note()?.text : OPENING[warm]?.say[now.street];
    const draw = coming(now, YOU);
    // Before the flop the price alone misleads, unless it's for everything.
    const priced = now.toCall > 0 && (now.board.length > 0 || now.toCall === now.stacks[YOU]);
    return h(
      'div',
      { class: 'stack' },
      well,
      since.length ? h('p', { class: 'muted' }, `${since.join('. ')}.`) : null,
      h('h2', null, `You have ${holding(now)}`),
      now.board.length ? null : h('p', null, startLine(now)),
      draw ? h('p', null, `${draw.count} cards would make you ${draw.what}.`) : null,
      priced ? (j ? odds(j) : h('p', { class: 'note', role: 'status' }, 'Working out your chances…')) : now.board.length ? h('p', null, j ? standing(j) : '\u00a0') : null,
      say ? h('p', { class: 'say-note' }, say) : null,
      them,
      helping() ? (j ? h('div', { class: 'caption answer' }, h('strong', { class: 'good' }, actionLabel(now, j.best)), h('p', null, because(now, j, rivalName)), likely(r, j)) : h('p', { class: 'note', role: 'status' }, 'Thinking…')) : h('div', { class: 'actions' }, quiet('hint', 'What would you do?', () => { helping.set(true); showAnswer(); })),
    );
  };

  const buttons = (): Child => {
    const now = hand();
    if (looking()) return null;
    if (now.over) {
      const end = ended();
      if (end === 'won') return primary(nextRival ? `Play ${PLAYERS[nextRival].name}` : 'Try the big table', () => { location.hash = nextRival ? `#match-${nextRival}` : '#table'; });
      return primary(end ? 'Play again' : session().warmup === OPENING.length - 1 ? 'Start the match' : 'Next hand', nextHand);
    }
    if (now.toAct !== YOU) return null;
    if (stopped()) return [h('button', { type: 'button', class: 'quiet', onclick: insist }, `${actionLabel(now, stopped()?.action ?? CALL)} anyway`), primary('Choose again', () => stopped.set(undefined))];
    if (sizing()) return sizer(now, (a) => void choose(a), () => sizing.set(false));
    const button = (label: string, means: string, go: () => void) => h('button', { type: 'button', class: 'act', disabled: checking, onclick: go }, h('b', null, label), h('small', null, means));
    return h(
      'div',
      { class: 'acts' },
      now.toCall ? button('Fold', 'give up', () => void choose(FOLD)) : null,
      button(actionLabel(now, CALL), now.toCall ? 'stay in' : 'free', () => void choose(CALL)),
      now.canRaise ? button(now.high ? 'Raise' : 'Bet', now.high ? 'ask for more' : 'make them pay', () => (now.minRaise === now.maxRaise ? void choose(now.maxRaise) : sizing.set(true))) : null,
    );
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || sizing.peek() || stopped.peek() || looking.peek()) return;
    const now = current();
    const mine = now.toAct === YOU;
    if (e.key === 'f' && mine && now.toCall) void choose(FOLD);
    else if (e.key === 'c' && mine) void choose(CALL);
    else if (e.key === 'r' && mine && now.canRaise) sizing.set(true);
    else if (e.key === 'n' && now.over && !ended()) nextHand();
  };
  addEventListener('keydown', onKey);
  onCleanup(() => removeEventListener('keydown', onKey));

  const board = () => {
    const r = round();
    const count = boardOf(r).length;
    const fresh = Math.max(0, count - shownBoard);
    shownBoard = count;
    return felt({ round: r, fresh, reveal: Boolean(who) && handAt(r).over }, (seat) => about.set(about.peek() === seat ? undefined : seat));
  };
  // A new question starts at the top of its panel, not where the last one was left.
  effect(() => {
    round();
    stopped();
    untracked(() => document.querySelector('main')?.scrollTo({ top: 0 }));
  });
  const title = (): string => {
    const s = session();
    return s.warmup !== undefined ? `Warm-up ${s.warmup + 1} of ${OPENING.length}` : who ? `You and ${PLAYERS[who].name}` : `Hand ${s.count}`;
  };
  /** Whose chips are whose, in a match. */
  const tug = (): Child => {
    if (!who || session().warmup !== undefined) return null;
    const now = hand();
    const mine = ((now.over ? now.finalStacks()[YOU] : (now.stacks[YOU] as number) + (now.paid[YOU] as number)) as number) / (DUEL * 2);
    return h('div', { class: 'tug', role: 'img', 'aria-label': `You have ${Math.round(mine * DUEL * 2)} of the ${DUEL * 2} chips` }, h('i', { style: `width:${mine * 100}%` }));
  };
  // Keep the deal before anyone acts, or a reload would deal again.
  save(session.peek());
  carryOn();
  return h(
    'div',
    { class: 'study play' },
    h('div', { class: 'study-head' }, h('div', { class: 'bar-top' }, iconLink('back', 'Leave the table', '#today'), h('h1', null, title), h('span', { class: 'count' }, () => (who && session().warmup === undefined ? `Hand ${session().count}` : '')), iconButton('order', 'What beats what', () => looking.set(!looking.peek()))), tug),
    h('div', { class: 'study-board' }, board),
    h('div', { class: 'study-side' }, panel),
    h('div', { class: 'study-bar' }, buttons),
  );
}
