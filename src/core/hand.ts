// No-limit Texas hold'em, one hand at a time. The table, the computer players
// and the coach's look ahead all run on this one set of rules.
import type { Card } from './cards.ts';
import { score } from './evaluate.ts';

export const BIG_BLIND = 2;
export const BUY_IN = 200;
/** What each side starts a one-on-one match with. */
export const DUEL = 40;

/** Hands before the blinds double in a match, so that it can't go on for ever. */
const DOUBLING = 10;
/** The big blind in the nth hand of a match. */
export const blindAt = (count: number, every = DOUBLING): number => BIG_BLIND * 2 ** Math.floor((count - 1) / every);

/** An action is a number: FOLD, CALL (a check when it's free), or the total to raise to. */
export type Action = number;
export const FOLD = -1;
export const CALL = 0;

export const PREFLOP = 0;
export const FLOP = 1;
export const TURN = 2;
export const RIVER = 3;
export const OVER = 4;

/** Everything that decides a hand before anyone acts. */
export interface Start {
  readonly stacks: readonly number[];
  readonly button: number;
  /** The big blind, when it isn't the usual 2. The small one is half of it. */
  readonly blind?: number;
  /** Two for each seat, then the five in the middle. */
  readonly cards: readonly Card[];
}

export interface Pot {
  readonly amount: number;
  readonly winners: readonly number[];
}

export class Hand {
  readonly stacks: number[];
  readonly button: number;
  readonly cards: readonly Card[];
  /** Chips in front of each seat this street. */
  readonly bets: number[];
  /** Chips each seat has put in altogether. */
  readonly paid: number[];
  readonly folded: boolean[];
  private readonly acted: boolean[];
  street = PREFLOP;
  toAct = -1;
  high: number;
  private step: number;
  /** The big blind. */
  readonly blind: number;

  constructor(from: Start | Hand, cards: readonly Card[] = from.cards) {
    this.cards = cards;
    this.button = from.button;
    this.high = this.step = this.blind = from.blind ?? BIG_BLIND;
    this.stacks = [...from.stacks];
    if (from instanceof Hand) {
      this.bets = [...from.bets];
      this.paid = [...from.paid];
      this.folded = [...from.folded];
      this.acted = [...from.acted];
      this.street = from.street;
      this.toAct = from.toAct;
      this.high = from.high;
      this.step = from.step;
      return;
    }
    const n = this.stacks.length;
    this.bets = this.stacks.map(() => 0);
    this.paid = this.stacks.map(() => 0);
    this.folded = this.stacks.map(() => false);
    this.acted = this.stacks.map(() => false);
    this.pay(this.smallBlind, this.blind / 2);
    this.pay(this.bigBlind, this.blind);
    this.toAct = this.bigBlind;
    this.advance();
    if (n < 2) throw new Error('A hand needs two players');
  }

  get size(): number {
    return this.stacks.length;
  }
  /** With two players the button posts the small blind. */
  get smallBlind(): number {
    return this.size === 2 ? this.button : (this.button + 1) % this.size;
  }
  get bigBlind(): number {
    return (this.smallBlind + 1) % this.size;
  }
  get pot(): number {
    let sum = 0;
    for (const p of this.paid) sum += p;
    return sum;
  }
  /** Chips at the end that nobody matched. They go straight back. */
  get unmatched(): number {
    if (!this.over) return 0;
    const [first = 0, second = 0] = [...this.paid].sort((a, b) => b - a);
    return first - second;
  }
  get over(): boolean {
    return this.street === OVER;
  }
  hole(seat: number): [Card, Card] {
    return [this.cards[seat * 2] as Card, this.cards[seat * 2 + 1] as Card];
  }
  get board(): Card[] {
    const count = this.street === PREFLOP ? 0 : Math.min(5, this.street + 2);
    return this.cards.slice(this.size * 2, this.size * 2 + count);
  }
  /** Seats that can still win. */
  get live(): number {
    let count = 0;
    for (const f of this.folded) if (!f) count++;
    return count;
  }

  /** What the player to act must add to stay in. */
  get toCall(): number {
    return Math.min(this.stacks[this.toAct] as number, this.high - (this.bets[this.toAct] as number));
  }
  /** Every chip of the player to act. */
  get everything(): number {
    return (this.bets[this.toAct] as number) + (this.stacks[this.toAct] as number);
  }
  /** As much as anyone left could match: betting more would only be handed back. */
  get maxRaise(): number {
    let most = 0;
    for (let i = 0; i < this.size; i++) if (i !== this.toAct && !this.folded[i]) most = Math.max(most, (this.bets[i] as number) + (this.stacks[i] as number));
    return Math.min(this.everything, most);
  }
  get minRaise(): number {
    return Math.min(this.maxRaise, this.high + this.step);
  }
  /** Not after a short all-in behind your own bet, and not when nobody is left to call. */
  get canRaise(): boolean {
    const me = this.toAct;
    if (this.over || this.acted[me] || this.maxRaise <= this.high) return false;
    return this.stacks.some((s, i) => i !== me && s > 0 && !this.folded[i]);
  }

  act(wanted: Action): this {
    const me = this.toAct;
    if (this.over) throw new Error('The hand is over');
    // Hands kept from before bets were held to what others have play out the same with the rest left off.
    const spare = wanted > this.maxRaise && wanted <= this.everything;
    const action = !spare ? wanted : this.canRaise ? this.maxRaise : CALL;
    if (action === FOLD) this.folded[me] = true;
    else if (action === CALL) this.pay(me, this.toCall);
    else {
      if (!this.canRaise || action > this.maxRaise || action < this.minRaise) throw new Error(`Can't raise to ${action}`);
      const by = action - this.high;
      this.pay(me, action - (this.bets[me] as number));
      this.high = action;
      if (by >= this.step) {
        this.step = by;
        this.acted.fill(false);
      }
    }
    this.acted[me] = true;
    this.advance();
    return this;
  }

  private pay(seat: number, amount: number): void {
    const chips = Math.min(amount, this.stacks[seat] as number);
    this.stacks[seat] = (this.stacks[seat] as number) - chips;
    this.bets[seat] = (this.bets[seat] as number) + chips;
    this.paid[seat] = (this.paid[seat] as number) + chips;
  }

  private advance(): void {
    if (this.live === 1) return this.finish();
    const n = this.size;
    let withChips = 0;
    for (let i = 0; i < n; i++) if (!this.folded[i] && (this.stacks[i] as number) > 0) withChips++;
    for (let k = 1; k <= n; k++) {
      const seat = (this.toAct + k) % n;
      if (this.folded[seat] || this.stacks[seat] === 0) continue;
      // Facing only players who are all in, there's nothing to pay beyond what they have.
      const against = withChips > 1 ? this.high : Math.max(...this.bets.filter((_, i) => i !== seat && !this.folded[i]));
      const behind = (this.bets[seat] as number) < against;
      if (behind || (!this.acted[seat] && withChips > 1)) {
        this.toAct = seat;
        return;
      }
    }
    if (withChips < 2 || this.street === RIVER) {
      return this.finish();
    }
    this.street++;
    this.bets.fill(0);
    this.acted.fill(false);
    this.high = 0;
    this.step = this.blind;
    this.toAct = this.button;
    this.advance();
  }

  private finish(): void {
    // Everyone all in or the river done: the middle is dealt to the end.
    this.street = OVER;
    this.toAct = -1;
  }

  /** Whether cards are compared, rather than everyone else having folded. */
  get showdown(): boolean {
    return this.over && this.live > 1;
  }

  scores(): number[] {
    const middle = this.cards.slice(this.size * 2);
    return this.stacks.map((_, i) => (this.folded[i] ? -1 : score([...this.hole(i), ...middle])));
  }

  /** The main pot, then a side pot for each shorter stack. Unmatched chips aren't a pot. */
  pots(scores: readonly number[] = this.live > 1 ? this.scores() : this.folded.map((f) => (f ? -1 : 0))): Pot[] {
    const out: Pot[] = [];
    let floor = 0;
    for (;;) {
      let level = Infinity;
      for (let i = 0; i < this.size; i++) if (!this.folded[i] && (this.paid[i] as number) > floor) level = Math.min(level, this.paid[i] as number);
      if (level === Infinity) break;
      let amount = 0;
      let best = -1;
      let from = 0;
      for (let i = 0; i < this.size; i++) {
        const p = this.paid[i] as number;
        if (p > floor) from++;
        amount += Math.max(0, Math.min(p, level) - floor);
        if (!this.folded[i] && p >= level) best = Math.max(best, scores[i] as number);
      }
      const winners = this.paid.flatMap((p, i) => (!this.folded[i] && p >= level && scores[i] === best ? [i] : []));
      const last = out.at(-1);
      if (from > 1 || floor === 0) {
        if (last && last.winners.join() === winners.join()) out[out.length - 1] = { amount: last.amount + amount, winners };
        else out.push({ amount, winners });
      }
      floor = level;
    }
    return out;
  }

  /** Chips each seat finishes with. Odd ones go to the first winner left of the button. */
  finalStacks(scores?: readonly number[]): number[] {
    const out = [...this.stacks];
    let given = 0;
    for (const { amount, winners } of this.pots(scores)) {
      const share = Math.floor(amount / winners.length);
      const order = [...winners].sort((a, b) => ((a - this.button - 1 + this.size) % this.size) - ((b - this.button - 1 + this.size) % this.size));
      order.forEach((seat, i) => {
        out[seat] = (out[seat] as number) + share + (i < amount - share * winners.length ? 1 : 0);
      });
      given += amount;
    }
    const back = this.pot - given;
    if (back) {
      const seat = this.paid.indexOf(Math.max(...this.paid));
      out[seat] = (out[seat] as number) + back;
    }
    return out;
  }
}

export function replay(start: Start, actions: readonly Action[]): Hand {
  const hand = new Hand(start);
  for (const a of actions) hand.act(a);
  return hand;
}
