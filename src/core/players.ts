// How the computer players decide. Each looks only at its own cards and the
// table. The same code answers "how often would they do that with this hand?",
// which is how the coach works out what they could be holding.
import { comboOf } from './cards.ts';
import { CALL, DUEL, FOLD, FLOP, PREFLOP, RIVER, type Action, type Hand } from './hand.ts';
import type { Random } from './random.ts';
import { PREFLOP_RANK, type Strengths } from './strength.ts';

export interface Style {
  /** Share of hands worth playing at a full table. */
  readonly loose: number;
  /** How readily good cards are bet and raised. */
  readonly bold: number;
  /** How often nothing is bet as if it were something. */
  readonly bluff: number;
  /** How hard to push off a hand: above 0 calls more, below folds more. */
  readonly sticky: number;
}

export interface Player {
  readonly name: string;
  /** The same in a few words, for a list. */
  readonly short: string;
  /** What they do. What to do about it is for the reader to find. */
  readonly about: string;
  /** What beating them teaches. */
  readonly learned: string;
  readonly style: Style;
  /** What each side starts a match with. */
  readonly chips: number;
}

export const PLAYERS = {
  robin: { name: 'Robin', short: 'Calls almost anything', about: 'Robin calls with almost anything and hardly ever folds.', learned: 'When someone won’t fold, bet your good cards and never bluff.', style: { loose: 0.6, bold: 0.2, bluff: 0.02, sticky: 0.42 }, chips: DUEL },
  noor: { name: 'Noor', short: 'Waits for good cards', about: 'Noor waits for good cards, and hardly ever bets without them.', learned: 'When a careful player bets, they usually have it. Without something strong yourself, let go.', style: { loose: 0.17, bold: 0.6, bluff: 0.02, sticky: -0.05 }, chips: DUEL },
  kit: { name: 'Kit', short: 'Often bets with nothing', about: 'Kit bets and raises all the time, often with nothing.', learned: 'When someone bets with anything, don’t wait for a great hand. Call with a fair one, and let them bluff.', style: { loose: 0.45, bold: 0.95, bluff: 0.75, sticky: 0.02 }, chips: 60 },
  alex: { name: 'Alex', short: 'Gives up easily', about: 'Alex likes to see the flop, then gives up without a good hand.', learned: 'When someone gives up easily, bet, even with nothing.', style: { loose: 0.42, bold: 0.35, bluff: 0.05, sticky: -0.24 }, chips: DUEL },
  sam: { name: 'Sam', short: 'Solid, bluffs a little', about: 'Sam plays good cards, bets them, and mixes in a few bluffs.', learned: 'Against someone solid, think about the price and pick your moments.', style: { loose: 0.26, bold: 0.7, bluff: 0.16, sticky: 0 }, chips: DUEL },
} as const satisfies Record<string, Player>;
export type PlayerId = keyof typeof PLAYERS;

/** Plays the reader's seat when the coach looks ahead: sensible, nothing fancy. */
export const STEADY: Style = { loose: 0.26, bold: 0.7, bluff: 0.12, sticky: 0 };

/** Someone real, on their own phone. Nothing's known about how they play. */
export const FRIEND: Player = { name: 'Friend', short: '', about: '', learned: '', style: STEADY, chips: DUEL };

/** What the player to act can see, apart from their cards. */
export interface Spot {
  readonly street: number;
  readonly players: number;
  readonly seats: number;
  readonly blind: number;
  readonly toCall: number;
  readonly pot: number;
  readonly canRaise: boolean;
  readonly raised: boolean;
  /** Players still to act after this one, before the flop. */
  readonly behind: number;
}

export function spotOf(hand: Hand): Spot {
  let behind = 0;
  if (hand.street === PREFLOP) {
    for (let i = (hand.toAct + 1) % hand.size; i !== (hand.bigBlind + 1) % hand.size; i = (i + 1) % hand.size) if (!hand.folded[i]) behind++;
  }
  return {
    street: hand.street,
    players: hand.live,
    seats: hand.size,
    blind: hand.blind,
    toCall: hand.toCall,
    pot: hand.pot,
    canRaise: hand.canRaise,
    raised: hand.street === PREFLOP ? hand.high > hand.blind : hand.high > 0,
    behind,
  };
}

/** Rises from 0 to 1 around `at`. */
const above = (x: number, at: number, width: number): number => 1 / (1 + Math.exp((at - x) / width));

/** Chances of folding and of raising, written to `out`; what's left is a check or call. */
export function lean(spot: Spot, style: Style, rank: number, outs: number, out: Float64Array): void {
  let fold = 0;
  let raise = 0;
  if (spot.street === PREFLOP) {
    // Fewer players means more hands are worth playing; so does acting late.
    const crowd = spot.seats === 2 ? 2.6 : 1 + (6 - spot.seats) * 0.17;
    const late = 1.25 - 0.09 * spot.behind;
    const share = 1 - (1 - style.loose) ** (crowd * late);
    if (!spot.raised) {
      // One-on-one the cheap look is worth it with nearly anything, even to someone careful.
      const cheap = spot.seats === 2 ? 1 - (1 - style.loose) ** (9 * late) : share;
      fold = spot.toCall ? 1 - above(rank, 1 - cheap, 0.03) : 0;
      raise = above(rank, 1 - share * (0.25 + 0.65 * style.bold), 0.04) * (0.3 + 0.7 * style.bold);
    } else {
      const price = spot.toCall / (spot.pot + spot.toCall);
      // Giving up easily is for after the flop: paying to see one is a matter of how many hands someone likes.
      const keep = share * (0.95 + 2.5 * Math.max(0, style.sticky)) * (1 + Math.max(0, 0.33 - price) * 1.8) / (1 + spot.toCall / spot.blind / 11);
      fold = 1 - above(rank, 1 - keep, 0.02);
      raise = above(rank, 1 - keep * (0.08 + 0.25 * style.bold), 0.02) * (0.3 + 0.6 * style.bold);
    }
  } else {
    // Each extra opponent is one more hand to beat.
    const made = rank ** (1 + 0.6 * (spot.players - 2));
    const draw = spot.street === RIVER ? 0 : outs * (spot.street === FLOP ? 0.038 : 0.021);
    const worth = made + (1 - made) * draw;
    if (!spot.raised) {
      const value = above(made, 0.68, 0.05) * (0.3 + 0.65 * style.bold);
      const nothing = (style.bluff * (1 - made) * (1 + 3 * draw) * 3) / spot.players;
      raise = value + (1 - value) * Math.min(0.9, nothing);
    } else {
      const price = spot.toCall / (spot.pot + spot.toCall);
      // People need more to call a bet that hurts than one that merely has the same price.
      const hurt = Math.min(1, spot.toCall / 100) * (0.22 - style.sticky * 0.6);
      fold = 1 - above(worth, Math.min(0.97, 1.85 * price - 0.06 + 0.04 * spot.street - style.sticky + hurt), 0.04);
      raise = above(made, 0.93, 0.02) * (0.2 + 0.7 * style.bold) + style.bluff * 0.3 * (draw + 0.1);
    }
  }
  if (!spot.canRaise) raise = 0;
  // Nobody is perfectly predictable.
  fold = spot.toCall ? Math.min(0.995, Math.max(0.005, fold)) : 0;
  raise = Math.min(raise, 1 - fold);
  out[0] = fold;
  out[1] = raise;
}

const out = new Float64Array(2);

/** How big a bet or raise. Never depends on the cards, so it gives nothing away. */
function sizeOf(hand: Hand, random: Random): number {
  let to: number;
  if (hand.street === PREFLOP) {
    const callers = Math.max(0, hand.pot / hand.blind - 1.5);
    to = hand.high > hand.blind ? hand.high * (2.6 + random() * 0.8) : hand.blind * (2.5 + random() * 1.5 + callers);
  } else if (hand.high === 0) to = hand.pot * (0.4 + random() * 0.6);
  else to = hand.high + (hand.pot + hand.toCall) * (0.6 + random() * 0.4);
  to = Math.round(to);
  // A raise that leaves next to nothing behind may as well be everything.
  if (to > hand.maxRaise * 0.65) return hand.maxRaise;
  return Math.max(hand.minRaise, to);
}

export function decide(hand: Hand, style: Style, table: Strengths | undefined, random: Random): Action {
  const [a, b] = hand.hole(hand.toAct);
  const i = comboOf(a, b);
  lean(spotOf(hand), style, (table?.rank ?? PREFLOP_RANK)[i] as number, table?.outs[i] ?? 0, out);
  const r = random();
  if (r < (out[0] as number)) return FOLD;
  return r < (out[0] as number) + (out[1] as number) ? sizeOf(hand, random) : CALL;
}
