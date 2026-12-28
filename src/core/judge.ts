// What each choice is worth. The coach deals the rest of the hand thousands of
// times, with cards that fit what the others have done, and plays each choice
// to the end against how these players really play.
import { COMBOS, comboOf, FIRST, SECOND, without, type Card } from './cards.ts';
import { CALL, FOLD, Hand, PREFLOP, RIVER, replay, TURN, type Action, type Start } from './hand.ts';
import { score } from './evaluate.ts';
import { coming } from './outs.ts';
import { decide, lean, spotOf, STEADY, type Style } from './players.ts';
import { readTable, type Read } from './reads.ts';
import { draw, seeded, type Random } from './random.ts';
import { PREFLOP_RANK, strengths, type Strengths } from './strength.ts';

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
  /** For a bet or raise: ahead even when someone calls, so it's for more chips and not a bluff. */
  readonly strong?: boolean;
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
  /** What you've put in this round. */
  readonly already: number;
  /** Players still in, counting you. */
  readonly players: number;
  /** The part of that chance where you're ahead already, and not waiting for a card. Hands kept from before this was worked out don't have it. */
  readonly held?: number;
  /** How often calling means facing another bet later. */
  readonly again?: number;
  /** Before the flop at a full table, with cards a solid player would fold. */
  readonly loose: boolean;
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

/** The usual sizes: three big blinds and one more for each caller, three times a bet, or half to all of the pot. */
export function sizes(hand: Hand): number[] {
  const { minRaise, maxRaise, pot, high } = hand;
  const fit = (to: number) => Math.max(minRaise, Math.min(maxRaise, Math.round(to)));
  if (hand.street === PREFLOP) return [fit(high * 3 + Math.max(0, pot - high - hand.blind / 2))];
  return (high > 0 ? [high * 3] : [pot / 2, pot]).map(fit);
}

/** What's worth thinking about: the usual sizes, and all of it when that's close. */
export function choices(hand: Hand): Action[] {
  const out: Action[] = hand.toCall > 0 ? [FOLD, CALL] : [CALL];
  if (!hand.canRaise) return out;
  const { maxRaise } = hand;
  const raises = new Set(sizes(hand).map((to) => (to > maxRaise * 0.65 ? maxRaise : to)));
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

/** Your chance with everyone's cards face up: what's left of an all-in. */
export function equity(holes: readonly (readonly Card[])[], board: readonly Card[], me = 0): number {
  const left = without([...holes.flat(), ...board]);
  const random = seeded(board.reduce((a, c) => a * 53 + c, 7));
  const need = 5 - board.length;
  const each = need === 1 ? left.map((c) => [c]) : Array.from({ length: need ? 3000 : 1 }, () => draw(left, need, random));
  let won = 0;
  for (const rest of each) {
    const all = holes.map((h) => score([...h, ...board, ...rest]));
    const best = Math.max(...all);
    if (all[me] === best) won += 1 / all.filter((x) => x === best).length;
  }
  return won / each.length;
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
  /** The styles are a guess, because the others are real people. */
  readonly guess?: boolean;
  /** A size of the reader's own to weigh as well. */
  readonly also?: Action;
}

export function judge({ start, actions, styles, guess = false, also }: Question): Judgement {
  const hand = replay(start, actions);
  const me = hand.toAct;
  // Only what you can see goes in: the cards still hidden mustn't sway the answer.
  const random = seeded([...hand.hole(me), ...hand.board, start.button, ...actions].reduce((a, c) => (a * 31 + c) | 0, 7));
  const reads = readTable(start, actions, styles, me);
  const all = deals(hand, me, reads, random);
  const before = hand.stacks[me] as number;
  // Someone who bluffs a lot has to be called more, later on as well as now.
  const bluffs = Math.max(0, ...styles.map((s, i) => (s && !hand.folded[i] ? s.bluff : 0)));
  const sensible: Style = { ...STEADY, sticky: bluffs / 4 };
  const actionsToTry = choices(hand);
  if (also !== undefined && !actionsToTry.includes(also)) actionsToTry.push(also);

  const results = actionsToTry.map((action) => {
    const gains = new Float64Array(all.length);
    let folds = 0;
    let called = 0;
    let calledShare = 0;
    let more = 0;
    if (action !== FOLD) {
      all.forEach((d, i) => {
        const h = new Hand(hand, d.cards);
        const r = seeded(d.seed);
        h.act(action);
        let counted = action === CALL;
        let asked = false;
        while (!h.over) {
          if (!counted && h.street !== hand.street) {
            counted = true;
            called++;
            calledShare += share(h, me, d);
          }
          asked ||= h.toAct === me && h.toCall > 0;
          const style = h.toAct === me ? sensible : (styles[h.toAct] as Style);
          h.act(decide(h, style, h.street === PREFLOP ? undefined : d.tables[h.street - 1], r));
        }
        if (asked) more++;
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
    // You can always fold later, so a call can't lose more than it costs, nor a check anything.
    const worth = action === CALL ? Math.max(-hand.toCall, average) : average;
    return { action, gains, worth, again: more / all.length, ...(action > 0 ? { folds: folds / all.length, called: called ? calledShare / called : 0, strong: called > 0 && calledShare / called >= (hand.street === PREFLOP && hand.live > 2 ? 0.4 : 0.5) } : {}) };
  });

  const top = results.reduce((a, b) => (b.worth > a.worth ? b : a));
  const options = results.map(({ gains, again: _, ...o }): Option => {
    // Deals that share their middle cards rise and fall together, so they count as one.
    const runs = new Map<number, number>();
    const gap = top.gains.reduce((a, g, i) => a + g - (gains[i] as number), 0) / gains.length;
    all.forEach((d, i) => runs.set(d.run, (runs.get(d.run) ?? 0) + (top.gains[i] as number) - (gains[i] as number) - gap));
    let sum = 0;
    for (const x of runs.values()) sum += x * x;
    return { ...o, doubt: Math.sqrt(sum) / gains.length };
  });

  let chance = 0;
  let held = 0;
  for (const d of all) {
    const h = new Hand(hand, d.cards);
    const x = share(h, me, d) / all.length;
    chance += x;
    const now = d.tables[hand.board.length - 3]?.score;
    const at = (i: number) => now?.[comboOf(...h.hole(i))] as number;
    if (now && hand.stacks.every((_, i) => hand.folded[i] || at(i) <= at(me))) held += x;
  }
  const { toCall, pot } = hand;
  // A size of the reader's own is weighed, never recommended.
  const usual = new Set(choices(hand));
  const best = recommend(options.filter((o) => usual.has(o.action)), hand, chance, guess);
  return {
    options,
    best,
    chance,
    ...(hand.board.length ? { held } : {}),
    again: results.find((o) => o.action === CALL)?.again ?? 0,
    price: toCall / (pot + toCall),
    toCall,
    pot,
    already: hand.bets[me] as number,
    players: hand.live,
    loose: foldsAtATable(hand),
  };
}

/** Hands kept from before this was worked out don't have it. */
export const strong = (o: Option): boolean => o.strong ?? (o.called ?? 0) >= 0.5;

/** With a full table, most hands are folds, whatever could be squeezed out of these particular players. */
export function foldsAtATable(hand: Hand): boolean {
  // Once everyone else has folded to the blinds, it's as good as one-on-one.
  if (hand.size === 2 || hand.street !== PREFLOP || !hand.toCall || (hand.live === 2 && hand.high === hand.blind)) return false;
  return passes(hand, PREFLOP_RANK[comboOf(...hand.hole(hand.toAct))] as number);
}

const passes = (hand: Hand, rank: number): boolean => {
  const out = new Float64Array(2);
  lean(spotOf(hand), STEADY, rank, 0, out);
  return (out[0] as number) > 0.5;
};

/** The share of starting hands yours has to beat to be worth playing at a full table, from here. */
export function worthPlaying(hand: Hand): number {
  let [low, high] = [0, 1];
  for (let i = 0; i < 20; i++) {
    const middle = (low + high) / 2;
    if (passes(hand, middle)) low = middle;
    else high = middle;
  }
  return high;
}

/** What a bluff has to win outright to pay for itself: how often they must fold. */
export const enough = (j: Pick<Judgement, 'already' | 'pot'>, action: Action): number => (action - j.already) / (action - j.already + j.pot);

/** What a call has to make to be worth it. Early on a raise has to be paid for clearly, since weak cards are hard to play well afterwards. */
const edge = (hand: Hand): number => (hand.street === PREFLOP && hand.high > hand.blind ? hand.blind / 2 : 0);

/**
 * How often you must win for a call to beat folding. The price alone leaves out
 * the later bets: they make a weak hand need more, and a card that would win a
 * big pot need less.
 */
export function needed(hand: Hand, j: Judgement): number {
  const call = j.options.find((o) => o.action === CALL)?.worth ?? 0;
  const real = Math.max(0, Math.min(1, j.chance - (call - edge(hand)) / (j.pot + j.toCall)));
  return real > j.price || (j.chance < j.price && (hand.street === PREFLOP || coming(hand, hand.toAct))) ? real : j.price;
}

/**
 * When two choices are as good as each other, a beginner is better off with the
 * plainer one: raise rather than limp in, bet what's strong, and otherwise
 * whatever puts less at risk.
 */
function recommend(all: readonly Option[], hand: Hand, chance: number, guess: boolean): Action {
  if (foldsAtATable(hand)) return FOLD;
  const early = hand.street === PREFLOP;
  // First in at a full table, cards worth playing are worth a raise. Who's still to act makes the sums too rough to argue with that.
  const first = early && hand.live > 2 && hand.toCall > 0 && hand.high === hand.blind ? all.find((o) => o.action > 0) : undefined;
  if (first) return first.action;
  const priced = chance >= hand.toCall / (hand.pot + hand.toCall);
  const spot = { already: hand.bets[hand.toAct] as number, pot: hand.pot };
  const plain = Math.max(...all.filter((o) => o.action <= 0).map((o) => o.worth));
  const options = all.filter((o) => {
    if (o.action > 0) {
      if (strong(o)) return true;
      const folds = o.folds ?? 0;
      if (early) return hand.high === hand.blind && folds >= 0.2;
      // A bluff has to work by itself. With nobody in yet, cards to come that would rescue it will do. At a bet it has to be clearly the best there is, against someone known to fold.
      const pays = folds > enough(spot, o.action);
      return hand.high ? !guess && pays && o.worth > plain + 0.5 : pays || (folds >= 0.2 && coming(hand, hand.toAct) !== undefined);
    }
    // Nor is it worth paying too much without cards to come that would win it.
    return o.action !== CALL || !hand.toCall || priced || early || coming(hand, hand.toAct) !== undefined;
  });
  // Anything that makes more than folding beats it.
  const good = hand.toCall ? options.filter((o) => o.worth > (o.action > 0 ? 0 : edge(hand)) && o.action !== FOLD) : options;
  if (!good.length) return FOLD;
  const top = Math.max(...good.map((o) => o.worth));
  const close = good.filter((o) => top - o.worth <= Math.max(0.5, Math.min(3, 1.5 * o.doubt)));
  const opening = early && hand.high === hand.blind && hand.toCall > 0;
  const has = (test: (o: Option) => boolean) => close.filter(test).sort((a, b) => a.action - b.action)[0]?.action;
  // With strong cards, raising first in is right even when a trap would do as well against this table.
  const raise = opening ? good.filter((o) => o.action > 0 && top - o.worth <= Math.max(0.5, top * 0.2)).sort((a, b) => b.worth - a.worth)[0]?.action : has((o) => o.action > 0);
  const bet = !early && !hand.toCall ? has((o) => o.action > 0 && strong(o)) : undefined;
  return (opening ? raise : undefined) ?? bet ?? has((o) => o.action === CALL) ?? raise ?? CALL;
}

export interface Verdict {
  readonly best: Option;
  readonly taken: Option;
  readonly cost: number;
  /** Worth stopping someone for. */
  readonly mistake: boolean;
  /** Not a mistake, but the best choice makes clearly more. */
  readonly missed: boolean;
  /** Far more chips than the job needs. */
  readonly oversized: boolean;
}

/** The option that was taken, and what it cost next to the best one. */
export function verdict(j: Judgement, action: Action): Verdict {
  const top = j.options.find((o) => o.action === j.best) as Option;
  const taken = j.options.find((o) => o.action === action) ?? top;
  const behind = (o: Option) => o.worth - taken.worth;
  const least = Math.max(1, Math.min(j.players === 2 ? 4 : 8, (j.pot + j.toCall) * 0.1));
  // Only when it's both sizeable and beyond doubt.
  const clearly = (cost: number, from = least) => cost > from && cost > 3 * taken.doubt;
  const ahead = strong(taken);

  const risk = (o: Option) => o.action - j.already;
  const usual = Math.min(...j.options.filter((o) => o.action > 0 && o !== taken).map(risk));
  const oversized = taken.action > 0 && risk(taken) > 2 * j.pot && risk(taken) > 2.5 * usual && usual < Infinity && (!ahead || behind(top) > 0);

  // Not bluffing is never a mistake, so when a bluff is best the choice is held against the best of the rest.
  const bluff = top.action > 0 && !strong(top);
  const plain = j.options.filter((o) => o.action <= 0).reduce((a, b) => (b.worth > a.worth ? b : a));
  const fair = bluff && taken.action <= 0 ? plain : top;
  // What later bets will cost is rough, so when the price alone says call, it's advised against but never stopped.
  const cheap = taken.action === CALL && j.toCall > 0 && fair.action === FOLD && !j.loose && j.chance >= j.price;
  let wrong = false;
  if (taken.action > 0) wrong = !ahead && top.action <= 0 && clearly(behind(top));
  else if (fair !== taken && !cheap) {
    // Paying far too much is wrong however the cards might fall. Checking a good hand has to cost something real.
    const dear = taken.action === CALL && j.toCall > 0 && fair.action === FOLD && !j.loose && j.chance < j.price - 0.08 && behind(fair) > least;
    wrong = dear || clearly(behind(fair), taken.action === CALL && !j.toCall ? Math.max(2, least) : least);
  }
  const mistake = oversized || wrong;
  const best = mistake && !oversized ? fair : top;
  const cost = Math.max(0, behind(best));
  return { best, taken, cost, mistake, missed: !mistake && clearly(cost), oversized };
}
