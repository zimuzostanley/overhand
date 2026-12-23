// What each choice is worth. The coach deals the rest of the hand thousands of
// times, with cards that fit what the others have done, and plays each choice
// to the end against how these players really play.
import { COMBOS, comboOf, DECK, FIRST, SECOND, without, type Card } from './cards.ts';
import { BIG_BLIND, CALL, FOLD, FLOP, Hand, PREFLOP, RIVER, replay, TURN, type Action, type Start } from './hand.ts';
import { decide, STEADY, type Style } from './players.ts';
import { groupsOf, readTable, type Group, type Read } from './reads.ts';
import { draw, seeded, type Random } from './random.ts';
import { strengths, type Strengths } from './strength.ts';

export interface Option {
  readonly action: Action;
  /** Chips gained or lost from here on, on average. Folding is 0. */
  readonly worth: number;
  /** How far `worth` could be off, compared with the best option. */
  readonly doubt: number;
  /** For a bet or raise: how often everyone folds to it. */
  readonly folds?: number;
  /** For a bet or raise: chance of winning when someone calls. */
  readonly called?: number;
}

export interface Judgement {
  readonly options: readonly Option[];
  /** The one to recommend: worth the most, or as good as that and simpler. */
  readonly best: Action;
  /** Chance of winning if everyone stayed to the end. Shared pots count in part. */
  readonly chance: number;
  /** Share of the final pot you must pay to call: win more often than this and a call pays. */
  readonly price: number;
  readonly toCall: number;
  readonly pot: number;
  /** Players still in, counting you. */
  readonly players: number;
  readonly reads: readonly { readonly seat: number; readonly groups: readonly Group[] }[];
  /** For the flop and turn: how far each unseen next card moves your chance. */
  readonly next?: readonly { readonly card: Card; readonly change: number }[];
}

const DEALS = 8000;
const RUNOUTS = 400;

/** Picks holdings as often as a read says they come up. */
function sampler(read: Read): (random: Random) => number {
  const sum = new Float64Array(COMBOS);
  let at = 0;
  for (let i = 0; i < COMBOS; i++) sum[i] = at += read[i] as number;
  return (random) => {
    const x = random() * at;
    let [lo, hi] = [0, COMBOS - 1];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((sum[mid] as number) > x) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  };
}

/** The sizes worth thinking about: half the pot, the whole pot, and all of it when that's close. */
export function choices(hand: Hand): Action[] {
  const out: Action[] = hand.toCall > 0 ? [FOLD, CALL] : [CALL];
  if (!hand.canRaise) return out;
  const { minRaise, maxRaise } = hand;
  const fit = (to: number) => Math.max(minRaise, Math.min(maxRaise, Math.round(to)));
  const sizes = hand.street === PREFLOP
    ? hand.high > BIG_BLIND ? [hand.high * 3 + Math.max(0, hand.pot - hand.high - 3)] : [6 + hand.pot - 3, 10 + hand.pot - 3]
    : hand.high > 0 ? [hand.high * 3] : [hand.pot / 2, hand.pot];
  const raises = new Set(sizes.map(fit).map((to) => (to > maxRaise * 0.65 ? maxRaise : to)));
  if (maxRaise <= hand.pot * 1.5 + hand.high) raises.add(maxRaise);
  return [...out, ...raises];
}

interface Deal {
  /** Which run of middle cards it belongs to. */
  readonly run: number;
  readonly cards: Card[];
  readonly tables: readonly Strengths[];
  readonly seed: number;
}

function deals(hand: Hand, me: number, reads: readonly (Read | undefined)[], random: Random): Deal[] {
  const seen = [...hand.hole(me), ...hand.board];
  const unseen = without(seen);
  const board = hand.board;
  const pick = reads.map((r) => r && sampler(r));
  const out: Deal[] = [];
  const runouts = hand.street === RIVER ? 1 : hand.street === TURN ? unseen.length : RUNOUTS;
  for (let r = 0; r < runouts; r++) {
    const rest = hand.street === TURN ? [unseen[r] as Card] : draw(unseen, 5 - board.length, random);
    const middle = [...board, ...rest];
    const tables = [3, 4, 5].map((n) => (n < board.length ? undefined : strengths(middle.slice(0, n)))) as Strengths[];
    for (let k = 0; k < DEALS / runouts; k++) {
      const used = new Uint8Array(52);
      for (const c of [...seen, ...rest]) used[c] = 1;
      const cards: Card[] = new Array<Card>(hand.size * 2).fill(0);
      [cards[me * 2], cards[me * 2 + 1]] = hand.hole(me);
      let fits = true;
      for (let seat = 0; seat < hand.size && fits; seat++) {
        const from = pick[seat];
        if (!from) continue;
        let i = -1;
        for (let tries = 0; tries < 40; tries++) {
          const c = from(random);
          if (!used[FIRST[c] as number] && !used[SECOND[c] as number]) {
            i = c;
            break;
          }
        }
        if (i < 0) {
          fits = false;
          break;
        }
        cards[seat * 2] = FIRST[i] as number;
        cards[seat * 2 + 1] = SECOND[i] as number;
        used[FIRST[i] as number] = used[SECOND[i] as number] = 1;
      }
      if (fits) out.push({ run: runouts === 1 ? out.length : r, cards: [...cards, ...middle], tables, seed: Math.floor(random() * 2 ** 32) });
    }
  }
  return out;
}

const river = (d: Deal): Strengths => d.tables[2] as Strengths;
const scoresOf = (hand: Hand, d: Deal): number[] => hand.stacks.map((_, i) => (hand.folded[i] ? -1 : (river(d).score[comboOf(...hand.hole(i))] as number)));

/** Your part of the pot among those still in: 1, 0, or a share. */
function share(hand: Hand, me: number, d: Deal): number {
  const s = scoresOf(hand, d);
  const best = Math.max(...s);
  return s[me] === best ? 1 / s.filter((x) => x === best).length : 0;
}

export interface Question {
  readonly start: Start;
  readonly actions: readonly Action[];
  readonly styles: readonly (Style | undefined)[];
  /** A size of the reader's own to weigh as well. */
  readonly also?: Action;
}

export function judge({ start, actions, styles, also }: Question): Judgement {
  const hand = replay(start, actions);
  const me = hand.toAct;
  // Only what you can see goes in: the cards still hidden mustn't sway the answer.
  const random = seeded([...hand.hole(me), ...hand.board, start.button, ...actions].reduce((a, c) => (a * 31 + c) | 0, 7));
  const reads = readTable(start, actions, styles, me);
  const all = deals(hand, me, reads, random);
  const before = hand.stacks[me] as number;
  const actionsToTry = choices(hand);
  if (also !== undefined && !actionsToTry.includes(also)) actionsToTry.push(also);

  const results = actionsToTry.map((action) => {
    const gains = new Float64Array(all.length);
    let folds = 0;
    let called = 0;
    let calledShare = 0;
    if (action !== FOLD) {
      all.forEach((d, i) => {
        const h = new Hand(hand, d.cards);
        const r = seeded(d.seed);
        h.act(action);
        let counted = action === CALL;
        while (!h.over) {
          if (!counted && h.street !== hand.street) {
            counted = true;
            called++;
            calledShare += share(h, me, d);
          }
          const style = h.toAct === me ? STEADY : (styles[h.toAct] as Style);
          h.act(decide(h, style, h.street === PREFLOP ? undefined : d.tables[h.street - 1], r));
        }
        if (!counted) {
          if (h.live === 1 && !h.folded[me]) folds++;
          else {
            called++;
            calledShare += h.folded[me] ? 0 : share(h, me, d);
          }
        }
        gains[i] = (h.finalStacks(h.live > 1 ? scoresOf(h, d) : undefined)[me] as number) - before;
      });
    }
    const average = gains.reduce((a, b) => a + b, 0) / all.length;
    // After a check you can always fold, so it can't be worth less than nothing.
    const worth = action === CALL && !hand.toCall ? Math.max(0, average) : average;
    return { action, gains, worth, ...(action > 0 ? { folds: folds / all.length, called: called ? calledShare / called : 0 } : {}) };
  });

  const top = results.reduce((a, b) => (b.worth > a.worth ? b : a));
  const options = results.map(({ gains, ...o }): Option => {
    // Deals that share their middle cards rise and fall together, so they count as one.
    const runs = new Map<number, number>();
    const gap = top.gains.reduce((a, g, i) => a + g - (gains[i] as number), 0) / gains.length;
    all.forEach((d, i) => runs.set(d.run, (runs.get(d.run) ?? 0) + (top.gains[i] as number) - (gains[i] as number) - gap));
    let sum = 0;
    for (const x of runs.values()) sum += x * x;
    return { ...o, doubt: Math.sqrt(sum) / gains.length };
  });

  const best = recommend(options, hand);

  let chance = 0;
  const showsNext = hand.street === FLOP || hand.street === TURN;
  for (const d of all) chance += share(new Hand(hand, d.cards), me, d) / all.length;
  const { toCall, pot } = hand;
  // Someone who hasn't acted could have anything, which isn't worth saying.
  const spoken = new Set<number>();
  const past = new Hand(start);
  for (const a of actions) {
    spoken.add(past.toAct);
    past.act(a);
  }
  return {
    options,
    best,
    chance,
    price: toCall / (pot + toCall),
    toCall,
    pot,
    players: hand.live,
    reads: reads.flatMap((r, seat) => (r && spoken.has(seat) ? [{ seat, groups: groupsOf(r, hand.board) }] : [])),
    ...(showsNext ? { next: nextCards(hand, me, reads, random) } : {}),
  };
}

/** Your chance after each card that could come next, less what it is on average. */
function nextCards(hand: Hand, me: number, reads: readonly (Read | undefined)[], random: Random): { card: Card; change: number }[] {
  const hole = hand.hole(me);
  const mine = comboOf(...hole);
  const seen = [...hole, ...hand.board];
  const chanceOn = (board: readonly Card[]): number => {
    const { score } = strengths(board);
    const target = score[mine] as number;
    let all = 1;
    for (const read of reads) {
      if (!read) continue;
      let [win, sum] = [0, 0];
      for (let i = 0; i < COMBOS; i++) {
        const w = read[i] as number;
        const s = score[i] as number;
        if (!w || s < 0) continue;
        sum += w;
        win += s < target ? w : s === target ? w / 2 : 0;
      }
      if (sum) all *= win / sum;
    }
    return all;
  };
  const after = DECK.filter((c) => !seen.includes(c)).map((card) => {
    const board = [...hand.board, card];
    if (board.length === 5) return { card, chance: chanceOn(board) };
    // The river is still to come, so try a spread of those too.
    const rivers = draw(without([...seen, card]), 10, random);
    return { card, chance: rivers.reduce((sum, r) => sum + chanceOn([...board, r]), 0) / rivers.length };
  });
  const usual = after.reduce((a, b) => a + b.chance, 0) / after.length;
  return after.map(({ card, chance }) => ({ card, change: chance - usual }));
}

/**
 * When two choices are as good as each other, a beginner is better off with the
 * plainer one: fold before the flop, raise rather than limp in, and after the
 * flop whatever puts less at risk.
 */
function recommend(options: readonly Option[], hand: Hand): Action {
  const top = Math.max(...options.map((o) => o.worth));
  const close = options.filter((o) => top - o.worth <= Math.max(0.5, Math.min(3, 1.5 * o.doubt)));
  const opening = hand.street === PREFLOP && hand.high === BIG_BLIND;
  const has = (test: (a: Action) => boolean) => close.filter((o) => test(o.action)).sort((a, b) => a.action - b.action)[0]?.action;
  // With strong cards, raising first in is right even when a trap would do as well against this table.
  const raise = opening ? options.filter((o) => o.action > 0 && top - o.worth <= Math.max(0.5, top * 0.2)).sort((a, b) => b.worth - a.worth)[0]?.action : has((a) => a > 0);
  return has((a) => a === FOLD) ?? (opening ? raise : undefined) ?? has((a) => a === CALL) ?? raise ?? CALL;
}

/** The option that was taken, and what it cost next to the best one. */
export function verdict(j: Judgement, action: Action): { readonly best: Option; readonly taken: Option; readonly cost: number; readonly mistake: boolean } {
  const best = j.options.find((o) => o.action === j.best) as Option;
  const taken = j.options.find((o) => o.action === action) ?? best;
  const cost = Math.max(0, best.worth - taken.worth);
  // A raise of another size has to miss by a lot: raising was the point.
  const size = best.action > 0 && taken.action > 0 ? best.worth * 0.25 : 0;
  // Only call it a mistake when it's both sizeable and beyond doubt.
  return { best, taken, cost, mistake: cost > Math.max(0.6, size, Math.min(6, (j.pot + j.toCall) * 0.07)) && cost > 3 * taken.doubt };
}
